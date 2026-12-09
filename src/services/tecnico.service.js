// Servicio de Técnicos con validación de duplicados, disponibilidad y carga (I4 - Jonathan Vergara - Semana 1)
const prisma = require('../config/db');
const { crearError } = require('../middlewares/errorHandler');
const { hashPassword } = require('../utils/seguridad');

const INCLUDE_TECNICO = {
  usuario: { select: { id: true, nombre: true, correo: true, activo: true } },
  especialidades: {
    include: { especialidad: { select: { id: true, nombre: true, activa: true } } },
  },
  asignaciones: {
    where: {
      activa: true,
      solicitud: { estado: { esFinal: false } },
    },
    select: {
      id: true,
      solicitudId: true,
      solicitud: { select: { id: true, codigo: true, estado: { select: { nombre: true } } } },
    },
  },
  _count: { select: { asignaciones: true } },
};

function formatearTecnico(t) {
  if (!t) return null;
  const cargaActual = Array.isArray(t.asignaciones) ? t.asignaciones.length : 0;
  return {
    id: t.id,
    usuarioId: t.usuarioId,
    usuario: t.usuario,
    disponible: t.disponible,
    cargaMaxima: t.cargaMaxima,
    cargaActual,
    activo: t.activo,
    creadoEn: t.creadoEn,
    especialidades: (t.especialidades || []).map((te) => te.especialidad || te),
    asignacionesActivas: t.asignaciones || [],
    totalAsignacionesHistoricas: t._count?.asignaciones ?? 0,
  };
}

async function consultarTecnico(id) {
  const tecnico = await prisma.tecnico.findUnique({ where: { id }, include: INCLUDE_TECNICO });
  if (!tecnico) throw crearError(404, 'Técnico no encontrado', 'NO_ENCONTRADO');
  return formatearTecnico(tecnico);
}

