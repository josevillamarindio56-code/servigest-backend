// Servicio de Reservas de Servicio Tecnico e Historial de Reservas
const prisma = require('../config/db');
const { crearError } = require('../middlewares/errorHandler');
const notificacionService = require('./notificacion.service');

const ESTADOS_RESERVA = ['pendiente', 'confirmada', 'en_curso', 'completada', 'cancelada'];
const ESTADOS_FINALES = new Set(['completada', 'cancelada']);
const FRANJAS_HORARIAS = ['08:00 - 10:00', '10:00 - 12:00', '14:00 - 16:00', '16:00 - 18:00'];

const INCLUDE_RESERVA = {
  cliente: { select: { id: true, razonSocial: true, identificacion: true, usuarioId: true } },
  sede: { select: { id: true, nombre: true, direccion: true, ciudad: true } },
  categoria: { select: { id: true, nombre: true, especialidad: { select: { id: true, nombre: true } } } },
  tecnico: {
    select: {
      id: true,
      usuarioId: true,
      usuario: { select: { id: true, nombre: true } },
    },
  },
  creadoPor: { select: { id: true, nombre: true, rol: { select: { nombre: true } } } },
};

async function generarSiguienteCodigoReserva(tx = prisma) {
  const anio = new Date().getFullYear();
  const prefijo = `RES-${anio}-`;
  const ultima = await tx.reservaServicio.findFirst({
    where: { codigo: { startsWith: prefijo } },
    orderBy: { codigo: 'desc' },
    select: { codigo: true },
  });
  let siguiente = 1;
  if (ultima && ultima.codigo) {
    const num = Number(ultima.codigo.slice(prefijo.length));
    if (Number.isInteger(num) && num >= 1) siguiente = num + 1;
  }
  return `${prefijo}${String(siguiente).padStart(4, '0')}`;
}

function construirAlcancePorRol(actor) {
  const rol = String(actor?.rol || '').toLowerCase();
  if (rol === 'administrador' || rol === 'coordinador') return {};
  if (rol === 'cliente') {
    if (!actor.clienteId) throw crearError(403, 'Tu cuenta no tiene un perfil de cliente asociado', 'SIN_PERMISO');
    return { clienteId: Number(actor.clienteId) };
  }
  if (rol === 'tecnico') {
    if (!actor.tecnicoId) throw crearError(403, 'Tu cuenta no tiene un perfil técnico asociado', 'SIN_PERMISO');
    return { tecnicoId: Number(actor.tecnicoId) };
  }
  throw crearError(403, 'Rol no autorizado', 'SIN_PERMISO');
}

