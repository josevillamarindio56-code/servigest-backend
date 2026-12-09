// Servicio: lógica de negocio para solicitudes, plazos y reapertura autorizada
// (I2 - Joseph Chicaiza & I1 - José Villamar)
const prisma = require('../config/db');
const solicitudRepository = require('../repositories/solicitud.repository');
const historialRepository = require('../repositories/historial.repository');
const notificacionService = require('./notificacion.service');
const { crearError } = require('../middlewares/errorHandler');

const LIMITE_MAXIMO_PAGINACION = 100;
const MAX_INTENTOS_CREACION_SOLICITUD = 5;

function esColisionCodigoSolicitud(error) {
  if (error?.code !== 'P2002') return false;

  const objetivo = error.meta?.target;
  if (objetivo === undefined) return true;

  const campos = Array.isArray(objetivo) ? objetivo : [objetivo];
  return campos.some((campo) => String(campo).toLowerCase().includes('codigo'));
}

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

// Transiciones permitidas para un técnico con asignación activa.
const TRANSICIONES_TECNICO = {
  asignada: ['en_proceso', 'pendiente_informacion'],
  en_proceso: ['pendiente_informacion', 'resuelta'],
  pendiente_informacion: ['en_proceso'],
};

// ─── Generar código único de solicitud (ej. SOL-2026-0001) ────────────────
async function generarCodigo(tx) {
  const anio = new Date().getFullYear();
  const prefijo = `SOL-${anio}-`;

  const ultima = await solicitudRepository.buscarUltimoCodigo(prefijo, tx);

  let siguienteNumero = 1;
  if (ultima && ultima.codigo) {
    const partes = ultima.codigo.split('-');
    const ultimoNum = parseInt(partes[2], 10);
    if (!Number.isNaN(ultimoNum)) {
      siguienteNumero = ultimoNum + 1;
    }
  } else {
    const total = await solicitudRepository.contarTotal(tx);
    siguienteNumero = total + 1;
  }

  let codigoCandidato = `${prefijo}${String(siguienteNumero).padStart(4, '0')}`;
  while (await solicitudRepository.existeCodigo(codigoCandidato, tx)) {
    siguienteNumero++;
    codigoCandidato = `${prefijo}${String(siguienteNumero).padStart(4, '0')}`;
  }

  return codigoCandidato;
}

// ─── Helpers para buscar Estado y Prioridad en BD ─────────────────────────
async function resolverEstado(estadoInput, tx) {
  if (!estadoInput) throw crearError(422, 'El estado es obligatorio');

  const estado = typeof estadoInput === 'number' || /^\d+$/.test(String(estadoInput))
    ? await solicitudRepository.buscarEstado({ id: Number(estadoInput) }, tx)
    : await solicitudRepository.buscarEstado({ nombre: String(estadoInput).toLowerCase().trim() }, tx);

  if (!estado) throw crearError(422, `Estado no válido: "${estadoInput}"`);
  return estado;
}

