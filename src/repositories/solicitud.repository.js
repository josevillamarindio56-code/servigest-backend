// Repositorio: acceso directo a la base de datos para solicitudes
const prisma = require('../config/db');

const solicitudRepository = {
  // Ejecuta el callback dentro de una transacción Prisma.
  async enTransaccion(callback) {
    return prisma.$transaction(callback);
  },

  // Busca el último código de solicitud con el prefijo indicado.
  async buscarUltimoCodigo(prefijo, tx = prisma) {
    return tx.solicitud.findFirst({
      where: { codigo: { startsWith: prefijo } },
      orderBy: { codigo: 'desc' },
      select: { codigo: true },
    });
  },

  async existeCodigo(codigo, tx = prisma) {
    const solicitud = await tx.solicitud.findUnique({
      where: { codigo },
      select: { id: true },
    });
    return Boolean(solicitud);
  },

  async buscarEstado(where, tx = prisma) {
    return tx.estado.findUnique({ where });
  },

  async buscarPrioridad(where, tx = prisma) {
    return tx.prioridad.findUnique({ where });
  },

  async buscarCategoriaServicio(id, tx = prisma) {
    return tx.categoriaServicio.findUnique({ where: { id: Number(id) } });
  },

  async buscarSede(id, tx = prisma) {
    return tx.sede.findUnique({ where: { id: Number(id) } });
  },

  // Crea una solicitud y carga las relaciones que devuelve el POST.
  async crearConRelacionesRegistro(data, tx = prisma) {
    return tx.solicitud.create({
      data,
      include: {
        cliente:   { select: { id: true, razonSocial: true, usuarioId: true } },
        sede:      { select: { id: true, nombre: true } },
        categoria: { select: { id: true, nombre: true, especialidadId: true } },
        prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
        estado:    { select: { id: true, nombre: true, esFinal: true } },
      },
    });
  },

  // Autoriza continuidad solo si la solicitud sigue vencida y conserva el estado leído.
  async actualizarContinuidad(id, condiciones, data, tx = prisma) {
    const actualizacion = await tx.solicitud.updateMany({
      where: {
        id: Number(id),
        estadoId: Number(condiciones.estadoId),
        fechaLimite: { lt: condiciones.fechaAutorizacion },
        continuidadAutorizadaEn: null,
      },
      data,
    });
    if (actualizacion.count !== 1) return null;

    return tx.solicitud.findUnique({
      where: { id: Number(id) },
      include: {
        cliente: { select: { id: true, razonSocial: true, usuarioId: true } },
        sede: { select: { id: true, nombre: true, ciudad: true } },
        categoria: {
          select: {
            id: true,
            nombre: true,
            especialidadId: true,
            especialidad: { select: { id: true, nombre: true } },
          },
        },
        prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
        estado: { select: { id: true, nombre: true, esFinal: true } },
        continuidadAutorizadaPor: { select: { id: true, nombre: true } },
      },
    });
  },

  // Actualiza solo si la solicitud conserva el estado que se leyó antes.
  async actualizarEstadoCondicional(id, estadoId, data, tx = prisma) {
    return tx.solicitud.updateMany({
      where: { id: Number(id), estadoId: Number(estadoId) },
      data,
    });
  },

  async buscarId(id, tx = prisma) {
    return tx.solicitud.findUnique({
      where: { id: Number(id) },
      select: { id: true },
    });
  },

  // Busca la solicitud actualizada con las relaciones de la respuesta.
  async buscarParaRespuestaCambioEstado(id, tx = prisma) {
    return tx.solicitud.findUnique({
      where: { id: Number(id) },
      include: {
        cliente:   { select: { id: true, razonSocial: true } },
        sede:      { select: { id: true, nombre: true } },
        categoria: { select: { id: true, nombre: true } },
        prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
        estado:    { select: { id: true, nombre: true, esFinal: true } },
      },
    });
  },

  // Crear una nueva solicitud
  async crear(data) {
    return await prisma.solicitud.create({ data });
  },

  // Buscar solicitud por ID con todas las relaciones
  async buscarPorId(id) {
    return await prisma.solicitud.findUnique({
      where: { id: Number(id) },
      include: {
        cliente: { select: { id: true, razonSocial: true, usuarioId: true } },
        sede: { select: { id: true, nombre: true, ciudad: true } },
        categoria: {
          select: {
            id: true,
            nombre: true,
            especialidadId: true,
            especialidad: { select: { id: true, nombre: true } },
          },
        },
        prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
        estado: { select: { id: true, nombre: true, esFinal: true } },
        creadaPor: { select: { id: true, nombre: true } },
        continuidadAutorizadaPor: { select: { id: true, nombre: true } },
        historial: {
          orderBy: { creadoEn: 'asc' },
          include: {
            estadoAnterior: { select: { id: true, nombre: true } },
            estadoNuevo: { select: { id: true, nombre: true } },
            usuario: { select: { id: true, nombre: true } },
          },
        },
        asignaciones: {
          where: { activa: true },
          include: { tecnico: { include: { usuario: { select: { id: true, nombre: true } } } } },
        },
        adjuntos: {
          orderBy: { subidoEn: 'desc' },
          include: { subidoPor: { select: { id: true, nombre: true } } },
        },
        peticionesReapertura: {
          orderBy: { creadaEn: 'desc' },
          include: {
            solicitadaPor: { select: { id: true, nombre: true, correo: true } },
            evaluadaPor: { select: { id: true, nombre: true } },
          },
        },
      },
    });
  },

  // Listar solicitudes con filtros y paginación
  async listar({ where = {}, page = 1, limit = 20 }) {
    const skip = (page - 1) * limit;
    const [solicitudes, total] = await Promise.all([
      prisma.solicitud.findMany({
        where,
        skip,
        take: limit,
        orderBy: { creadaEn: 'desc' },
        include: {
          cliente: { select: { id: true, razonSocial: true } },
          sede: { select: { id: true, nombre: true, ciudad: true } },
          categoria: {
            select: {
              id: true,
              nombre: true,
              especialidadId: true,
              especialidad: { select: { id: true, nombre: true } },
            },
          },
          prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
          estado: { select: { id: true, nombre: true, esFinal: true } },
          asignaciones: {
            where: { activa: true },
            include: { tecnico: { include: { usuario: { select: { id: true, nombre: true } } } } },
          },
        },
      }),
      prisma.solicitud.count({ where }),
    ]);
    return {
      solicitudes,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPaginas: Math.ceil(total / limit),
    };
  },

  // Contar total de solicitudes (para generar el código único)
  async contarTotal(tx = prisma) {
    return await tx.solicitud.count();
  },

  // Actualizar solicitud
  async actualizar(id, data) {
    return await prisma.solicitud.update({ where: { id: Number(id) }, data });
  },
};

module.exports = solicitudRepository;
