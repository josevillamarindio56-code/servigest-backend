// Servicio de Asignación y Reasignación Justificada de Técnicos
// (I4 - Jonathan Vergara - Semana 2)
const prisma = require('../config/db');
const { crearError } = require('../middlewares/errorHandler');
const notificacionService = require('./notificacion.service');

const ESTADOS_PERMITIDOS_ASIGNACION = [
  'registrada',
  'aprobada',
  'asignada',
  'en_proceso',
  'pendiente_informacion',
];

const exigirActor = require('./actorAutenticado');
const asignacionService = {
  // POST /api/solicitudes/:id/asignaciones
  async asignarTecnico(solicitudId, datos, usuario) {
    const asignadoPorId = exigirActor(usuario);
    const rol = String(usuario?.rol || '').toLowerCase();
    if (!['administrador', 'coordinador'].includes(rol)) {
      throw crearError(403, 'Solo el coordinador o administrador puede asignar técnicos', 'SIN_PERMISO');
    }

    const tecnicoId = Number(datos?.tecnicoId);
    const justificacion = datos?.justificacion ? String(datos.justificacion).trim() : '';

    if (!tecnicoId || Number.isNaN(tecnicoId)) {
      throw crearError(400, 'El campo tecnicoId es obligatorio', 'VALIDACION_FALLIDA');
    }
    if (!justificacion) {
      throw crearError(422, 'La justificación es obligatoria para asignar o reasignar un técnico', 'JUSTIFICACION_REQUERIDA');
    }

    const solicitud = await prisma.solicitud.findUnique({
      where: { id: Number(solicitudId) },
      include: {
        estado: true,
        categoria: true,
        cliente: true,
        asignaciones: {
          where: { activa: true },
          include: { tecnico: { include: { usuario: true } } },
        },
      },
    });

    if (!solicitud) {
      throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
    }

    const estadoActual = solicitud.estado?.nombre;
    if (!ESTADOS_PERMITIDOS_ASIGNACION.includes(estadoActual)) {
      throw crearError(
        409,
        `No se puede asignar técnico a una solicitud en estado "${estadoActual}"`,
        'TRANSICION_INVALIDA'
      );
    }

    const tecnico = await prisma.tecnico.findUnique({
      where: { id: tecnicoId },
      include: {
        usuario: { select: { id: true, nombre: true, correo: true, activo: true } },
        especialidades: { include: { especialidad: true } },
        asignaciones: {
          where: {
            activa: true,
            solicitud: { estado: { esFinal: false } },
          },
        },
      },
    });

    if (!tecnico || !tecnico.activo || !tecnico.usuario?.activo) {
      throw crearError(404, 'Técnico no encontrado o inactivo', 'NO_ENCONTRADO');
    }

    if (!tecnico.disponible) {
      throw crearError(422, 'El técnico seleccionado no se encuentra disponible', 'TECNICO_NO_DISPONIBLE');
    }

    // Validar que el técnico posea la especialidad requerida por la categoría de la solicitud
    const especialidadRequeridaId = solicitud.categoria?.especialidadId;
    const tieneEspecialidad = tecnico.especialidades.some(
      (te) => Number(te.especialidadId) === Number(especialidadRequeridaId)
    );
    if (!tieneEspecialidad) {
      throw crearError(
        422,
        'El técnico no posee la especialidad requerida para la categoría de esta solicitud',
        'ESPECIALIDAD_NO_COINCIDE'
      );
    }

    // Validar carga máxima (descontando si ya tenía asignada esta misma solicitud)
    const asignacionesActivasDistintas = (tecnico.asignaciones || []).filter(
      (a) => Number(a.solicitudId) !== Number(solicitud.id)
    ).length;

    if (asignacionesActivasDistintas >= Number(tecnico.cargaMaxima)) {
      throw crearError(
        422,
        `El técnico ya alcanzó su carga máxima de solicitudes activas (${tecnico.cargaMaxima})`,
        'CARGA_EXCEDIDA'
      );
    }

    const esReasignacion = solicitud.asignaciones && solicitud.asignaciones.length > 0;

    const resultado = await prisma.$transaction(async (tx) => {
      // 1. Si ya existía asignación activa, desactivarla primero (respeta índice único uq_asignacion_activa)
      if (esReasignacion) {
        await tx.asignacion.updateMany({
          where: { solicitudId: solicitud.id, activa: true },
          data: { activa: false },
        });
      }

      // 2. Crear nueva asignación activa
      const nuevaAsignacion = await tx.asignacion.create({
        data: {
          solicitudId: solicitud.id,
          tecnicoId: tecnico.id,
          asignadoPorId,
          justificacion,
          activa: true,
        },
        include: {
          tecnico: {
            include: {
              usuario: { select: { id: true, nombre: true, correo: true } },
            },
          },
          asignadoPor: { select: { id: true, nombre: true } },
        },
      });

      // 3. Si la solicitud estaba en registrada o aprobada, pasa a asignada
      let estadoDestino = solicitud.estado;
      if (['registrada', 'aprobada'].includes(estadoActual)) {
        const estadoAsignada = await tx.estado.findUnique({ where: { nombre: 'asignada' } });
        if (estadoAsignada) {
          estadoDestino = estadoAsignada;
          await tx.solicitud.update({
            where: { id: solicitud.id },
            data: { estadoId: estadoAsignada.id },
          });
        }
      }

      // 4. Registrar auditoría en historial_estados
      await tx.historialEstado.create({
        data: {
          solicitudId: solicitud.id,
          estadoAnteriorId: solicitud.estadoId,
          estadoNuevoId: estadoDestino.id,
          usuarioId: asignadoPorId,
          comentario: `${esReasignacion ? 'Reasignación' : 'Asignación'} a técnico ${tecnico.usuario.nombre}: ${justificacion}`,
        },
      });

      return { nuevaAsignacion, esReasignacion };
    });

    // 5. Emitir notificaciones en BD y SSE (al técnico asignado y al cliente)
    await notificacionService.notificarCambioSolicitud({
      solicitudId: solicitud.id,
      codigo: solicitud.codigo,
      tipo: 'asignacion',
      mensaje: `${esReasignacion ? 'Reasignación' : 'Nueva asignación'} de servicio técnico (${tecnico.usuario.nombre}). Motivo: ${justificacion}`,
      destinatariosIds: [tecnico.usuario.id, solicitud.cliente?.usuarioId],
    });

    return resultado.nuevaAsignacion;
  },

  // GET /api/solicitudes/:id/asignaciones
  async listarPorSolicitud(solicitudId, usuario) {
    exigirActor(usuario);
    const acceso = {};
    const where = { solicitudId: Number(solicitudId) };
    if (usuario.rol === 'cliente') {
      acceso.clienteId = usuario.clienteId;
    } else if (usuario.rol === 'tecnico') {
      if (!Number.isSafeInteger(usuario.tecnicoId) || usuario.tecnicoId <= 0) {
        throw crearError(401, 'Perfil de técnico incompleto', 'NO_AUTENTICADO');
      }
      acceso.asignaciones = { some: { activa: true, tecnicoId: usuario.tecnicoId } };
      where.tecnicoId = usuario.tecnicoId;
    }

    const solicitud = await prisma.solicitud.findFirst({
      where: { id: where.solicitudId, ...acceso },
      select: { id: true },
    });

    if (!solicitud) {
      throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
    }

    // Revalidar el acceso si hubo una reasignación entre ambas consultas.
    if (usuario.rol === 'cliente' || usuario.rol === 'tecnico') where.solicitud = acceso;
    const esCliente = usuario.rol === 'cliente';
    const historial = await prisma.asignacion.findMany({
      where,
      orderBy: { creadaEn: 'desc' },
      include: {
        tecnico: {
          include: {
            usuario: {
              select: esCliente
                ? { id: true, nombre: true }
                : { id: true, nombre: true, correo: true },
            },
            especialidades: { include: { especialidad: true } },
          },
        },
        asignadoPor: {
          select: esCliente ? { nombre: true } : { id: true, nombre: true },
        },
      },
    });
    if (usuario.rol === 'tecnico' && !historial.some(a => a.activa)) {
      throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
    }
    return historial;
  },
};

module.exports = asignacionService;