const tecnicoService = {
  async listar(query = {}) {
    const where = {};
    if (query.activo !== undefined && query.activo !== '') {
      where.activo = String(query.activo) === 'true';
    }
    if (query.disponible !== undefined && query.disponible !== '') {
      where.disponible = String(query.disponible) === 'true';
    }
    if (query.especialidadId) {
      where.especialidades = {
        some: { especialidadId: Number(query.especialidadId) },
      };
    }

    const lista = await prisma.tecnico.findMany({
      where,
      include: INCLUDE_TECNICO,
      orderBy: { id: 'asc' },
    });

    return lista.map(formatearTecnico);
  },

  async listarDisponibles(query = {}) {
    const where = {
      activo: true,
      disponible: true,
      usuario: { activo: true },
    };
    if (query.especialidadId) {
      where.especialidades = {
        some: { especialidadId: Number(query.especialidadId) },
      };
    }

    const lista = await prisma.tecnico.findMany({
      where,
      include: INCLUDE_TECNICO,
      orderBy: { id: 'asc' },
    });

    return lista
      .map(formatearTecnico)
      .filter((t) => t.cargaActual < t.cargaMaxima);
  },

  async obtenerPorId(id, usuario) {
    if (!usuario?.id) throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');
    if (!['administrador', 'coordinador', 'tecnico'].includes(usuario.rol)) {
      throw crearError(403, 'Sin permiso para consultar técnicos', 'SIN_PERMISO');
    }
    const idNum = Number(id);
    if (usuario.rol === 'tecnico' && usuario.tecnicoId !== idNum) {
      throw crearError(404, 'Técnico no encontrado', 'NO_ENCONTRADO');
    }
    return consultarTecnico(idNum);
  },

  async crear(datos = {}) {
    const {
      usuarioId,
      nombre,
      correo,
      password,
      disponible,
      cargaMaxima,
      especialidadesIds = [],
    } = datos;

    const creado = await prisma.$transaction(async (tx) => {
      let uid = usuarioId ? Number(usuarioId) : null;

      if (uid) {
        const uExiste = await tx.usuario.findUnique({ where: { id: uid } });
        if (!uExiste) throw crearError(404, 'El usuario indicado no existe', 'NO_ENCONTRADO');
        const yaEsTecnico = await tx.tecnico.findUnique({ where: { usuarioId: uid } });
        if (yaEsTecnico) {
          throw crearError(409, 'Ese usuario ya tiene un perfil de técnico asociado', 'CONFLICTO');
        }
      } else {
        if (!nombre || !correo) {
          throw crearError(400, 'Se requiere usuarioId o bien nombre y correo para crear el técnico', 'VALIDACION_FALLIDA');
        }
        const correoLimpio = String(correo).toLowerCase().trim();
        const dupCorreo = await tx.usuario.findUnique({ where: { correo: correoLimpio } });
        if (dupCorreo) {
          throw crearError(409, `Ya existe un usuario con el correo "${correoLimpio}"`, 'CONFLICTO');
        }
        const rolTec = await tx.rol.findUnique({ where: { nombre: 'tecnico' } });
        const passwordHash = await hashPassword(password || '123456');
        const nuevoU = await tx.usuario.create({
          data: {
            nombre: String(nombre).trim(),
            correo: correoLimpio,
            passwordHash,
            rolId: rolTec.id,
            activo: true,
          },
        });
        uid = nuevoU.id;
      }

      const nuevoTecnico = await tx.tecnico.create({
        data: {
          usuarioId: uid,
          disponible: disponible !== undefined ? Boolean(disponible) : true,
          cargaMaxima: cargaMaxima !== undefined ? Math.max(1, Number(cargaMaxima)) : 5,
          activo: true,
        },
      });

      if (Array.isArray(especialidadesIds) && especialidadesIds.length > 0) {
        const idsUnicos = [...new Set(especialidadesIds.map((x) => Number(x)).filter(Boolean))];
        for (const espId of idsUnicos) {
          const esp = await tx.especialidad.findUnique({ where: { id: espId } });
          if (!esp) throw crearError(404, `La especialidad con ID ${espId} no existe`, 'NO_ENCONTRADO');
          await tx.tecnicoEspecialidad.create({
            data: { tecnicoId: nuevoTecnico.id, especialidadId: espId },
          });
        }
      }

      return nuevoTecnico;
    });

    return consultarTecnico(creado.id);
  },

  async actualizar(id, datos = {}) {
    const idNum = Number(id);
    const actual = await prisma.tecnico.findUnique({ where: { id: idNum } });
    if (!actual) throw crearError(404, 'Técnico no encontrado', 'NO_ENCONTRADO');

    await prisma.$transaction(async (tx) => {
      const data = {};
      if (datos.disponible !== undefined) data.disponible = Boolean(datos.disponible);
      if (datos.activo !== undefined) data.activo = Boolean(datos.activo);
      if (datos.cargaMaxima !== undefined) {
        const cm = Number(datos.cargaMaxima);
        if (!Number.isFinite(cm) || cm < 1) {
          throw crearError(400, 'cargaMaxima debe ser un número mayor o igual a 1', 'VALIDACION_FALLIDA');
        }
        data.cargaMaxima = cm;
      }

      if (Object.keys(data).length > 0) {
        await tx.tecnico.update({ where: { id: idNum }, data });
      }

      if (Array.isArray(datos.especialidadesIds)) {
        const idsUnicos = [...new Set(datos.especialidadesIds.map((x) => Number(x)).filter(Boolean))];
        await tx.tecnicoEspecialidad.deleteMany({ where: { tecnicoId: idNum } });
        for (const espId of idsUnicos) {
          const esp = await tx.especialidad.findUnique({ where: { id: espId } });
          if (!esp) throw crearError(404, `La especialidad con ID ${espId} no existe`, 'NO_ENCONTRADO');
          await tx.tecnicoEspecialidad.create({
            data: { tecnicoId: idNum, especialidadId: espId },
          });
        }
      }
    });

    return consultarTecnico(idNum);
  },

  async eliminar(id) {
    const idNum = Number(id);
    const actual = await prisma.tecnico.findUnique({
      where: { id: idNum },
      include: { _count: { select: { asignaciones: true } } },
    });
    if (!actual) throw crearError(404, 'Técnico no encontrado', 'NO_ENCONTRADO');

    if (actual._count.asignaciones > 0) {
      throw crearError(
        409,
        'No se puede eliminar el técnico porque tiene asignaciones registradas. Use PATCH con activo=false para desactivarlo.',
        'CONFLICTO'
      );
    }

    await prisma.tecnico.delete({ where: { id: idNum } });
    return { id: idNum, eliminado: true };
  },
};

module.exports = tecnicoService;
