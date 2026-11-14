// Servicio de Notificaciones en BD y Tiempo Real mediante Server-Sent Events (SSE)
// (I4 - Jonathan Vergara - Semana 2)
const prisma = require('../config/db');
const { crearError } = require('../middlewares/errorHandler');

// Mapa en memoria de conexiones SSE activas por usuarioId: Map<number, Set<ServerResponse>>
const clientesSSE = new Map();

function registrarClienteSSE(usuarioId, res) {
  const id = Number(usuarioId);
  if (!clientesSSE.has(id)) {
    clientesSSE.set(id, new Set());
  }
  clientesSSE.get(id).add(res);

  res.on('close', () => {
    const set = clientesSSE.get(id);
    if (set) {
      set.delete(res);
      if (set.size === 0) clientesSSE.delete(id);
    }
  });
}

function emitirSSE(usuarioId, evento, payload) {
  const set = clientesSSE.get(Number(usuarioId));
  if (!set || set.size === 0) return;
  const texto = `event: ${evento}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    try {
      res.write(texto);
    } catch (_) {
      set.delete(res);
    }
  }
}

const notificacionService = {
  registrarClienteSSE,
  emitirSSE,

  // Crear notificación en BD y transmitir por SSE en vivo
  async crear({ usuarioId, solicitudId = null, tipo, mensaje }, tx = prisma) {
    if (!usuarioId || !tipo || !mensaje) return null;
    const db = tx && tx.notificacion ? tx : prisma;
    if (!db || !db.notificacion || typeof db.notificacion.create !== 'function') {
      return null;
    }

    try {
      const creada = await db.notificacion.create({
        data: {
          usuarioId: Number(usuarioId),
          solicitudId: solicitudId ? Number(solicitudId) : null,
          tipo: String(tipo),
          mensaje: String(mensaje),
          leida: false,
        },
        include: {
          solicitud: { select: { id: true, codigo: true } },
        },
      });

      emitirSSE(usuarioId, 'notificacion', creada);
      return creada;
    } catch (_) {
      return null;
    }
  },

  // Generar notificaciones automáticas para los involucrados en una solicitud
  async notificarCambioSolicitud({ solicitudId, codigo, tipo, mensaje, destinatariosIds = [] }) {
    if (! prisma || !prisma.notificacion) return [];
    const unicos = [...new Set(destinatariosIds.map(Number).filter(Boolean))];
    const creadas = [];
    for (const uid of unicos) {
      const n = await this.crear({
        usuarioId: uid,
        solicitudId,
        tipo,
        mensaje: codigo ? `[${codigo}] ${mensaje}` : mensaje,
      });
      if (n) creadas.push(n);
    }
    return creadas;
  },

  // GET /api/notificaciones
  async listarPorUsuario(usuarioId, query = {}) {
    const uid = Number(usuarioId);
    const soloNoLeidas = query.leida === 'false' || query.noLeidas === 'true';
    const limite = Math.min(Number(query.limite || query.limit || 30), 100);

    const where = {
      usuarioId: uid,
      ...(soloNoLeidas ? { leida: false } : {}),
    };

    const [items, noLeidas] = await Promise.all([
      prisma.notificacion.findMany({
        where,
        orderBy: { creadaEn: 'desc' },
        take: limite,
        include: {
          solicitud: {
            select: { id: true, codigo: true, descripcion: true, estado: { select: { nombre: true } } },
          },
        },
      }),
      prisma.notificacion.count({ where: { usuarioId: uid, leida: false } }),
    ]);

    return { items, noLeidas };
  },

  // PATCH /api/notificaciones/:id/leida
  async marcarLeida(id, usuarioId) {
    const notif = await prisma.notificacion.findUnique({ where: { id: Number(id) } });
    if (!notif || notif.usuarioId !== Number(usuarioId)) {
      throw crearError(404, 'Notificación no encontrada', 'NO_ENCONTRADO');
    }

    return await prisma.notificacion.update({
      where: { id: Number(id) },
      data: { leida: true },
    });
  },

  // PATCH /api/notificaciones/leer-todas
  async marcarTodasLeidas(usuarioId) {
    const res = await prisma.notificacion.updateMany({
      where: { usuarioId: Number(usuarioId), leida: false },
      data: { leida: true },
    });
    return { actualizadas: res.count };
  },
};

module.exports = notificacionService;
