// Servicio de Dashboard Gerencial con métricas reales desde PostgreSQL
// (I4 - Jonathan Vergara - Semana 2)
const prisma = require('../config/db');
const solicitudService = require('./solicitud.service');
const exigirActor = require('./actorAutenticado');
const { crearError } = require('../middlewares/errorHandler');

const dashboardService = {
  // GET /api/dashboard/indicadores
  async obtenerIndicadores(query = {}, usuario) {
    exigirActor(usuario);
    const { rol } = usuario;
    if (rol === 'tecnico' && (!Number.isSafeInteger(usuario.tecnicoId) || usuario.tecnicoId <= 0)) {
      throw crearError(401, 'Perfil de técnico incompleto', 'NO_AUTENTICADO');
    }
    const {
      desde = query.fechaDesde,
      hasta = query.fechaHasta,
      prioridadId,
      categoriaId,
      tecnicoId,
    } = query;

    const where = {};

    if (prioridadId) where.prioridadId = Number(prioridadId);
    if (categoriaId) where.categoriaId = Number(categoriaId);

    if (desde || hasta) {
      where.creadaEn = {};
      if (desde) where.creadaEn.gte = new Date(desde);
      if (hasta) where.creadaEn.lte = new Date(hasta);
    }

    if (tecnicoId) {
      where.asignaciones = {
        some: { activa: true, tecnicoId: Number(tecnicoId) },
      };
    }

    // Restricción de visibilidad según rol (Regla del Contrato Sección 7)
    const filtroTecnicos = { activo: true };
    if (rol === 'cliente') {
      where.clienteId = usuario.clienteId;
    } else if (rol === 'tecnico') {
      where.asignaciones = { some: { activa: true, tecnicoId: usuario.tecnicoId } };
      filtroTecnicos.id = usuario.tecnicoId;
    }

    const [solicitudes, estados, prioridades, tecnicos] = await Promise.all([
      prisma.solicitud.findMany({
        where,
        orderBy: { creadaEn: 'asc' },
        include: {
          estado: true,
          prioridad: true,
        },
      }),
      prisma.estado.findMany({ orderBy: { id: 'asc' } }),
      prisma.prioridad.findMany({ orderBy: { id: 'asc' } }),
      rol === 'cliente' ? [] : prisma.tecnico.findMany({
        where: filtroTecnicos,
        select: {
          id: true,
          disponible: true,
          cargaMaxima: true,
          usuario: { select: { nombre: true } },
          especialidades: { select: { especialidad: { select: { nombre: true } } } },
          asignaciones: {
            select: { id: true },
            where: {
              activa: true,
              solicitud: { estado: { esFinal: false } },
            },
          },
        },
      }),
    ]);

    // 1. Solicitudes por estado
    const conteoEstadoMap = new Map(estados.map((e) => [e.nombre, 0]));
    // 2. Solicitudes por prioridad
    const conteoPrioridadMap = new Map(prioridades.map((p) => [p.nombre, 0]));

    let enPlazo = 0;
    let fueraDePlazo = 0;
    let proximasAVencer = 0;
    let vencidas = 0;
    let sumaHorasResolucion = 0;
    let totalResueltasCerradas = 0;

    // Mapa para evolución temporal por día (YYYY-MM-DD)
    const evolucionMap = new Map();

    for (const sol of solicitudes) {
      const estNombre = sol.estado?.nombre || 'registrada';
      const prioNombre = sol.prioridad?.nombre || 'media';

      conteoEstadoMap.set(estNombre, (conteoEstadoMap.get(estNombre) || 0) + 1);
      conteoPrioridadMap.set(prioNombre, (conteoPrioridadMap.get(prioNombre) || 0) + 1);

      const indPlazo = solicitudService.calcularIndicadoresPlazo(sol);
      if (indPlazo.vencida) vencidas += 1;
      if (indPlazo.proximaAVencer) proximasAVencer += 1;

      if (indPlazo.cumplimientoPlazo === true) {
        enPlazo += 1;
      } else if (indPlazo.cumplimientoPlazo === false) {
        fueraDePlazo += 1;
      }

      if (['resuelta', 'cerrada'].includes(estNombre)) {
        const inicio = new Date(sol.creadaEn).getTime();
        const fin = new Date(sol.cerradaEn || sol.actualizadaEn || new Date()).getTime();
        const horas = Math.max((fin - inicio) / (1000 * 60 * 60), 0.1);
        sumaHorasResolucion += horas;
        totalResueltasCerradas += 1;
      }

      const fechaCreacionDia = new Date(sol.creadaEn).toISOString().slice(0, 10);
      if (!evolucionMap.has(fechaCreacionDia)) {
        evolucionMap.set(fechaCreacionDia, { fecha: fechaCreacionDia, creadas: 0, cerradas: 0 });
      }
      evolucionMap.get(fechaCreacionDia).creadas += 1;

      if (sol.cerradaEn) {
        const fechaCierreDia = new Date(sol.cerradaEn).toISOString().slice(0, 10);
        if (!evolucionMap.has(fechaCierreDia)) {
          evolucionMap.set(fechaCierreDia, { fecha: fechaCierreDia, creadas: 0, cerradas: 0 });
        }
        evolucionMap.get(fechaCierreDia).cerradas += 1;
      }
    }

    const porEstado = Array.from(conteoEstadoMap.entries()).map(([estado, total]) => ({
      estado,
      total,
    }));

    const porPrioridad = Array.from(conteoPrioridadMap.entries()).map(([prioridad, total]) => ({
      prioridad,
      total,
    }));

    const cargaPorTecnico = tecnicos.map((t) => {
      const activas = (t.asignaciones || []).length;
      const cargaMaxima = Number(t.cargaMaxima || 5);
      return {
        tecnicoId: t.id,
        nombre: t.usuario?.nombre || `Técnico #${t.id}`,
        disponible: t.disponible,
        activas,
        cargaMaxima,
        porcentajeOcupacion: cargaMaxima > 0 ? Number(((activas / cargaMaxima) * 100).toFixed(1)) : 0,
        especialidades: (t.especialidades || []).map((te) => te.especialidad?.nombre).filter(Boolean),
      };
    });

    const tiempoPromedioResolucionHoras =
      totalResueltasCerradas > 0
        ? Number((sumaHorasResolucion / totalResueltasCerradas).toFixed(2))
        : 0;

    const totalEvaluadasPlazo = enPlazo + fueraDePlazo;
    const porcentajeCumplimiento =
      totalEvaluadasPlazo > 0
        ? Number(((enPlazo / totalEvaluadasPlazo) * 100).toFixed(1))
        : 100;

    const evolucionTemporal = Array.from(evolucionMap.values()).sort((a, b) =>
      a.fecha.localeCompare(b.fecha)
    );

    return {
      totalSolicitudes: solicitudes.length,
      porEstado,
      porPrioridad,
      cargaPorTecnico,
      tiempoPromedioResolucionHoras,
      cumplimientoPlazos: {
        enPlazo,
        fueraDePlazo,
        porcentaje: porcentajeCumplimiento,
      },
      proximasAVencer,
      vencidas,
      evolucionTemporal,
    };
  },
};

module.exports = dashboardService;
