// Servicio de Chat de Ayuda en tiempo real persistido en PostgreSQL + SSE
const prisma = require('../config/db');
const { crearError } = require('../middlewares/errorHandler');
const notificacionService = require('./notificacion.service');

const FAQ_AYUDA = [
  {
    id: 'crear-solicitud',
    pregunta: '¿Cómo registro una nueva solicitud técnica?',
    respuesta:
      'Ingresa a "Nueva solicitud" en el menú lateral, selecciona tu sede, categoría y prioridad SLA, describe el incidente y adjunta una evidencia opcional (máx. 5 MB). El sistema genera el código SOL-2026-XXXX y la fecha límite automáticamente.',
  },
  {
    id: 'plazos-sla',
    pregunta: '¿Cómo funcionan los plazos SLA?',
    respuesta:
      'Los tiempos oficiales calculados en el servidor son: Crítica (4 h), Alta (24 h), Media (72 h) y Baja (168 h). Si el plazo vence, el técnico queda bloqueado hasta que Coordinación o Administración autorice continuidad.',
  },
  {
    id: 'agendar-reserva',
    pregunta: '¿Cómo agendo una reserva de servicio técnico?',
    respuesta:
      'Entra a "Historial de reservas" en el menú lateral, pulsa "+ Nueva reserva", elige tu sede, categoría, fecha programada y franja horaria. Luego podrás seguir su estado (Pendiente, Confirmada, En curso o Completada) en el historial.',
  },
  {
    id: 'reapertura',
    pregunta: '¿Cómo puedo solicitar la reapertura de un caso cerrado?',
    respuesta:
      'Abre el detalle de la solicitud cerrada y envía una "Petición de reapertura" indicando el motivo. Un Coordinador o Administrador la evaluará en el módulo de Reaperturas y recibirás la respuesta por notificación SSE.',
  },
];

function esSoporte(rol) {
  const r = String(rol || '').toLowerCase();
  return r === 'administrador' || r === 'coordinador';
}

const SELECT_MENSAJE = {
  id: true,
  usuarioId: true,
  emisorId: true,
  contenido: true,
  esRespuestaRapida: true,
  leido: true,
  creadoEn: true,
  emisor: {
    select: {
      id: true,
      nombre: true,
      correo: true,
      rol: { select: { nombre: true } },
    },
  },
};

function formatearMensaje(m) {
  return {
    id: m.id,
    usuarioId: m.usuarioId,
    emisorId: m.emisorId,
    contenido: m.contenido,
    esRespuestaRapida: Boolean(m.esRespuestaRapida),
    leido: Boolean(m.leido),
    creadoEn: m.creadoEn,
    emisor: m.emisor
      ? {
          id: m.emisor.id,
          nombre: m.emisor.nombre,
          correo: m.emisor.correo,
          rol: m.emisor.rol?.nombre || null,
        }
      : null,
  };
}

