// Repositorio: acceso directo a la base de datos para solicitudes
const prisma = require('../config/db');

const solicitudRepository = {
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
  async contarTotal() {
    return await prisma.solicitud.count();
  },

  // Actualizar solicitud
  async actualizar(id, data) {
    return await prisma.solicitud.update({ where: { id: Number(id) }, data });
  },
};

module.exports = solicitudRepository;
