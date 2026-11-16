// Servicio: lógica de negocio para solicitudes, plazos y reapertura autorizada
// (I2 - Joseph Chicaiza & I1 - José Villamar)
const prisma = require('../config/db');
const solicitudRepository = require('../repositories/solicitud.repository');
const historialRepository = require('../repositories/historial.repository');
const notificacionService = require('./notificacion.service');
const { crearError } = require('../middlewares/errorHandler');

const LIMITE_MAXIMO_PAGINACION = 100;

function validarEnteroPositivo(valor, campo, predeterminado, maximo) {
  if (valor === undefined) return predeterminado;
  if (typeof valor !== 'string' && typeof valor !== 'number') {
    throw crearError(400, `${campo} debe ser un entero positivo`, 'VALIDACION_FALLIDA');
  }

  const texto = String(valor).trim();
  if (!/^\d+$/.test(texto)) {
    throw crearError(400, `${campo} debe ser un entero positivo`, 'VALIDACION_FALLIDA');
  }

  const numero = Number(texto);
  if (!Number.isSafeInteger(numero) || numero < 1) {
    throw crearError(400, `${campo} debe ser un entero positivo`, 'VALIDACION_FALLIDA');
  }
  if (maximo !== undefined && numero > maximo) {
    throw crearError(400, `${campo} no puede superar ${maximo}`, 'VALIDACION_FALLIDA');
  }
  return numero;
}

function validarFechaConsulta(valor, campo) {
  if (valor === undefined || valor === null || valor === '') return undefined;
  if (typeof valor !== 'string') {
    throw crearError(400, `${campo} debe ser una fecha ISO 8601 válida`, 'VALIDACION_FALLIDA');
  }

  const esFecha = /^\d{4}-\d{2}-\d{2}$/.test(valor);
  const esFechaHora = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(valor);
  const fecha = new Date(valor);
  const fechaValida = Number.isFinite(fecha.getTime());
  const componentesFecha = valor.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let fechaCalendarioValida = false;
  if (componentesFecha) {
    const [, anioTexto, mesTexto, diaTexto] = componentesFecha;
    const anio = Number(anioTexto);
    const mes = Number(mesTexto);
    const dia = Number(diaTexto);
    const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
    const diasPorMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    fechaCalendarioValida = mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasPorMes[mes - 1];
  }

  if ((!esFecha && !esFechaHora) || !fechaValida || !fechaCalendarioValida) {
    throw crearError(400, `${campo} debe ser una fecha ISO 8601 válida`, 'VALIDACION_FALLIDA');
  }
  return fecha;
}

function validarIdFiltro(valor, campo) {
  if (valor === undefined || valor === '') return undefined;
  return validarEnteroPositivo(valor, campo);
}

// ─── Tabla de transiciones válidas (por nombre de estado) ─────────────────
const TRANSICIONES_VALIDAS = {
  registrada:            ['aprobada', 'asignada', 'cancelada'],
  aprobada:              ['asignada', 'cancelada'],
  asignada:              ['en_proceso', 'pendiente_informacion', 'cancelada'],
  en_proceso:            ['pendiente_informacion', 'resuelta', 'cancelada'],
  pendiente_informacion: ['en_proceso', 'cancelada'],
  resuelta:              ['cerrada', 'en_proceso'],
  cerrada:               [], // Regla 4: no retrocede sin reapertura autorizada y auditada
  cancelada:             [],
};

// ─── Generar código único de solicitud (ej. SOL-2026-0001) ────────────────
async function generarCodigo(tx = prisma) {
  const anio = new Date().getFullYear();
  const prefijo = `SOL-${anio}-`;

  const ultima = await tx.solicitud.findFirst({
    where: { codigo: { startsWith: prefijo } },
    orderBy: { codigo: 'desc' },
    select: { codigo: true },
  });

  let siguienteNumero = 1;
  if (ultima && ultima.codigo) {
    const partes = ultima.codigo.split('-');
    const ultimoNum = parseInt(partes[2], 10);
    if (!Number.isNaN(ultimoNum)) {
      siguienteNumero = ultimoNum + 1;
    }
  } else {
    const total = await tx.solicitud.count();
    siguienteNumero = total + 1;
  }

  let codigoCandidato = `${prefijo}${String(siguienteNumero).padStart(4, '0')}`;
  while (await tx.solicitud.findUnique({ where: { codigo: codigoCandidato } })) {
    siguienteNumero++;
    codigoCandidato = `${prefijo}${String(siguienteNumero).padStart(4, '0')}`;
  }

  return codigoCandidato;
}