const reservaService = {
  ESTADOS_RESERVA,
  FRANJAS_HORARIAS,

  // GET /api/reservas
  async listar(actor, query = {}) {
    if (!actor || !actor.id) throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');

    const alcance = construirAlcancePorRol(actor);
    const where = { ...alcance };

    if (query.estado && String(query.estado).trim() !== '') {
      const est = String(query.estado).trim().toLowerCase();
      if (!ESTADOS_RESERVA.includes(est)) {
        throw crearError(422, `Estado de reserva inválido: "${est}"`, 'VALIDACION_FALLIDA');
      }
      where.estado = est;
    }

    if (query.desde || query.hasta) {
      const rango = {};
      if (query.desde) {
        const d = new Date(query.desde);
        if (Number.isNaN(d.getTime())) throw crearError(400, 'Fecha desde inválida', 'VALIDACION_FALLIDA');
        rango.gte = d;
      }
      if (query.hasta) {
        const h = new Date(query.hasta);
        if (Number.isNaN(h.getTime())) throw crearError(400, 'Fecha hasta inválida', 'VALIDACION_FALLIDA');
        h.setHours(23, 59, 59, 999);
        rango.lte = h;
      }
      where.fechaProgramada = rango;
    }

    if (query.q && String(query.q).trim() !== '') {
      const q = String(query.q).trim();
      where.OR = [
        { codigo: { contains: q, mode: 'insensitive' } },
        { observaciones: { contains: q, mode: 'insensitive' } },
        { equipoAfectado: { contains: q, mode: 'insensitive' } },
        { cliente: { razonSocial: { contains: q, mode: 'insensitive' } } },
        { sede: { nombre: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const page = Math.max(1, Number(query.page || 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20) || 20));
    const skip = (page - 1) * limit;

    const [items, total, conteos] = await Promise.all([
      prisma.reservaServicio.findMany({
        where,
        include: INCLUDE_RESERVA,
        orderBy: [{ fechaProgramada: 'desc' }, { creadoEn: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.reservaServicio.count({ where }),
      prisma.reservaServicio.groupBy({
        by: ['estado'],
        where: alcance,
        _count: { _all: true },
      }),
    ]);

    const resumen = { total: 0, pendientes: 0, confirmadas: 0, enCurso: 0, completadas: 0, canceladas: 0 };
    for (const c of conteos) {
      const n = c._count._all;
      resumen.total += n;
      if (c.estado === 'pendiente') resumen.pendientes = n;
      if (c.estado === 'confirmada') resumen.confirmadas = n;
      if (c.estado === 'en_curso') resumen.enCurso = n;
      if (c.estado === 'completada') resumen.completadas = n;
      if (c.estado === 'cancelada') resumen.canceladas = n;
    }

    return {
      items,
      resumen,
      paginacion: {
        page,
        limit,
        total,
        totalPaginas: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  // POST /api/reservas
  async crear(actor, body = {}) {
    if (!actor || !actor.id) throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');
    const rol = String(actor.rol || '').toLowerCase();
    if (!['administrador', 'coordinador', 'cliente'].includes(rol)) {
      throw crearError(403, 'El rol técnico no está autorizado para crear reservas', 'SIN_PERMISO');
    }

    const sedeId = Number(body.sedeId);
    const categoriaId = Number(body.categoriaId);
    const observaciones = String(body.observaciones || '').trim();
    const franjaHoraria = String(body.franjaHoraria || '').trim();
    const equipoAfectado = body.equipoAfectado ? String(body.equipoAfectado).trim() : null;

    if (!Number.isInteger(sedeId) || sedeId <= 0) {
      throw crearError(422, 'Debes seleccionar una sede válida', 'VALIDACION_FALLIDA');
    }
    if (!Number.isInteger(categoriaId) || categoriaId <= 0) {
      throw crearError(422, 'Debes seleccionar una categoría de servicio válida', 'VALIDACION_FALLIDA');
    }
    if (!FRANJAS_HORARIAS.includes(franjaHoraria)) {
      throw crearError(422, `Franja horaria inválida. Opciones: ${FRANJAS_HORARIAS.join(', ')}`, 'VALIDACION_FALLIDA');
    }
    if (!observaciones || observaciones.length < 4) {
      throw crearError(422, 'Describe brevemente el servicio a reservar (mínimo 4 caracteres)', 'VALIDACION_FALLIDA');
    }

    const fechaProgramada = new Date(body.fechaProgramada);
    if (!body.fechaProgramada || Number.isNaN(fechaProgramada.getTime())) {
      throw crearError(422, 'Debes indicar una fecha programada válida', 'VALIDACION_FALLIDA');
    }
    const inicioHoy = new Date();
    inicioHoy.setHours(0, 0, 0, 0);
    if (fechaProgramada < inicioHoy) {
      throw crearError(422, 'La fecha programada no puede ser anterior al día de hoy', 'VALIDACION_FALLIDA');
    }

    const [sede, categoria] = await Promise.all([
      prisma.sede.findUnique({ where: { id: sedeId }, include: { cliente: true } }),
      prisma.categoriaServicio.findUnique({ where: { id: categoriaId } }),
    ]);

    if (!sede || !sede.activa) {
      throw crearError(422, 'La sede indicada no existe o está inactiva', 'VALIDACION_FALLIDA');
    }
    if (!categoria || !categoria.activa) {
      throw crearError(422, 'La categoría de servicio no existe o está inactiva', 'VALIDACION_FALLIDA');
    }

    let clienteId;
    if (rol === 'cliente') {
      clienteId = Number(actor.clienteId);
      if (sede.clienteId !== clienteId) {
        throw crearError(422, 'La sede seleccionada no pertenece a tu empresa', 'VALIDACION_FALLIDA');
      }
    } else {
      clienteId = body.clienteId ? Number(body.clienteId) : sede.clienteId;
      if (sede.clienteId !== clienteId) {
        throw crearError(422, 'La sede seleccionada no pertenece al cliente indicado', 'VALIDACION_FALLIDA');
      }
    }

    let tecnicoId = null;
    if (body.tecnicoId && ['administrador', 'coordinador'].includes(rol)) {
      const tid = Number(body.tecnicoId);
      const tec = await prisma.tecnico.findUnique({ where: { id: tid } });
      if (!tec || !tec.activo) {
        throw crearError(422, 'El técnico seleccionado no existe o está inactivo', 'VALIDACION_FALLIDA');
      }
      tecnicoId = tid;
    }

    let creada = null;
    for (let intento = 0; intento < 3; intento += 1) {
      try {
        const codigo = await generarSiguienteCodigoReserva();
        creada = await prisma.reservaServicio.create({
          data: {
            codigo,
            clienteId,
            sedeId,
            categoriaId,
            tecnicoId,
            creadoPorId: Number(actor.id),
            fechaProgramada,
            franjaHoraria,
            equipoAfectado,
            observaciones,
            estado: tecnicoId ? 'confirmada' : 'pendiente',
          },
          include: INCLUDE_RESERVA,
        });
        break;
      } catch (err) {
        if (err && err.code === 'P2002' && intento < 2) continue;
        throw err;
      }
    }

    // Notificar en vivo via SSE a coordinadores y administradores
    try {
      const coords = await prisma.usuario.findMany({
        where: { activo: true, rol: { nombre: { in: ['administrador', 'coordinador'] } } },
        select: { id: true },
      });
      for (const u of coords) {
        if (u.id !== Number(actor.id)) {
          await notificacionService.crear({
            usuarioId: u.id,
            tipo: 'reserva',
            mensaje: `[${creada.codigo}] Nueva reserva programada (${creada.franjaHoraria}) para ${creada.cliente.razonSocial}`,
          });
        }
      }
    } catch (_) {}

    return creada;
  },

  // PATCH /api/reservas/:id/estado
  async actualizarEstado(actor, idParam, body = {}) {
    if (!actor || !actor.id) throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');
    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) {
      throw crearError(400, 'ID de reserva inválido', 'VALIDACION_FALLIDA');
    }

    const nuevoEstado = String(body.estado || '').trim().toLowerCase();
    if (!ESTADOS_RESERVA.includes(nuevoEstado)) {
      throw crearError(422, `Estado de reserva no válido: "${nuevoEstado}"`, 'VALIDACION_FALLIDA');
    }

    const reserva = await prisma.reservaServicio.findUnique({
      where: { id },
      include: INCLUDE_RESERVA,
    });
    if (!reserva) {
      throw crearError(404, 'Reserva no encontrada', 'NO_ENCONTRADO');
    }

    const rol = String(actor.rol || '').toLowerCase();
    if (rol === 'cliente' && reserva.clienteId !== Number(actor.clienteId)) {
      throw crearError(404, 'Reserva no encontrada', 'NO_ENCONTRADO');
    }
    if (rol === 'tecnico' && reserva.tecnicoId !== Number(actor.tecnicoId)) {
      throw crearError(404, 'Reserva no encontrada', 'NO_ENCONTRADO');
    }

    if (ESTADOS_FINALES.has(reserva.estado)) {
      throw crearError(409, `La reserva ya se encuentra en estado final ("${reserva.estado}")`, 'CONFLICTO');
    }

    if (rol === 'cliente' && nuevoEstado !== 'cancelada') {
      throw crearError(403, 'El rol cliente solo puede cancelar sus propias reservas activas', 'SIN_PERMISO');
    }
    if (rol === 'tecnico' && !['en_curso', 'completada'].includes(nuevoEstado)) {
      throw crearError(403, 'El rol técnico solo puede pasar una reserva asignada a en_curso o completada', 'SIN_PERMISO');
    }

    const dataUpdate = {
      estado: nuevoEstado,
      motivoEstado: body.motivoEstado ? String(body.motivoEstado).trim() : reserva.motivoEstado,
    };

    if (['administrador', 'coordinador'].includes(rol) && body.tecnicoId !== undefined && body.tecnicoId !== null && String(body.tecnicoId) !== '') {
      const tid = Number(body.tecnicoId);
      const tec = await prisma.tecnico.findUnique({ where: { id: tid } });
      if (!tec || !tec.activo) {
        throw crearError(422, 'El técnico seleccionado no existe o está inactivo', 'VALIDACION_FALLIDA');
      }
      dataUpdate.tecnicoId = tid;
    }

    const actualizada = await prisma.reservaServicio.update({
      where: { id },
      data: dataUpdate,
      include: INCLUDE_RESERVA,
    });

    try {
      const dests = new Set();
      if (actualizada.cliente?.usuarioId && actualizada.cliente.usuarioId !== Number(actor.id)) {
        dests.add(actualizada.cliente.usuarioId);
      }
      if (actualizada.tecnico?.usuarioId && actualizada.tecnico.usuarioId !== Number(actor.id)) {
        dests.add(actualizada.tecnico.usuarioId);
      }
      for (const uid of dests) {
        await notificacionService.crear({
          usuarioId: uid,
          tipo: 'reserva',
          mensaje: `[${actualizada.codigo}] La reserva cambió a estado "${actualizada.estado}"`,
        });
      }
    } catch (_) {}

    return actualizada;
  },
};

module.exports = reservaService;
