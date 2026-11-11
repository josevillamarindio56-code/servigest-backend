// Repositorio de Usuarios y Tokens de Recuperación (I1 - José Villamar)
const prisma = require('../config/db');

const SELECT_USUARIO_PUBLICO = {
  id: true,
  nombre: true,
  correo: true,
  rolId: true,
  activo: true,
  creadoEn: true,
  actualizadoEn: true,
  rol: { select: { id: true, nombre: true } },
  cliente: {
    select: {
      id: true,
      razonSocial: true,
      identificacion: true,
      telefono: true,
      activo: true,
      sedes: { select: { id: true, nombre: true, direccion: true, ciudad: true, activa: true } },
    },
  },
  tecnico: {
    select: {
      id: true,
      disponible: true,
      cargaMaxima: true,
      activo: true,
      especialidades: {
        include: { especialidad: { select: { id: true, nombre: true, activa: true } } },
      },
    },
  },
};

const usuarioRepository = {
  SELECT_USUARIO_PUBLICO,

  async buscarPorCorreoConPassword(correo) {
    return prisma.usuario.findUnique({
      where: { correo: String(correo).toLowerCase().trim() },
      include: {
        rol: true,
        cliente: true,
        tecnico: {
          include: {
            especialidades: { include: { especialidad: true } },
          },
        },
      },
    });
  },

  async buscarPorId(id) {
    return prisma.usuario.findUnique({
      where: { id: Number(id) },
      select: SELECT_USUARIO_PUBLICO,
    });
  },

  async buscarPorIdConPassword(id) {
    return prisma.usuario.findUnique({
      where: { id: Number(id) },
      include: { rol: true, cliente: true, tecnico: true },
    });
  },

  async listar({ where = {}, page = 1, limit = 20 }) {
    const pagina = Math.max(1, Number(page) || 1);
    const limite = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pagina - 1) * limite;

    const [usuarios, total] = await Promise.all([
      prisma.usuario.findMany({
        where,
        select: SELECT_USUARIO_PUBLICO,
        orderBy: { id: 'asc' },
        skip,
        take: limite,
      }),
      prisma.usuario.count({ where }),
    ]);

    return {
      usuarios,
      total,
      page: pagina,
      limit: limite,
      totalPaginas: Math.ceil(total / limite) || 1,
    };
  },
};

module.exports = usuarioRepository;