// ─── Helpers para buscar Estado y Prioridad en BD ─────────────────────────
async function resolverEstado(estadoInput, tx = prisma) {
  if (!estadoInput) throw crearError(422, 'El estado es obligatorio');

  const estado = typeof estadoInput === 'number' || /^\d+$/.test(String(estadoInput))
    ? await tx.estado.findUnique({ where: { id: Number(estadoInput) } })
    : await tx.estado.findUnique({ where: { nombre: String(estadoInput).toLowerCase().trim() } });

  if (!estado) throw crearError(422, `Estado no válido: "${estadoInput}"`);
  return estado;
}

async function resolverPrioridad({ prioridadId, prioridad }, tx = prisma) {
  let registro = null;
  if (prioridadId !== undefined && prioridadId !== null) {
    registro = await tx.prioridad.findUnique({ where: { id: Number(prioridadId) } });
  } else if (prioridad) {
    registro = await tx.prioridad.findUnique({
      where: { nombre: String(prioridad).toLowerCase().trim() },
    });
  }

  if (!registro) {
    throw crearError(422, 'Prioridad no válida o no encontrada');
  }
  return registro;
}

// ─── Regla 6: Calcular fechaLimite y estado de vencimiento desde backend ──
function calcularFechaLimite(plazoHoras, fechaBase = new Date()) {
  const fecha = new Date(fechaBase);
  fecha.setHours(fecha.getHours() + Number(plazoHoras));
  return fecha;
}

function calcularIndicadoresPlazo(solicitud) {
  if (!solicitud || !solicitud.fechaLimite) {
    return {
      vencida: false,
      proximaAVencer: false,
      cumplimientoPlazo: null,
      horasRestantes: null,
    };
  }

  const ahora = new Date();
  const limite = new Date(solicitud.fechaLimite);
  const creada = solicitud.creadaEn ? new Date(solicitud.creadaEn) : ahora;
  const esFinal = solicitud.estado?.esFinal || ['resuelta', 'cerrada', 'cancelada'].includes(solicitud.estado?.nombre);

  const msRestantes = limite.getTime() - ahora.getTime();
  const horasRestantes = Number((msRestantes / (1000 * 60 * 60)).toFixed(2));

  if (esFinal) {
    const fechaCierre = solicitud.cerradaEn ? new Date(solicitud.cerradaEn) : new Date(solicitud.actualizadaEn || ahora);
    return {
      vencida: false,
      proximaAVencer: false,
      cumplimientoPlazo: fechaCierre <= limite,
      horasRestantes: 0,
    };
  }

  const vencida = ahora > limite;
  const plazoTotalMs = Math.max(limite.getTime() - creada.getTime(), 1);
  const porcentajeRestante = msRestantes / plazoTotalMs;
  const proximaAVencer = !vencida && (porcentajeRestante <= 0.2 || msRestantes <= 4 * 60 * 60 * 1000);

  return {
    vencida,
    proximaAVencer,
    cumplimientoPlazo: !vencida,
    horasRestantes,
  };
}

function enriquecerSolicitud(solicitud) {
  if (!solicitud) return null;
  return {
    ...solicitud,
    plazo: calcularIndicadoresPlazo(solicitud),
  };
}