async function resolverPrioridad({ prioridadId, prioridad }, tx) {
  let registro = null;
  if (prioridadId !== undefined && prioridadId !== null) {
    registro = await solicitudRepository.buscarPrioridad({ id: Number(prioridadId) }, tx);
  } else if (prioridad) {
    registro = await solicitudRepository.buscarPrioridad({
      nombre: String(prioridad).toLowerCase().trim(),
    }, tx);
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

function formatearHorasMinutos(ms) {
  const totalMin = Math.max(0, Math.floor(ms / (1000 * 60)));
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function calcularIndicadoresPlazo(solicitud) {
  if (!solicitud || !solicitud.fechaLimite) {
    return {
      vencida: false,
      proximaAVencer: false,
      cumplimientoPlazo: null,
      horasRestantes: null,
      tiempoRestanteHHMM: null,
      bloqueadaPorVencimiento: false,
      continuidadAutorizada: Boolean(solicitud?.continuidadAutorizadaEn),
    };
  }

  const ahora = new Date();
  const limite = new Date(solicitud.fechaLimite);
  const creada = solicitud.creadaEn ? new Date(solicitud.creadaEn) : ahora;
  const esFinal = solicitud.estado?.esFinal || ['resuelta', 'cerrada', 'cancelada'].includes(solicitud.estado?.nombre);
  const continuidadAutorizada = Boolean(solicitud.continuidadAutorizadaEn);

  const msRestantes = limite.getTime() - ahora.getTime();
  const horasRestantes = Number((msRestantes / (1000 * 60 * 60)).toFixed(2));

  if (esFinal) {
    const fechaCierre = solicitud.cerradaEn ? new Date(solicitud.cerradaEn) : new Date(solicitud.actualizadaEn || ahora);
    return {
      vencida: false,
      proximaAVencer: false,
      cumplimientoPlazo: solicitud.estado?.nombre === 'cancelada' ? null : fechaCierre <= limite,
      horasRestantes: 0,
      tiempoRestanteHHMM: '00:00',
      bloqueadaPorVencimiento: false,
      continuidadAutorizada,
    };
  }

  const vencida = ahora > limite;
  const plazoTotalMs = Math.max(limite.getTime() - creada.getTime(), 1);
  const porcentajeRestante = msRestantes / plazoTotalMs;
  const proximaAVencer = !vencida && (porcentajeRestante <= 0.2 || msRestantes <= 4 * 60 * 60 * 1000);
  const bloqueadaPorVencimiento = vencida && !continuidadAutorizada;

  return {
    vencida,
    proximaAVencer,
    cumplimientoPlazo: !vencida,
    horasRestantes,
    tiempoRestanteHHMM: vencida ? '00:00' : formatearHorasMinutos(msRestantes),
    bloqueadaPorVencimiento,
    continuidadAutorizada,
  };
}

function enriquecerSolicitud(solicitud) {
  if (!solicitud) return null;
  return {
    ...solicitud,
    plazo: calcularIndicadoresPlazo(solicitud),
  };
}

function validarParametrosListado(query) {
  const {
    page = query.pagina || 1,
    limit = query.limite || 20,
    estadoId,
    prioridadId,
    categoriaId,
    clienteId,
    tecnicoId,
    fechaDesde = query.desde,
    fechaHasta = query.hasta,
  } = query;

  const filtros = {
    page: validarEnteroPositivo(page, 'page'),
    limit: validarEnteroPositivo(limit, 'limit', undefined, LIMITE_MAXIMO_PAGINACION),
    estadoId: validarIdFiltro(estadoId, 'estadoId'),
    prioridadId: validarIdFiltro(prioridadId, 'prioridadId'),
    categoriaId: validarIdFiltro(categoriaId, 'categoriaId'),
    clienteId: validarIdFiltro(clienteId, 'clienteId'),
    tecnicoId: validarIdFiltro(tecnicoId, 'tecnicoId'),
    fechaDesde: validarFechaConsulta(fechaDesde, 'desde'),
    fechaHasta: validarFechaConsulta(fechaHasta, 'hasta'),
  };

  if (filtros.fechaDesde && filtros.fechaHasta && filtros.fechaDesde > filtros.fechaHasta) {
    throw crearError(400, 'desde no puede ser posterior a hasta', 'VALIDACION_FALLIDA');
  }

  return filtros;
}

function construirFiltrosListado(query, usuario, filtros) {
  const where = {};

  if (filtros.estadoId) {
    where.estadoId = filtros.estadoId;
  } else if (query.estado) {
    where.estado = { nombre: String(query.estado).toLowerCase().trim() };
  }

  if (filtros.prioridadId) {
    where.prioridadId = filtros.prioridadId;
  } else if (query.prioridad) {
    where.prioridad = { nombre: String(query.prioridad).toLowerCase().trim() };
  }

  if (filtros.categoriaId) where.categoriaId = filtros.categoriaId;
  if (filtros.clienteId) where.clienteId = filtros.clienteId;

  if (filtros.tecnicoId) {
    where.asignaciones = {
      some: { activa: true, tecnicoId: filtros.tecnicoId },
    };
  }

  if (query.q && String(query.q).trim()) {
    const texto = String(query.q).trim();
    where.OR = [
      { codigo: { contains: texto, mode: 'insensitive' } },
      { descripcion: { contains: texto, mode: 'insensitive' } },
      { equipoAfectado: { contains: texto, mode: 'insensitive' } },
    ];
  }

  if (filtros.fechaDesde || filtros.fechaHasta) {
    where.creadaEn = {};
    if (filtros.fechaDesde) where.creadaEn.gte = filtros.fechaDesde;
    if (filtros.fechaHasta) where.creadaEn.lte = filtros.fechaHasta;
  }

  if (query.vencidas === 'true') {
    where.fechaLimite = { lt: new Date() };
    where.estado = { ...(where.estado || {}), esFinal: false };
  }

  if (query.porVencer === 'true') {
    const ahora = new Date();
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

  return where;
}

function exigirActor(usuario) {
  if (!Number.isSafeInteger(usuario?.id) || usuario.id <= 0 ||
      typeof usuario.rol !== 'string' || !usuario.rol.trim()) {
    throw crearError(401, 'Contexto de autenticación incompleto', 'NO_AUTENTICADO');
  }
  return usuario.id;
}

const solicitudService = {
  calcularFechaLimite,
  calcularIndicadoresPlazo,
  TRANSICIONES_VALIDAS,

  // ── POST /api/solicitudes — Crear solicitud + primer historial en transacción
  async crear(datos, usuario) {
    const creadaPorIdFinal = exigirActor(usuario);
    const rol = String(usuario?.rol || '').toLowerCase();
    if (!['administrador', 'coordinador', 'cliente'].includes(rol)) {
      throw crearError(403, 'No tienes permiso para registrar solicitudes', 'SIN_PERMISO');
    }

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

    let clienteIdFinal;
    if (rol === 'cliente') {
      clienteIdFinal = Number(usuario?.clienteId);
      if (!clienteIdFinal) {
        throw crearError(403, 'El usuario cliente no tiene un cliente asociado', 'SIN_PERMISO');
      }
      if (clienteIdBody !== undefined && Number(clienteIdBody) !== clienteIdFinal) {
        throw crearError(403, 'No puedes registrar solicitudes para otro cliente', 'SIN_PERMISO');
      }
    } else {
      clienteIdFinal = Number(clienteIdBody);
    }
    if (!clienteIdFinal) {
      throw crearError(422, 'clienteId es obligatorio para registrar la solicitud');
    }

    let solicitudCreada;
    for (let intento = 1; intento <= MAX_INTENTOS_CREACION_SOLICITUD; intento++) {
      try {
        solicitudCreada = await solicitudRepository.enTransaccion(async (tx) => {
          const prioridadObj  = await resolverPrioridad({ prioridadId, prioridad }, tx);
          const estadoInicial = await resolverEstado('registrada', tx);

          const [categoriaExiste, sedeExiste] = await Promise.all([
            solicitudRepository.buscarCategoriaServicio(categoriaId, tx),
            solicitudRepository.buscarSede(sedeId, tx),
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

          const nueva = await solicitudRepository.crearConRelacionesRegistro({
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
          }, tx);

          await historialRepository.crear({
            solicitudId:      nueva.id,
            estadoAnteriorId: null,
            estadoNuevoId:    estadoInicial.id,
            usuarioId:        creadaPorIdFinal,
            comentario:       'Solicitud registrada en el sistema',
          }, tx);

          return nueva;
        });
        break;
      } catch (error) {
        if (!esColisionCodigoSolicitud(error)) throw error;
        if (intento === MAX_INTENTOS_CREACION_SOLICITUD) {
          throw crearError(
            409,
            'No se pudo asignar un código único después de varios intentos. Vuelve a registrar la solicitud.',
            'CONFLICTO_CODIGO'
          );
        }
      }
    }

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
    const filtros = validarParametrosListado(query);
    const where = construirFiltrosListado(query, usuario, filtros);

    const resultado = await solicitudRepository.listar({
      where,
      page: filtros.page,
      limit: filtros.limit,
    });

    return {
      ...resultado,
      solicitudes: resultado.solicitudes.map(enriquecerSolicitud),
    };
  },

  // ── PATCH /api/solicitudes/:id/estado — Cambiar estado con reglas de negocio
  async cambiarEstado(id, { estadoNuevoNombre, resolucion, comentario, reabrir }, usuario) {
    const usuarioAccionId = exigirActor(usuario);
    const solicitud = await solicitudRepository.buscarPorId(id);
    if (!solicitud) throw crearError(404, 'Solicitud no encontrada');

    if (usuario?.rol === 'cliente') {
      if (solicitud.clienteId !== Number(usuario.clienteId)) {
        throw crearError(404, 'Solicitud no encontrada');
      }
      throw crearError(403, 'El rol cliente no está autorizado para cambiar el estado de la solicitud');
    }

    const indPlazo = calcularIndicadoresPlazo(solicitud);
    const rol = String(usuario?.rol || '').toLowerCase();
    if (rol === 'tecnico') {
      const asignada = solicitud.asignaciones.some(
        (a) => a.activa && (a.tecnicoId === Number(usuario.tecnicoId) || a.tecnico?.usuarioId === Number(usuario.id))
      );
      if (!asignada) {
        throw crearError(403, 'No tienes permiso para modificar una solicitud que no está asignada a tu cargo');
      }
      if (indPlazo.bloqueadaPorVencimiento) {
        throw crearError(
          403,
          'Esta solicitud está vencida y bloqueada por incumplimiento de SLA. Debe ser evaluada y autorizada por un Coordinador o Administrador antes de registrar nuevas acciones.',
          'SOLICITUD_BLOQUEADA_SLA'
        );
      }
    }

    const estadoActualNombre = solicitud.estado.nombre;
    const estadoDestinoObj   = await resolverEstado(estadoNuevoNombre);
    const destinoNombre      = estadoDestinoObj.nombre;

    // Control formal de cierre: el Técnico no puede cerrar solicitudes directamente
    if (rol === 'tecnico' && destinoNombre === 'cerrada') {
      throw crearError(
        403,
        'El cierre formal de la solicitud solo puede ser ejecutado por un Coordinador o Administrador.',
        'SIN_PERMISO'
      );
    }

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

    const permitidasPorRol =
      rol === 'tecnico'
        ? TRANSICIONES_TECNICO[estadoActualNombre] || []
        : ['administrador', 'coordinador'].includes(rol)
          ? permitidos
          : [];
    if (!permitidasPorRol.includes(destinoNombre)) {
      throw crearError(403, 'Tu rol no está autorizado para realizar esta transición', 'SIN_PERMISO');
    }

    // Control de cierre en solicitudes vencidas bloqueadas: requiere autorización de continuidad previa
    if (destinoNombre === 'cerrada' && indPlazo.bloqueadaPorVencimiento) {
      throw crearError(
        409,
        'La solicitud se encuentra vencida y bloqueada por SLA. Autoriza primero su continuidad antes de proceder al cierre formal.',
        'SOLICITUD_BLOQUEADA_SLA'
      );
    }

    // Regla 1: No cerrar solicitudes sin resolución documentada → 422 Unprocessable Entity
    const resolucionFinal = resolucion?.trim() || solicitud.resolucion?.trim();
    if (destinoNombre === 'cerrada' && !resolucionFinal) {
      throw crearError(422, 'No se puede cerrar la solicitud sin una resolución documentada');
    }


    const actualizada = await solicitudRepository.enTransaccion(async (tx) => {
      // Compare-and-set: no aplicar una transición si otra petición ya cambió
      // el estado leído y validado arriba.
      const resultadoActualizacion = await solicitudRepository.actualizarEstadoCondicional(
        id,
        solicitud.estadoId,
        {
          estadoId: estadoDestinoObj.id,
          ...(resolucion?.trim() && { resolucion: resolucion.trim() }),
          ...(destinoNombre === 'cerrada' && { cerradaEn: new Date() }),
        },
        tx
      );

      if (resultadoActualizacion.count !== 1) {
        const solicitudExistente = await solicitudRepository.buscarId(id, tx);
        if (!solicitudExistente) {
          throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
        }
        throw crearError(
          409,
          'La solicitud cambió de estado mientras se procesaba la actualización. Vuelve a consultar e intenta otra vez.',
          'TRANSICION_INVALIDA'
        );
      }

      const sol = await solicitudRepository.buscarParaRespuestaCambioEstado(id, tx);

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
    const usuarioAccionId = exigirActor(usuario);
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

  // ── POST /api/solicitudes/:id/autorizar-continuidad — Autorizar continuidad de solicitud vencida
  async autorizarContinuidad(id, { justificacion, horasExtension } = {}, usuario) {
    const usuarioAccionId = exigirActor(usuario);
    const rol = String(usuario?.rol || '').toLowerCase();
    if (!['administrador', 'coordinador'].includes(rol)) {
      throw crearError(
        403,
        'Solo un Administrador o Coordinador puede evaluar y autorizar la continuidad de una solicitud vencida',
        'SIN_PERMISO'
      );
    }

    const solicitud = await solicitudRepository.buscarPorId(id);
    if (!solicitud) throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');

    if (solicitud.estado?.esFinal || ['cerrada', 'cancelada'].includes(solicitud.estado?.nombre)) {
      throw crearError(409, 'No se puede autorizar continuidad sobre una solicitud en estado final', 'TRANSICION_INVALIDA');
    }

    const textoJustificacion = String(justificacion || '').trim();
    if (!textoJustificacion) {
      throw crearError(422, 'La justificación es obligatoria para autorizar la continuidad', 'JUSTIFICACION_REQUERIDA');
    }

    const plazo = calcularIndicadoresPlazo(solicitud);
    if (!plazo.vencida || !plazo.bloqueadaPorVencimiento) {
      throw crearError(
        409,
        'Solo se puede autorizar continuidad cuando la solicitud está vencida y bloqueada por SLA',
        'CONTINUIDAD_NO_REQUERIDA'
      );
    }

    let extensionNum;
    if (horasExtension !== undefined) {
      if (typeof horasExtension !== 'number' || !Number.isFinite(horasExtension) || horasExtension <= 0) {
        throw crearError(422, 'Las horas de extensión deben ser un número finito mayor que cero', 'EXTENSION_INVALIDA');
      }
      extensionNum = horasExtension;
    }

    const fechaAutorizacion = new Date();
    const nuevaFechaLimite = extensionNum === undefined
      ? undefined
      : new Date(fechaAutorizacion.getTime() + extensionNum * 60 * 60 * 1000);
    if (nuevaFechaLimite && !Number.isFinite(nuevaFechaLimite.getTime())) {
      throw crearError(422, 'Las horas de extensión exceden el rango de fecha permitido', 'EXTENSION_INVALIDA');
    }

    const actualizada = await solicitudRepository.enTransaccion(async (tx) => {
      const sol = await solicitudRepository.actualizarContinuidad(id, {
        estadoId: solicitud.estadoId,
        fechaAutorizacion,
      }, {
          continuidadAutorizadaEn: fechaAutorizacion,
          continuidadAutorizadaPorId: usuarioAccionId,
          continuidadJustificacion: textoJustificacion,
          ...(nuevaFechaLimite ? { fechaLimite: nuevaFechaLimite } : {}),
      }, tx);
      if (!sol) {
        throw crearError(
          409,
          'La solicitud dejó de estar vencida y bloqueada antes de autorizar la continuidad',
          'CONTINUIDAD_NO_REQUERIDA'
        );
      }

      await historialRepository.crear({
        solicitudId: Number(id),
        estadoAnteriorId: solicitud.estadoId,
        estadoNuevoId: solicitud.estadoId,
        usuarioId: usuarioAccionId,
        comentario: `[AUTORIZACIÓN DE CONTINUIDAD SLA] (${rol}): ${textoJustificacion}${extensionNum !== undefined ? ` | Extensión concedida: +${extensionNum}h` : ''}`,
      }, tx);

      return sol;
    });

    const tecnicoUsuarioId = solicitud.asignaciones?.[0]?.tecnico?.usuario?.id;
    await notificacionService.notificarCambioSolicitud({
      solicitudId: Number(id),
      codigo: solicitud.codigo,
      tipo: 'cambio_estado',
      mensaje: `Continuidad operativa autorizada tras vencimiento SLA (${rol}). Motivo: ${textoJustificacion}`,
      destinatariosIds: [solicitud.cliente?.usuarioId, solicitud.creadaPorId, tecnicoUsuarioId],
    });

    return enriquecerSolicitud(actualizada);
  },

  // ── POST /api/solicitudes/:id/peticiones-reapertura — Petición formal de reapertura por Cliente
  async solicitarReaperturaCliente(id, { motivo, descripcion } = {}, usuario) {
    const usuarioId = exigirActor(usuario);
    const rol = String(usuario?.rol || '').toLowerCase();
    if (rol !== 'cliente') {
      throw crearError(
        403,
        'Esta petición corresponde exclusivamente al rol Cliente que registró la solicitud',
        'SIN_PERMISO'
      );
    }

    const solicitud = await solicitudRepository.buscarPorId(id);
    if (!solicitud || solicitud.clienteId !== Number(usuario.clienteId)) {
      throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
    }

    const estadoActual = solicitud.estado?.nombre;
    const indPlazo = calcularIndicadoresPlazo(solicitud);
    if (!['cerrada', 'resuelta'].includes(estadoActual) && !indPlazo.vencida) {
      throw crearError(
        409,
        `Solo puedes solicitar reapertura cuando la solicitud esté resuelta, cerrada o vencida (estado actual: "${estadoActual}")`,
        'TRANSICION_INVALIDA'
      );
    }

    const motivoLimpio = String(motivo || '').trim();
    const descLimpia = String(descripcion || '').trim();
    if (!motivoLimpio) {
      throw crearError(422, 'El motivo de reapertura es obligatorio', 'VALIDACION_FALLIDA');
    }
    if (!descLimpia) {
      throw crearError(422, 'La descripción detallada del problema es obligatoria', 'VALIDACION_FALLIDA');
    }

    const yaPendiente = await prisma.solicitudReapertura.findFirst({
      where: { solicitudId: Number(id), estado: 'pendiente' },
    });
    if (yaPendiente) {
      throw crearError(409, 'Ya existe una petición de reapertura pendiente de revisión para esta solicitud', 'CONFLICTO');
    }


    let peticion;
    try {
      peticion = await prisma.$transaction(async (tx) => {
        const creada = await tx.solicitudReapertura.create({
          data: {
            solicitudId: Number(id),
            solicitadaPorId: usuarioId,
            motivo: motivoLimpio,
            descripcion: descLimpia,
            estado: 'pendiente',
          },
          include: {
            solicitadaPor: { select: { id: true, nombre: true, correo: true } },
            solicitud: { select: { id: true, codigo: true } },
          },
        });

        await historialRepository.crear({
          solicitudId: Number(id),
          estadoAnteriorId: solicitud.estadoId,
          estadoNuevoId: solicitud.estadoId,
          usuarioId,
          comentario: `[PETICIÓN DE REAPERTURA - CLIENTE] Motivo: ${motivoLimpio} — Detalle: ${descLimpia}`,
        }, tx);

        return creada;
      });
    } catch (error) {
      if (error.code === 'P2002') {
        throw crearError(409, 'Ya existe una petición de reapertura pendiente de revisión para esta solicitud', 'CONFLICTO');
      }
      throw error;
    }

    // Notificar únicamente a Administradores y Coordinadores autorizados
    let autorizadoresIds = [];
    if (prisma.usuario && typeof prisma.usuario.findMany === 'function') {
      const autorizadores = await prisma.usuario.findMany({
        where: { activo: true, rol: { nombre: { in: ['administrador', 'coordinador'] } } },
        select: { id: true },
      });
      autorizadoresIds = autorizadores.map((u) => u.id);
    }

    await notificacionService.notificarCambioSolicitud({
      solicitudId: Number(id),
      codigo: solicitud.codigo,
      tipo: 'solicitud_informacion',
      mensaje: `Nueva petición de reapertura enviada por el cliente. Motivo: ${motivoLimpio}`,
      destinatariosIds: autorizadoresIds,
    });

    return peticion;
  },

  // ── GET /api/solicitudes/:id/peticiones-reapertura
  async listarPeticionesPorSolicitud(id, usuario) {
    await this.obtenerPorId(id, usuario);
    return prisma.solicitudReapertura.findMany({
      where: { solicitudId: Number(id) },
      orderBy: { creadaEn: 'desc' },
      include: {
        solicitadaPor: { select: { id: true, nombre: true, correo: true } },
        evaluadaPor: { select: { id: true, nombre: true } },
      },
    });
  },

  // ── GET /api/reaperturas/peticiones — Bandeja para Coordinador/Admin
  async listarPeticionesReapertura(query = {}, usuario = {}) {
    const rol = String(usuario?.rol || '').toLowerCase();
    if (!['administrador', 'coordinador'].includes(rol)) {
      throw crearError(403, 'Solo Administrador o Coordinador puede consultar la bandeja general de reaperturas', 'SIN_PERMISO');
    }

    const where = {};
    if (query.estado) {
      where.estado = String(query.estado).toLowerCase().trim();
    }

    return prisma.solicitudReapertura.findMany({
      where,
      orderBy: { creadaEn: 'desc' },
      include: {
        solicitud: {
          select: {
            id: true,
            codigo: true,
            estado: { select: { id: true, nombre: true } },
            cliente: { select: { id: true, razonSocial: true } },
            categoria: { select: { id: true, nombre: true } },
          },
        },
        solicitadaPor: { select: { id: true, nombre: true, correo: true } },
        evaluadaPor: { select: { id: true, nombre: true } },
      },
    });
  },

  // ── PATCH /api/reaperturas/peticiones/:peticionId/evaluar — Aprobar o Rechazar petición
  async evaluarPeticionReapertura(peticionId, { decision, justificacion } = {}, usuario) {
    const usuarioAccionId = exigirActor(usuario);
    const rol = String(usuario?.rol || '').toLowerCase();
    if (!['administrador', 'coordinador'].includes(rol)) {
      throw crearError(
        403,
        'Solo un Administrador o Coordinador puede aprobar o rechazar peticiones de reapertura',
        'SIN_PERMISO'
      );
    }

    const decisionNorm = String(decision || '').toLowerCase().trim();
    if (!['aprobar', 'rechazar'].includes(decisionNorm)) {
      throw crearError(422, 'El campo decision debe ser "aprobar" o "rechazar"', 'VALIDACION_FALLIDA');
    }

    const textoJustificacion = String(justificacion || '').trim();
    if (!textoJustificacion) {
      throw crearError(422, 'La justificación es obligatoria para aprobar o rechazar la petición', 'JUSTIFICACION_REQUERIDA');
    }

    const peticion = await prisma.solicitudReapertura.findUnique({
      where: { id: Number(peticionId) },
      include: {
        solicitud: {
          include: {
            estado: true,
            cliente: { select: { id: true, usuarioId: true } },
            asignaciones: {
              where: { activa: true },
              include: { tecnico: { include: { usuario: { select: { id: true, nombre: true } } } } },
            },
          },
        },
      },
    });

    if (!peticion) {
      throw crearError(404, 'Petición de reapertura no encontrada', 'NO_ENCONTRADO');
    }
    if (peticion.estado !== 'pendiente') {
      throw crearError(409, `Esta petición ya fue evaluada (estado actual: "${peticion.estado}")`, 'CONFLICTO');
    }

    const solicitud = peticion.solicitud;
    const estadoEnProceso = decisionNorm === 'aprobar' ? await resolverEstado('en_proceso') : null;

    const resultado = await prisma.$transaction(async (tx) => {
      const cambioPeticion = await tx.solicitudReapertura.updateMany({
        where: { id: Number(peticionId), estado: 'pendiente' },
        data: {
          estado: decisionNorm === 'aprobar' ? 'aprobada' : 'rechazada',
          evaluadaPorId: usuarioAccionId,
          justificacionEvaluacion: textoJustificacion,
          evaluadaEn: new Date(),
        },
      });
      if (cambioPeticion.count !== 1) {
        throw crearError(409, 'La petición ya fue evaluada por otro usuario', 'CONFLICTO');
      }

      const petActualizada = await tx.solicitudReapertura.findUnique({
        where: { id: Number(peticionId) },
        include: {
          solicitadaPor: { select: { id: true, nombre: true, correo: true } },
          evaluadaPor: { select: { id: true, nombre: true } },
        },
      });

      if (decisionNorm === 'aprobar') {
        const cambioSolicitud = await tx.solicitud.updateMany({
          where: { id: solicitud.id, estadoId: solicitud.estadoId },
          data: {
            estadoId: estadoEnProceso.id,
            cerradaEn: null,
            continuidadAutorizadaEn: new Date(),
            continuidadAutorizadaPorId: usuarioAccionId,
            continuidadJustificacion: `Reapertura aprobada: ${textoJustificacion}`,
          },
        });
        if (cambioSolicitud.count !== 1) {
          throw crearError(409, 'La solicitud cambió mientras se evaluaba la petición de reapertura', 'CONFLICTO');
        }

        await historialRepository.crear({
          solicitudId: solicitud.id,
          estadoAnteriorId: solicitud.estadoId,
          estadoNuevoId: estadoEnProceso.id,
          usuarioId: usuarioAccionId,
          comentario: `[REAPERTURA APROBADA] (${rol}): ${textoJustificacion}`,
        }, tx);
      } else {
        await historialRepository.crear({
          solicitudId: solicitud.id,
          estadoAnteriorId: solicitud.estadoId,
          estadoNuevoId: solicitud.estadoId,
          usuarioId: usuarioAccionId,
          comentario: `[REAPERTURA RECHAZADA] (${rol}): ${textoJustificacion}`,
        }, tx);
      }

      return petActualizada;
    });

    const tecnicoUsuarioId = solicitud.asignaciones?.[0]?.tecnico?.usuario?.id;
    const destinatarios =
      decisionNorm === 'aprobar'
        ? [peticion.solicitadaPorId, solicitud.cliente?.usuarioId, tecnicoUsuarioId]
        : [peticion.solicitadaPorId, solicitud.cliente?.usuarioId];

    await notificacionService.notificarCambioSolicitud({
      solicitudId: solicitud.id,
      codigo: solicitud.codigo,
      tipo: 'cambio_estado',
      mensaje:
        decisionNorm === 'aprobar'
          ? `Petición de reapertura APROBADA (${rol}). Flujo habilitado nuevamente en estado "en_proceso". Justificación: ${textoJustificacion}`
          : `Petición de reapertura RECHAZADA (${rol}). Motivo: ${textoJustificacion}`,
      destinatariosIds: destinatarios,
    });

    return resultado;
  },

  // ── GET /api/solicitudes/:id/historial — Consultar auditoría inalterable
  async obtenerHistorial(id, usuario) {
    await this.obtenerPorId(id, usuario);
    return await historialRepository.obtenerPorSolicitud(id);
  },
};

module.exports = solicitudService;
