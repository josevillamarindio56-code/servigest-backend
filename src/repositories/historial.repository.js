// Repositorio: historial de cambios de solicitudes (inalterable — solo INSERT)
const prisma = require('../config/db');

const historialRepository = {

  // Crear registro de historial.
  // Se llama siempre dentro de una transacción (parámetro tx).
  async crear({ solicitudId, estadoAnteriorId, estadoNuevoId, usuarioId, comentario }, tx = prisma) {
    return await tx.historialEstado.create({
      data: {
        solicitudId:      Number(solicitudId),
        estadoAnteriorId: estadoAnteriorId ? Number(estadoAnteriorId) : null,
        estadoNuevoId:    Number(estadoNuevoId),
        usuarioId:        Number(usuarioId),
        comentario:       comentario || null,
      },
    });
  },

  // Obtener historial completo de una solicitud (orden cronológico)
  async obtenerPorSolicitud(solicitudId) {
    return await prisma.historialEstado.findMany({
      where: { solicitudId: Number(solicitudId) },
      orderBy: { creadoEn: 'asc' },
      include: {
        estadoAnterior: { select: { id: true, nombre: true } },
        estadoNuevo:    { select: { id: true, nombre: true } },
        usuario:        { select: { id: true, nombre: true, rol: { select: { nombre: true } } } },
      },
    });
  },
};

module.exports = historialRepository;