const solicitudService = {
  calcularFechaLimite,
  calcularIndicadoresPlazo,
  TRANSICIONES_VALIDAS,

  // ── POST /api/solicitudes — Crear solicitud + primer historial en transacción
  async crear(datos, usuario) {
    const {
      categoriaId,
      prioridadId,
      prioridad,
      sedeId,
      descripcion,
      equipoAfectado,
      clienteId: clienteIdBody,
    } = datos;

    if (!categoriaId) throw crearError(422, 'categoriaId es obligatorio');
    if (!sedeId)      throw crearError(422, 'sedeId es obligatorio');
    if (!descripcion || !String(descripcion).trim()) {
      throw crearError(422, 'descripcion es obligatoria');
    }
    if (prioridadId === undefined && !prioridad) {
      throw crearError(422, 'prioridadId (o prioridad) es obligatorio');
    }

    const clienteIdFinal = Number(usuario?.clienteId || clienteIdBody);
    if (!clienteIdFinal) {
      throw crearError(422, 'clienteId es obligatorio para registrar la solicitud');
    }

    const creadaPorIdFinal = Number(usuario?.id || datos.creadaPorId || datos.usuarioId);
    if (!creadaPorIdFinal) {
      throw crearError(422, 'usuarioId / creadaPorId es obligatorio');
    }

    const solicitudCreada = await prisma.$transaction(async (tx) => {
      const prioridadObj  = await resolverPrioridad({ prioridadId, prioridad }, tx);
      const estadoInicial = await resolverEstado('registrada', tx);

      const [categoriaExiste, sedeExiste] = await Promise.all([
        tx.categoriaServicio.findUnique({ where: { id: Number(categoriaId) } }),
        tx.sede.findUnique({ where: { id: Number(sedeId) } }),
      ]);
      if (!categoriaExiste || !categoriaExiste.activa) {
        throw crearError(422, 'La categoría de servicio no existe o está inactiva');
      }
      if (!sedeExiste || !sedeExiste.activa) {
        throw crearError(422, 'La sede indicada no existe o está inactiva');
      }
      if (sedeExiste.clienteId !== clienteIdFinal) {
        throw crearError(422, 'La sede seleccionada no pertenece al cliente');
      }

      const codigo      = await generarCodigo(tx);
      const fechaLimite = calcularFechaLimite(prioridadObj.plazoHoras);

      const nueva = await tx.solicitud.create({
        data: {
          codigo,
          clienteId:      clienteIdFinal,
          sedeId:         Number(sedeId),
          categoriaId:    Number(categoriaId),
          prioridadId:    prioridadObj.id,
          estadoId:       estadoInicial.id,
          creadaPorId:    creadaPorIdFinal,
          descripcion:    String(descripcion).trim(),
          equipoAfectado: equipoAfectado ? String(equipoAfectado).trim() : null,
          fechaLimite,
        },
        include: {
          cliente:   { select: { id: true, razonSocial: true, usuarioId: true } },
          sede:      { select: { id: true, nombre: true } },
          categoria: { select: { id: true, nombre: true, especialidadId: true } },
          prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
          estado:    { select: { id: true, nombre: true, esFinal: true } },
        },
      });

      await historialRepository.crear({
        solicitudId:      nueva.id,
        estadoAnteriorId: null,
        estadoNuevoId:    estadoInicial.id,
        usuarioId:        creadaPorIdFinal,
        comentario:       'Solicitud registrada en el sistema',
      }, tx);

      return nueva;
    });

    await notificacionService.notificarCambioSolicitud({
      solicitudId: solicitudCreada.id,
      codigo: solicitudCreada.codigo,
      tipo: 'registro',
      mensaje: `Nueva solicitud registrada (${solicitudCreada.categoria?.nombre || 'Servicio técnico'})`,
      destinatariosIds: [creadaPorIdFinal, solicitudCreada.cliente?.usuarioId],
    });

    return enriquecerSolicitud(solicitudCreada);
  },

  // ── GET /api/solicitudes/:id — Obtener detalle con visibilidad por rol
  async obtenerPorId(id, usuario) {
    const solicitud = await solicitudRepository.buscarPorId(id);
    if (!solicitud) throw crearError(404, 'Solicitud no encontrada');

    if (usuario?.rol === 'cliente' && solicitud.clienteId !== Number(usuario.clienteId)) {
      throw crearError(404, 'Solicitud no encontrada');
    }

    if (usuario?.rol === 'tecnico') {
      const asignada = solicitud.asignaciones.some(
        (a) => a.activa && (a.tecnicoId === Number(usuario.tecnicoId) || a.tecnico?.usuarioId === Number(usuario.id))
      );
      if (!asignada) throw crearError(404, 'Solicitud no encontrada');
    }

    return enriquecerSolicitud(solicitud);
  },

  // ── GET /api/solicitudes — Listado paginado y filtrado (incluye q y tecnicoId)
  async listar(query, usuario) {
    const {
      page = query.pagina || 1,
      limit = query.limite || 20,
      estado,
      estadoId,
      prioridad,
      prioridadId,
      categoriaId,
      clienteId,
      tecnicoId,
      fechaDesde = query.desde,
      fechaHasta = query.hasta,
      vencidas,
      porVencer,
      q,
    } = query;

    const pageValidada = validarEnteroPositivo(page, 'page');
    const limitValidado = validarEnteroPositivo(limit, 'limit', undefined, LIMITE_MAXIMO_PAGINACION);
    const estadoIdValidado = validarIdFiltro(estadoId, 'estadoId');
    const prioridadIdValidado = validarIdFiltro(prioridadId, 'prioridadId');
    const categoriaIdValidado = validarIdFiltro(categoriaId, 'categoriaId');
    const clienteIdValidado = validarIdFiltro(clienteId, 'clienteId');
    const tecnicoIdValidado = validarIdFiltro(tecnicoId, 'tecnicoId');
    const fechaDesdeValidada = validarFechaConsulta(fechaDesde, 'desde');
    const fechaHastaValidada = validarFechaConsulta(fechaHasta, 'hasta');

    if (fechaDesdeValidada && fechaHastaValidada && fechaDesdeValidada > fechaHastaValidada) {
      throw crearError(400, 'desde no puede ser posterior a hasta', 'VALIDACION_FALLIDA');
    }

    const where = {};

    if (estadoIdValidado) {
      where.estadoId = estadoIdValidado;
    } else if (estado) {
      where.estado = { nombre: String(estado).toLowerCase().trim() };
    }

    if (prioridadIdValidado) {
      where.prioridadId = prioridadIdValidado;
    } else if (prioridad) {
      where.prioridad = { nombre: String(prioridad).toLowerCase().trim() };
    }

    if (categoriaIdValidado) where.categoriaId = categoriaIdValidado;
    if (clienteIdValidado)   where.clienteId   = clienteIdValidado;

    if (tecnicoIdValidado) {
      where.asignaciones = {
        some: { activa: true, tecnicoId: tecnicoIdValidado },
      };
    }

    if (q && String(q).trim()) {
      const texto = String(q).trim();
      where.OR = [
        { codigo: { contains: texto, mode: 'insensitive' } },
        { descripcion: { contains: texto, mode: 'insensitive' } },
        { equipoAfectado: { contains: texto, mode: 'insensitive' } },
      ];
    }

    if (fechaDesdeValidada || fechaHastaValidada) {
      where.creadaEn = {};
      if (fechaDesdeValidada) where.creadaEn.gte = fechaDesdeValidada;
      if (fechaHastaValidada) where.creadaEn.lte = fechaHastaValidada;
    }

    if (vencidas === 'true') {
      where.fechaLimite = { lt: new Date() };
      where.estado = { ...(where.estado || {}), esFinal: false };
    }

    if (porVencer === 'true') {
      const ahora  = new Date();
      const limite = new Date(ahora.getTime() + 4 * 60 * 60 * 1000);
      where.fechaLimite = { gt: ahora, lte: limite };
      where.estado = { ...(where.estado || {}), esFinal: false };
    }

    if (usuario?.rol === 'cliente') {
      where.clienteId = Number(usuario.clienteId);
    } else if (usuario?.rol === 'tecnico') {
      where.asignaciones = {
        some: {
          activa: true,
          ...(usuario.tecnicoId
            ? { tecnicoId: Number(usuario.tecnicoId) }
            : { tecnico: { usuarioId: Number(usuario.id) } }),
        },
      };
    }

    const resultado = await solicitudRepository.listar({
      where,
      page: pageValidada,
      limit: limitValidado,
    });

    return {
      ...resultado,
      solicitudes: resultado.solicitudes.map(enriquecerSolicitud),
    };
  },

  // ── PATCH /api/solicitudes/:id/estado — Cambiar estado con reglas de negocio
  async cambiarEstado(id, { estadoNuevoNombre, resolucion, comentario, reabrir }, usuario) {
    const solicitud = await solicitudRepository.buscarPorId(id);
    if (!solicitud) throw crearError(404, 'Solicitud no encontrada');

    if (usuario?.rol === 'cliente') {
      if (solicitud.clienteId !== Number(usuario.clienteId)) {
        throw crearError(404, 'Solicitud no encontrada');
      }
      throw crearError(403, 'El rol cliente no está autorizado para cambiar el estado de la solicitud');
    }

    if (usuario?.rol === 'tecnico') {
      const asignada = solicitud.asignaciones.some(
        (a) => a.activa && (a.tecnicoId === Number(usuario.tecnicoId) || a.tecnico?.usuarioId === Number(usuario.id))
      );
      if (!asignada) {
        throw crearError(403, 'No tienes permiso para modificar una solicitud que no está asignada a tu cargo');
      }
    }

    const estadoActualNombre = solicitud.estado.nombre;
    const estadoDestinoObj   = await resolverEstado(estadoNuevoNombre);
    const destinoNombre      = estadoDestinoObj.nombre;

    // Si es una solicitud cerrada y se solicita reapertura explícita
    if (estadoActualNombre === 'cerrada' && reabrir === true && destinoNombre === 'en_proceso') {
      return await this.reabrir(id, { comentario }, usuario);
    }

    // Regla 4: Una solicitud cerrada no podrá retroceder sin reapertura autorizada y auditada
    if (estadoActualNombre === 'cerrada') {
      throw crearError(409, 'Una solicitud cerrada no puede cambiar de estado sin reapertura autorizada');
    }

    const permitidos = TRANSICIONES_VALIDAS[estadoActualNombre] || [];
    if (!permitidos.includes(destinoNombre)) {
      throw crearError(
        409,
        `Transición de estado inválida: no se puede pasar de "${estadoActualNombre}" a "${destinoNombre}"`
      );
    }

    // Regla 1: No cerrar solicitudes sin resolución documentada → 422 Unprocessable Entity
    const resolucionFinal = resolucion?.trim() || solicitud.resolucion?.trim();
    if (destinoNombre === 'cerrada' && !resolucionFinal) {
      throw crearError(422, 'No se puede cerrar la solicitud sin una resolución documentada');
    }

    const usuarioAccionId = Number(usuario?.id || solicitud.creadaPorId);

    const actualizada = await prisma.$transaction(async (tx) => {
      // Compare-and-set: no aplicar una transición si otra petición ya cambió
      // el estado leído y validado arriba.
      const resultadoActualizacion = await tx.solicitud.updateMany({
        where: {
          id: Number(id),
          estadoId: solicitud.estadoId,
        },
        data: {
          estadoId: estadoDestinoObj.id,
          ...(resolucion?.trim() && { resolucion: resolucion.trim() }),
          ...(destinoNombre === 'cerrada' && { cerradaEn: new Date() }),
        },
      });

      if (resultadoActualizacion.count !== 1) {
        const solicitudExistente = await tx.solicitud.findUnique({
          where: { id: Number(id) },
          select: { id: true },
        });
        if (!solicitudExistente) {
          throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
        }
        throw crearError(
          409,
          'La solicitud cambió de estado mientras se procesaba la actualización. Vuelve a consultar e intenta otra vez.',
          'TRANSICION_INVALIDA'
        );
      }

      const sol = await tx.solicitud.findUnique({
        where: { id: Number(id) },
        include: {
          cliente:   { select: { id: true, razonSocial: true } },
          sede:      { select: { id: true, nombre: true } },
          categoria: { select: { id: true, nombre: true } },
          prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
          estado:    { select: { id: true, nombre: true, esFinal: true } },
        },
      });

      if (!sol) throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');

      await historialRepository.crear({
        solicitudId:      id,
        estadoAnteriorId: solicitud.estadoId,
        estadoNuevoId:    estadoDestinoObj.id,
        usuarioId:        usuarioAccionId,
        comentario:       comentario?.trim() || `Estado cambiado de "${estadoActualNombre}" a "${destinoNombre}"`,
      }, tx);

      return sol;
    });

    const tipoNotif =
      destinoNombre === 'cerrada'
        ? 'cierre'
        : destinoNombre === 'pendiente_informacion'
        ? 'solicitud_informacion'
        : 'cambio_estado';

    const tecnicoUsuarioId = solicitud.asignaciones?.[0]?.tecnico?.usuario?.id;
    await notificacionService.notificarCambioSolicitud({
      solicitudId: Number(id),
      codigo: solicitud.codigo,
      tipo: tipoNotif,
      mensaje: `Estado actualizado a "${destinoNombre}": ${comentario?.trim() || 'Sin observaciones adicionales'}`,
      destinatariosIds: [solicitud.creadaPorId, tecnicoUsuarioId, usuarioAccionId],
    });

    return enriquecerSolicitud(actualizada);
  },

  // ── POST /api/solicitudes/:id/reabrir — Reapertura autorizada (I1 - José Villamar)
  async reabrir(id, { comentario, motivo } = {}, usuario) {
    const solicitud = await solicitudRepository.buscarPorId(id);
    if (!solicitud) throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');

    const rol = String(usuario?.rol || '').toLowerCase();
    if (!['administrador', 'coordinador'].includes(rol)) {
      throw crearError(
        403,
        'Solo el coordinador o administrador está autorizado para reabrir una solicitud cerrada',
        'SIN_PERMISO'
      );
    }

    if (solicitud.estado?.nombre !== 'cerrada') {
      throw crearError(
        409,
        `Solo se pueden reabrir solicitudes en estado "cerrada" (estado actual: "${solicitud.estado?.nombre}")`,
        'TRANSICION_INVALIDA'
      );
    }

    const textoComentario = String(comentario || motivo || '').trim();
    if (!textoComentario) {
      throw crearError(
        422,
        'El comentario de justificación es obligatorio para la reapertura autorizada',
        'COMENTARIO_REQUERIDO'
      );
    }

    const estadoEnProceso = await resolverEstado('en_proceso');
    const usuarioAccionId = Number(usuario?.id || solicitud.creadaPorId);

    const reabierta = await prisma.$transaction(async (tx) => {
      const sol = await tx.solicitud.update({
        where: { id: Number(id) },
        data: {
          estadoId: estadoEnProceso.id,
          cerradaEn: null,
        },
        include: {
          cliente:   { select: { id: true, razonSocial: true } },
          sede:      { select: { id: true, nombre: true } },
          categoria: { select: { id: true, nombre: true } },
          prioridad: { select: { id: true, nombre: true, plazoHoras: true } },
          estado:    { select: { id: true, nombre: true, esFinal: true } },
        },
      });

      await historialRepository.crear({
        solicitudId:      Number(id),
        estadoAnteriorId: solicitud.estadoId,
        estadoNuevoId:    estadoEnProceso.id,
        usuarioId:        usuarioAccionId,
        comentario:       `Reapertura autorizada (${rol}): ${textoComentario}`,
      }, tx);

      return sol;
    });

    const tecnicoUsuarioId = solicitud.asignaciones?.[0]?.tecnico?.usuario?.id;
    await notificacionService.notificarCambioSolicitud({
      solicitudId: Number(id),
      codigo: solicitud.codigo,
      tipo: 'cambio_estado',
      mensaje: `Solicitud reabierta a "en_proceso". Motivo: ${textoComentario}`,
      destinatariosIds: [solicitud.creadaPorId, tecnicoUsuarioId, usuarioAccionId],
    });

    return enriquecerSolicitud(reabierta);
  },

  // ── GET /api/solicitudes/:id/historial — Consultar auditoría inalterable
  async obtenerHistorial(id, usuario) {
    await this.obtenerPorId(id, usuario);
    return await historialRepository.obtenerPorSolicitud(id);
  },
};

module.exports = solicitudService;