const ayudaService = {
  obtenerFaq() {
    return FAQ_AYUDA;
  },

  // GET /api/ayuda/conversaciones (solo Coordinador y Administrador)
  async listarConversaciones(actor) {
    if (!actor || !esSoporte(actor.rol)) {
      throw crearError(403, 'Solo coordinadores y administradores pueden ver todas las conversaciones de ayuda', 'SIN_PERMISO');
    }

    const mensajes = await prisma.mensajeAyuda.findMany({
      orderBy: { creadoEn: 'desc' },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            correo: true,
            rol: { select: { nombre: true } },
          },
        },
        emisor: {
          select: { id: true, nombre: true, rol: { select: { nombre: true } } },
        },
      },
      take: 300,
    });

    const mapa = new Map();
    for (const m of mensajes) {
      const uid = m.usuarioId;
      if (!mapa.has(uid)) {
        mapa.set(uid, {
          usuarioId: uid,
          nombre: m.usuario?.nombre || 'Usuario',
          correo: m.usuario?.correo || '',
          rol: m.usuario?.rol?.nombre || '',
          ultimoMensaje: m.contenido,
          ultimaFecha: m.creadoEn,
          ultimoEmisor: m.emisor?.nombre || '',
          noLeidos: 0,
        });
      }
      if (!m.leido && m.emisorId === uid) {
        mapa.get(uid).noLeidos += 1;
      }
    }

    return Array.from(mapa.values());
  },

  // GET /api/ayuda/mensajes?usuarioId=X
  async listarMensajes(actor, query = {}) {
    if (!actor || !actor.id) {
      throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');
    }

    let hiloUsuarioId = Number(actor.id);
    if (esSoporte(actor.rol) && query.usuarioId) {
      const parsed = Number(query.usuarioId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw crearError(400, 'usuarioId inválido', 'VALIDACION_FALLIDA');
      }
      hiloUsuarioId = parsed;
    }

    const rows = await prisma.mensajeAyuda.findMany({
      where: { usuarioId: hiloUsuarioId },
      orderBy: { creadoEn: 'asc' },
      take: 150,
      select: SELECT_MENSAJE,
    });

    const noLeidos = rows.filter((m) => !m.leido && m.emisorId !== Number(actor.id)).length;
    return {
      usuarioId: hiloUsuarioId,
      items: rows.map(formatearMensaje),
      noLeidos,
    };
  },

  // POST /api/ayuda/mensajes
  async enviarMensaje(actor, { contenido, usuarioId, esRespuestaRapida = false }) {
    if (!actor || !actor.id) {
      throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');
    }

    const texto = String(contenido || '').trim();
    if (!texto) {
      throw crearError(422, 'El mensaje no puede estar vacío', 'VALIDACION_FALLIDA');
    }
    if (texto.length > 1000) {
      throw crearError(422, 'El mensaje supera el máximo permitido de 1000 caracteres', 'VALIDACION_FALLIDA');
    }

    const soySoporte = esSoporte(actor.rol);
    let hiloUsuarioId = Number(actor.id);

    if (soySoporte && usuarioId !== undefined && usuarioId !== null && String(usuarioId).trim() !== '') {
      const parsed = Number(usuarioId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw crearError(422, 'El usuario destino del hilo es inválido', 'VALIDACION_FALLIDA');
      }
      const destino = await prisma.usuario.findUnique({ where: { id: parsed }, select: { id: true } });
      if (!destino) {
        throw crearError(404, 'Usuario destino no encontrado', 'NO_ENCONTRADO');
      }
      hiloUsuarioId = parsed;
    }

    const creado = await prisma.mensajeAyuda.create({
      data: {
        usuarioId: hiloUsuarioId,
        emisorId: Number(actor.id),
        contenido: texto,
        esRespuestaRapida: Boolean(esRespuestaRapida),
        leido: false,
      },
      select: SELECT_MENSAJE,
    });

    // Si soporte responde, marcar como leidos los mensajes previos del usuario en ese hilo
    if (soySoporte && hiloUsuarioId !== Number(actor.id)) {
      await prisma.mensajeAyuda.updateMany({
        where: { usuarioId: hiloUsuarioId, emisorId: hiloUsuarioId, leido: false },
        data: { leido: true },
      });
    }

    const formateado = formatearMensaje(creado);

    // Emitir evento SSE en vivo a los destinatarios
    try {
      if (soySoporte && hiloUsuarioId !== Number(actor.id)) {
        notificacionService.emitirSSE(hiloUsuarioId, 'chat_ayuda', formateado);
        await notificacionService.crear({
          usuarioId: hiloUsuarioId,
          tipo: 'ayuda',
          mensaje: `Soporte respondió en el Chat de ayuda: "${texto.slice(0, 70)}"`,
        });
      } else {
        const agentes = await prisma.usuario.findMany({
          where: { activo: true, rol: { nombre: { in: ['administrador', 'coordinador'] } } },
          select: { id: true },
        });
        for (const ag of agentes) {
          if (ag.id !== Number(actor.id)) {
            notificacionService.emitirSSE(ag.id, 'chat_ayuda', formateado);
          }
        }
      }
    } catch (_) {
      // No interrumpir el guardado si el stream SSE no tiene clientes conectados
    }

    return formateado;
  },

  // PATCH /api/ayuda/conversaciones/:usuarioId/leido
  async marcarLeidos(actor, hiloUsuarioIdParam) {
    if (!actor || !actor.id) {
      throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');
    }

    const hiloId = esSoporte(actor.rol) && hiloUsuarioIdParam ? Number(hiloUsuarioIdParam) : Number(actor.id);
    if (!Number.isInteger(hiloId) || hiloId <= 0) {
      throw crearError(400, 'ID de conversación inválido', 'VALIDACION_FALLIDA');
    }

    const res = await prisma.mensajeAyuda.updateMany({
      where: {
        usuarioId: hiloId,
        emisorId: { not: Number(actor.id) },
        leido: false,
      },
      data: { leido: true },
    });

    return { actualizados: res.count };
  },
};

module.exports = ayudaService;
