// Servicio de Catálogos: Especialidades, Categorías de Servicio, Prioridades y Estados (I4 - Jonathan Vergara - Semana 1)
const prisma = require('../config/db');
const { crearError } = require('../middlewares/errorHandler');

const catalogoService = {
  // ─── Especialidades ────────────────────────────────────────────────────────
  async listarEspecialidades(query = {}) {
    const where = {};
    if (query.activa !== undefined && query.activa !== '') {
      where.activa = String(query.activa) === 'true';
    }
    return prisma.especialidad.findMany({
      where,
      include: {
        _count: { select: { categorias: true, tecnicos: true } },
      },
      orderBy: { id: 'asc' },
    });
  },

  async crearEspecialidad({ nombre, activa }) {
    if (!nombre || !String(nombre).trim()) {
      throw crearError(400, 'El nombre de la especialidad es obligatorio', 'VALIDACION_FALLIDA');
    }
    const nombreLimpio = String(nombre).trim();
    const existente = await prisma.especialidad.findUnique({ where: { nombre: nombreLimpio } });
    if (existente) {
      throw crearError(409, `Ya existe la especialidad "${nombreLimpio}"`, 'CONFLICTO');
    }
    return prisma.especialidad.create({
      data: {
        nombre: nombreLimpio,
        activa: activa !== undefined ? Boolean(activa) : true,
      },
    });
  },

  async actualizarEspecialidad(id, { nombre, activa }) {
    const idNum = Number(id);
    const actual = await prisma.especialidad.findUnique({ where: { id: idNum } });
    if (!actual) throw crearError(404, 'Especialidad no encontrada', 'NO_ENCONTRADO');

    const data = {};
    if (nombre !== undefined) {
      const nombreLimpio = String(nombre).trim();
      if (!nombreLimpio) throw crearError(400, 'El nombre no puede estar vacío', 'VALIDACION_FALLIDA');
      if (nombreLimpio !== actual.nombre) {
        const dup = await prisma.especialidad.findUnique({ where: { nombre: nombreLimpio } });
        if (dup) throw crearError(409, `Ya existe la especialidad "${nombreLimpio}"`, 'CONFLICTO');
      }
      data.nombre = nombreLimpio;
    }
    if (activa !== undefined) {
      data.activa = Boolean(activa);
    }

    return prisma.especialidad.update({ where: { id: idNum }, data });
  },

  async eliminarEspecialidad(id) {
    const idNum = Number(id);
    const actual = await prisma.especialidad.findUnique({
      where: { id: idNum },
      include: { _count: { select: { categorias: true, tecnicos: true } } },
    });
    if (!actual) throw crearError(404, 'Especialidad no encontrada', 'NO_ENCONTRADO');

    if (actual._count.categorias > 0 || actual._count.tecnicos > 0) {
      throw crearError(
        409,
        'No se puede eliminar la especialidad porque tiene categorías o técnicos relacionados. Use PATCH con activa=false para desactivarla.',
        'CONFLICTO'
      );
    }

    await prisma.especialidad.delete({ where: { id: idNum } });
    return { id: idNum, eliminada: true };
  },

  // ─── Categorías de Servicio ────────────────────────────────────────────────
  async listarCategorias(query = {}) {
    const where = {};
    if (query.activa !== undefined && query.activa !== '') {
      where.activa = String(query.activa) === 'true';
    }
    if (query.especialidadId) {
      where.especialidadId = Number(query.especialidadId);
    }
    return prisma.categoriaServicio.findMany({
      where,
      include: {
        especialidad: { select: { id: true, nombre: true, activa: true } },
        _count: { select: { solicitudes: true } },
      },
      orderBy: { id: 'asc' },
    });
  },

  async crearCategoria({ nombre, especialidadId, activa }) {
    if (!nombre || !String(nombre).trim()) {
      throw crearError(400, 'El nombre de la categoría es obligatorio', 'VALIDACION_FALLIDA');
    }
    if (!especialidadId) {
      throw crearError(400, 'especialidadId es obligatorio', 'VALIDACION_FALLIDA');
    }

    const nombreLimpio = String(nombre).trim();
    const [existente, especialidad] = await Promise.all([
      prisma.categoriaServicio.findUnique({ where: { nombre: nombreLimpio } }),
      prisma.especialidad.findUnique({ where: { id: Number(especialidadId) } }),
    ]);

    if (existente) {
      throw crearError(409, `Ya existe la categoría "${nombreLimpio}"`, 'CONFLICTO');
    }
    if (!especialidad) {
      throw crearError(404, 'La especialidad indicada no existe', 'NO_ENCONTRADO');
    }

    return prisma.categoriaServicio.create({
      data: {
        nombre: nombreLimpio,
        especialidadId: Number(especialidadId),
        activa: activa !== undefined ? Boolean(activa) : true,
      },
      include: {
        especialidad: { select: { id: true, nombre: true } },
      },
    });
  },

  async actualizarCategoria(id, { nombre, especialidadId, activa }) {
    const idNum = Number(id);
    const actual = await prisma.categoriaServicio.findUnique({ where: { id: idNum } });
    if (!actual) throw crearError(404, 'Categoría de servicio no encontrada', 'NO_ENCONTRADO');

    const data = {};
    if (nombre !== undefined) {
      const nombreLimpio = String(nombre).trim();
      if (!nombreLimpio) throw crearError(400, 'El nombre no puede estar vacío', 'VALIDACION_FALLIDA');
      if (nombreLimpio !== actual.nombre) {
        const dup = await prisma.categoriaServicio.findUnique({ where: { nombre: nombreLimpio } });
        if (dup) throw crearError(409, `Ya existe la categoría "${nombreLimpio}"`, 'CONFLICTO');
      }
      data.nombre = nombreLimpio;
    }
    if (especialidadId !== undefined) {
      const esp = await prisma.especialidad.findUnique({ where: { id: Number(especialidadId) } });
      if (!esp) throw crearError(404, 'La especialidad indicada no existe', 'NO_ENCONTRADO');
      data.especialidadId = Number(especialidadId);
    }
    if (activa !== undefined) {
      data.activa = Boolean(activa);
    }

    return prisma.categoriaServicio.update({
      where: { id: idNum },
      data,
      include: { especialidad: { select: { id: true, nombre: true } } },
    });
  },

  async eliminarCategoria(id) {
    const idNum = Number(id);
    const actual = await prisma.categoriaServicio.findUnique({
      where: { id: idNum },
      include: { _count: { select: { solicitudes: true } } },
    });
    if (!actual) throw crearError(404, 'Categoría de servicio no encontrada', 'NO_ENCONTRADO');

    if (actual._count.solicitudes > 0) {
      throw crearError(
        409,
        'No se puede eliminar la categoría porque tiene solicitudes asociadas. Use PATCH con activa=false para desactivarla.',
        'CONFLICTO'
      );
    }

    await prisma.categoriaServicio.delete({ where: { id: idNum } });
    return { id: idNum, eliminada: true };
  },

  // ─── Prioridades y Estados ─────────────────────────────────────────────────
  async listarPrioridades() {
    return prisma.prioridad.findMany({ orderBy: { plazoHoras: 'asc' } });
  },

  async actualizarPrioridad(id, { plazoHoras }) {
    const idNum = Number(id);
    const actual = await prisma.prioridad.findUnique({ where: { id: idNum } });
    if (!actual) throw crearError(404, 'Prioridad no encontrada', 'NO_ENCONTRADO');

    const horas = Number(plazoHoras);
    if (!Number.isFinite(horas) || horas <= 0) {
      throw crearError(400, 'plazoHoras debe ser un número mayor a 0', 'VALIDACION_FALLIDA');
    }

    return prisma.prioridad.update({
      where: { id: idNum },
      data: { plazoHoras: horas },
    });
  },

  async listarEstados() {
    return prisma.estado.findMany({ orderBy: { id: 'asc' } });
  },
};

module.exports = catalogoService;
// Modulo de catalogos verificado por Jonathan Vergara (I4)
