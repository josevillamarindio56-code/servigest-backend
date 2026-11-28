// Pruebas unitarias de reglas de negocio críticas (I2 - Joseph Chicaiza)
// Se simulan Prisma y los repositorios: no necesitan base de datos.
// Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', 'src');
const abs = (p) => require.resolve(path.join(root, p));

// ─── Estado simulado de la "base de datos" ────────────────────────────────
const ESTADOS = {
  registrada: 1, aprobada: 2, asignada: 3, en_proceso: 4,
  pendiente_informacion: 5, resuelta: 6, cerrada: 7, cancelada: 8,
};
let solicitudActual = null;
let estadoConcurrenteAntesDeActualizar = null;
const historialCreado = [];
let listadoCapturado = null;
let ultimaSolicitudCodigo = null;
let totalSolicitudesFake = 0;
const codigosExistentes = new Set();
let prioridadFake = { id: 2, nombre: 'media', plazoHoras: 24 };
let categoriaFake = { id: 3, nombre: 'Hardware', activa: true, especialidadId: 1 };
let sedeFake = { id: 4, nombre: 'Matriz', clienteId: 1, activa: true };
let transaccionActiva = false;
let transaccionesIniciadas = 0;
let actualizacionesCondicionales = 0;
let solicitudCreadaTx = null;
let txActualizacionEstado = null;
let txHistorialUltimo = null;
let notificacionDuranteTransaccion = null;

function restablecerDatosDePrueba() {
  solicitudActual = null;
  estadoConcurrenteAntesDeActualizar = null;
  historialCreado.length = 0;
  listadoCapturado = null;
  ultimaSolicitudCodigo = null;
  totalSolicitudesFake = 0;
  codigosExistentes.clear();
  prioridadFake = { id: 2, nombre: 'media', plazoHoras: 24 };
  categoriaFake = { id: 3, nombre: 'Hardware', activa: true, especialidadId: 1 };
  sedeFake = { id: 4, nombre: 'Matriz', clienteId: 1, activa: true };
  transaccionActiva = false;
  transaccionesIniciadas = 0;
  actualizacionesCondicionales = 0;
  solicitudCreadaTx = null;
  txActualizacionEstado = null;
  txHistorialUltimo = null;
  notificacionDuranteTransaccion = null;
}

test.beforeEach(restablecerDatosDePrueba);

const nombreEstadoPorId = (id) => Object.keys(ESTADOS).find((nombre) => ESTADOS[nombre] === id);
const estadoPorId = (id) => {
  const nombre = nombreEstadoPorId(id);
  return nombre
    ? { id, nombre, esFinal: ['cerrada', 'cancelada'].includes(nombre) }
    : null;
};

const prismaFalso = {
  estado: {
    findUnique: async ({ where }) => {
      if (where.nombre && ESTADOS[where.nombre]) {
        return { id: ESTADOS[where.nombre], nombre: where.nombre, esFinal: ['cerrada', 'cancelada'].includes(where.nombre) };
      }
      return null;
    },
  },
  solicitud: {
    findUnique: async ({ where }) => solicitudActual?.id === where.id ? solicitudActual : null,
    update: async ({ data }) => {
      solicitudActual = {
        ...solicitudActual,
        ...data,
        estado: estadoPorId(data.estadoId),
      };
      return solicitudActual;
    },
    updateMany: async ({ where, data }) => {
      if (estadoConcurrenteAntesDeActualizar) {
        solicitudActual = {
          ...solicitudActual,
          estadoId: ESTADOS[estadoConcurrenteAntesDeActualizar],
          estado: estadoPorId(ESTADOS[estadoConcurrenteAntesDeActualizar]),
        };
        estadoConcurrenteAntesDeActualizar = null;
      }
      if (!solicitudActual || solicitudActual.id !== where.id || solicitudActual.estadoId !== where.estadoId) {
        return { count: 0 };
      }
      solicitudActual = {
        ...solicitudActual,
        ...data,
        estado: estadoPorId(data.estadoId),
      };
      return { count: 1 };
    },
  },
  $transaction: async (fn) => fn(prismaFalso),
};

const repoSolicitudFalso = {
  enTransaccion: async (fn) => {
    const tx = { id: Symbol('tx') };
    transaccionesIniciadas++;
    transaccionActiva = true;
    try { return await fn(tx); }
    finally { transaccionActiva = false; }
  },
  buscarUltimoCodigo: async () => ultimaSolicitudCodigo,
  contarTotal: async () => totalSolicitudesFake,
  existeCodigo: async (codigo) => codigosExistentes.has(codigo),
  buscarEstado: async (where) => {
    if (where.id !== undefined) return estadoPorId(where.id);
    return ESTADOS[where.nombre] ? estadoPorId(ESTADOS[where.nombre]) : null;
  },
  buscarPrioridad: async () => prioridadFake,
  buscarCategoriaServicio: async (id) => categoriaFake?.id === Number(id) ? categoriaFake : null,
  buscarSede: async (id) => sedeFake?.id === Number(id) ? sedeFake : null,
  crearConRelacionesRegistro: async (data, tx) => {
    solicitudCreadaTx = tx;
    const nueva = {
      id: 101,
      ...data,
      cliente: { id: data.clienteId, usuarioId: 20 },
      sede: sedeFake,
      categoria: categoriaFake,
      prioridad: prioridadFake,
      estado: estadoPorId(data.estadoId),
      asignaciones: [],
    };
    solicitudActual = nueva;
    codigosExistentes.add(data.codigo);
    return nueva;
  },
  actualizarEstadoCondicional: async (id, estadoId, data, tx) => {
    actualizacionesCondicionales++;
    txActualizacionEstado = tx;
    return prismaFalso.solicitud.updateMany({
      where: { id: Number(id), estadoId: Number(estadoId) }, data,
    });
  },
  buscarId: async (id) => solicitudActual?.id === Number(id) ? { id: solicitudActual.id } : null,
  buscarParaRespuestaCambioEstado: async (id) => solicitudActual?.id === Number(id) ? solicitudActual : null,
  buscarPorId: async () => solicitudActual,
  listar: async (parametros) => {
    listadoCapturado = parametros;
    return { solicitudes: [], meta: { pagina: parametros.page, limite: parametros.limit, total: 0, totalPaginas: 0 } };
  },
};
const repoHistorialFalso = {
  crear: async (datos, tx) => { historialCreado.push(datos); txHistorialUltimo = tx; return datos; },
  obtenerPorSolicitud: async () => [],
};
const notificacionFalsa = {
  notificarCambioSolicitud: async () => { notificacionDuranteTransaccion = transaccionActiva; },
};

const inyectar = (ruta, exports) => {
  require.cache[abs(ruta)] = { id: abs(ruta), filename: abs(ruta), loaded: true, exports };
};
inyectar('config/db.js', prismaFalso);
inyectar('repositories/solicitud.repository.js', repoSolicitudFalso);
inyectar('repositories/historial.repository.js', repoHistorialFalso);
inyectar('services/notificacion.service.js', notificacionFalsa);

const service = require(abs('services/solicitud.service.js'));

// ─── Helpers ──────────────────────────────────────────────────────────────
const crearSolicitud = (estadoNombre, extra = {}) => ({
  id: 1,
  clienteId: 1,
  creadaPorId: 2,
  estadoId: ESTADOS[estadoNombre],
  estado: { id: ESTADOS[estadoNombre], nombre: estadoNombre, esFinal: ['cerrada', 'cancelada'].includes(estadoNombre) },
  resolucion: null,
  fechaLimite: new Date(Date.now() + 24 * 3600 * 1000),
  creadaEn: new Date(),
  asignaciones: [],
  ...extra,
});

const admin = { id: 1, rol: 'administrador' };
const rechazaCon = (promesa, status) =>
  assert.rejects(promesa, (e) => { assert.equal(e.status, status, `se esperaba ${status} y fue ${e.status}: ${e.message}`); return true; });

test('Creación: genera código sin colisiones y guarda solicitud e historial en la misma transacción', async () => {
  const anio = new Date().getFullYear();
  ultimaSolicitudCodigo = { codigo: `SOL-${anio}-0007` };
  codigosExistentes.add(`SOL-${anio}-0008`);
  codigosExistentes.add(`SOL-${anio}-0009`);

  const creada = await service.crear({
    categoriaId: 3,
    prioridadId: 2,
    sedeId: 4,
    descripcion: '  No enciende  ',
    equipoAfectado: '  Router  ',
  }, { id: 20, rol: 'cliente', clienteId: 1 });

  assert.equal(creada.codigo, `SOL-${anio}-0010`);
  assert.equal(creada.descripcion, 'No enciende');
  assert.equal(creada.equipoAfectado, 'Router');
  assert.equal(creada.estado.nombre, 'registrada');
  assert.ok(creada.fechaLimite instanceof Date);
  assert.equal(historialCreado.length, 1);
  assert.equal(historialCreado[0].solicitudId, creada.id);
  assert.equal(historialCreado[0].estadoAnteriorId, null);
  assert.equal(historialCreado[0].estadoNuevoId, ESTADOS.registrada);
  assert.ok(solicitudCreadaTx);
  assert.equal(txHistorialUltimo, solicitudCreadaTx);
  assert.equal(notificacionDuranteTransaccion, false);
});

const datosNuevaSolicitud = (clienteId) => ({
  categoriaId: 3,
  prioridadId: 2,
  sedeId: 4,
  descripcion: 'No enciende',
  clienteId,
});

test('Creación: rechaza al técnico antes de iniciar la transacción y no registra historial', async () => {
  await rechazaCon(service.crear(datosNuevaSolicitud(1), { id: 30, rol: 'tecnico', tecnicoId: 1 }), 403);
  assert.equal(transaccionesIniciadas, 0);
  assert.equal(historialCreado.length, 0);
});

test('Creación: el cliente registra únicamente para el cliente asociado a su usuario', async () => {
  const propia = await service.crear(datosNuevaSolicitud(1), { id: 20, rol: 'cliente', clienteId: 1 });
  assert.equal(propia.clienteId, 1);
  assert.equal(historialCreado.length, 1);

  restablecerDatosDePrueba();
  await rechazaCon(service.crear(datosNuevaSolicitud(2), { id: 20, rol: 'cliente', clienteId: 1 }), 403);
  assert.equal(transaccionesIniciadas, 0);
  assert.equal(historialCreado.length, 0);
});

test('Creación: administrador y coordinador pueden registrar para el cliente indicado', async () => {
  for (const rol of ['administrador', 'coordinador']) {
    restablecerDatosDePrueba();
    sedeFake = { ...sedeFake, clienteId: 2 };
    const creada = await service.crear(datosNuevaSolicitud(2), { id: 30, rol });
    assert.equal(creada.clienteId, 2, `rol ${rol}`);
    assert.equal(historialCreado.length, 1, `rol ${rol}`);
  }
});

// ─── Validación de consultas y paginación ─────────────────────────────────
test('Listado: conserva los valores por defecto y valida page/limit positivos', async () => {
  await service.listar({}, admin);
  assert.equal(listadoCapturado.page, 1);
  assert.equal(listadoCapturado.limit, 20);

  await service.listar({ page: '3', limit: '100' }, admin);
  assert.equal(listadoCapturado.page, 3);
  assert.equal(listadoCapturado.limit, 100);
});

test('Listado: rechaza page y limit cero, negativos, fraccionarios y no numéricos (400)', async () => {
  for (const page of ['0', '-1', '1.5', 'abc']) {
    await rechazaCon(service.listar({ page }, admin), 400);
  }
  for (const limit of ['0', '-1', '1.5', 'abc', '101']) {
    await rechazaCon(service.listar({ limit }, admin), 400);
  }
  await service.listar({ pagina: '2', limite: '10' }, admin);
  assert.equal(listadoCapturado.page, 2);
  assert.equal(listadoCapturado.limit, 10);
});

test('Listado: valida fechas ISO, fechas calendario y el orden del rango (400)', async () => {
  await rechazaCon(service.listar({ desde: 'no-es-fecha' }, admin), 400);
  await rechazaCon(service.listar({ hasta: '2026-02-30' }, admin), 400);
  await rechazaCon(service.listar({ desde: '2026-02-30T10:00:00Z' }, admin), 400);
  await rechazaCon(service.listar({ desde: '2026-04-02', hasta: '2026-04-01' }, admin), 400);

  await service.listar({ desde: '2026-04-01', hasta: '2026-04-02T00:00:00Z' }, admin);
  assert.equal(listadoCapturado.where.creadaEn.gte.toISOString(), '2026-04-01T00:00:00.000Z');
  assert.equal(listadoCapturado.where.creadaEn.lte.toISOString(), '2026-04-02T00:00:00.000Z');
});

test('Listado: conserva filtros numéricos y búsqueda insensible existente', async () => {
  await service.listar({
    estadoId: '2', prioridadId: '3', categoriaId: '4', clienteId: '5', tecnicoId: '6', q: '  Router  ',
  }, admin);
  assert.equal(listadoCapturado.where.estadoId, 2);
  assert.equal(listadoCapturado.where.prioridadId, 3);
  assert.equal(listadoCapturado.where.categoriaId, 4);
  assert.equal(listadoCapturado.where.clienteId, 5);
  assert.deepEqual(listadoCapturado.where.asignaciones, { some: { activa: true, tecnicoId: 6 } });
  assert.deepEqual(listadoCapturado.where.OR, [
    { codigo: { contains: 'Router', mode: 'insensitive' } },
    { descripcion: { contains: 'Router', mode: 'insensitive' } },
    { equipoAfectado: { contains: 'Router', mode: 'insensitive' } },
  ]);
  await rechazaCon(service.listar({ categoriaId: 'abc' }, admin), 400);
});

test('Listado: limita cliente al ID autenticado aunque el query solicite otro', async () => {
  await service.listar({ clienteId: '99' }, { id: 10, rol: 'cliente', clienteId: 7 });
  assert.deepEqual(listadoCapturado.where, { clienteId: 7 });
});

test('Listado: limita técnico a sus asignaciones activas por tecnicoId', async () => {
  await service.listar({ tecnicoId: '99' }, { id: 10, rol: 'tecnico', tecnicoId: 7 });
  assert.deepEqual(listadoCapturado.where, {
    asignaciones: { some: { activa: true, tecnicoId: 7 } },
  });
});

test('Listado: identifica al técnico por usuarioId si no hay tecnicoId autenticado', async () => {
  await service.listar({ tecnicoId: '99' }, { id: 10, rol: 'tecnico' });
  assert.deepEqual(listadoCapturado.where, {
    asignaciones: { some: { activa: true, tecnico: { usuarioId: 10 } } },
  });
});

test('Listado: vencidas filtra fechas límite anteriores y excluye estados finales', async () => {
  const antes = Date.now();
  await service.listar({ vencidas: 'true' }, admin);
  const despues = Date.now();
  assert.ok(listadoCapturado.where.fechaLimite.lt.getTime() >= antes);
  assert.ok(listadoCapturado.where.fechaLimite.lt.getTime() <= despues);
  assert.deepEqual(listadoCapturado.where.estado, { esFinal: false });
});

test('Listado: porVencer filtra las próximas cuatro horas y excluye estados finales', async () => {
  const antes = Date.now();
  await service.listar({ porVencer: 'true' }, admin);
  const despues = Date.now();
  const { gt, lte } = listadoCapturado.where.fechaLimite;
  assert.ok(gt.getTime() >= antes && gt.getTime() <= despues);
  assert.ok(lte.getTime() >= antes + 4 * 60 * 60 * 1000);
  assert.ok(lte.getTime() <= despues + 4 * 60 * 60 * 1000);
  assert.deepEqual(listadoCapturado.where.estado, { esFinal: false });
});

test('Listado: vencidas y porVencer simultáneos conservan el filtro porVencer aplicado al final', async () => {
  const antes = Date.now();
  await service.listar({ vencidas: 'true', porVencer: 'true' }, admin);
  const despues = Date.now();
  const { gt, lte } = listadoCapturado.where.fechaLimite;

  assert.ok(gt instanceof Date);
  assert.ok(gt.getTime() >= antes && gt.getTime() <= despues);
  assert.ok(lte instanceof Date);
  assert.equal(lte.getTime(), gt.getTime() + 4 * 60 * 60 * 1000);
  assert.deepEqual(listadoCapturado.where.estado, { esFinal: false });
});

test('Listado: combina filtros completos y da precedencia a estadoId y prioridadId', async () => {
  await service.listar({
    estadoId: '2', estado: 'cancelada',
    prioridadId: '3', prioridad: 'urgente',
    categoriaId: '4', clienteId: '5', tecnicoId: '6',
    desde: '2026-06-01', hasta: '2026-06-30T23:59:59-05:00', q: ' Router ',
  }, admin);

  assert.deepEqual(listadoCapturado.where, {
    estadoId: 2,
    prioridadId: 3,
    categoriaId: 4,
    clienteId: 5,
    asignaciones: { some: { activa: true, tecnicoId: 6 } },
    OR: [
      { codigo: { contains: 'Router', mode: 'insensitive' } },
      { descripcion: { contains: 'Router', mode: 'insensitive' } },
      { equipoAfectado: { contains: 'Router', mode: 'insensitive' } },
    ],
    creadaEn: {
      gte: new Date('2026-06-01T00:00:00.000Z'),
      lte: new Date('2026-07-01T04:59:59.000Z'),
    },
  });
});

test('Listado: rechaza IDs negativos, cero, fraccionarios y no numéricos en todos los filtros', async () => {
  const filtrosId = ['estadoId', 'prioridadId', 'categoriaId', 'clienteId', 'tecnicoId'];
  const valoresInvalidos = ['-1', '0', '1.5', 'abc'];
  for (const filtro of filtrosId) {
    for (const valor of valoresInvalidos) {
      await rechazaCon(service.listar({ [filtro]: valor }, admin), 400);
    }
  }
});

test('Listado: acepta las formas de paginación por separado y los nombres canónicos prevalecen juntos', async () => {
  await service.listar({ page: '3' }, admin);
  assert.equal(listadoCapturado.page, 3);
  assert.equal(listadoCapturado.limit, 20);

  await service.listar({ limit: '8' }, admin);
  assert.equal(listadoCapturado.page, 1);
  assert.equal(listadoCapturado.limit, 8);

  await service.listar({ pagina: '4' }, admin);
  assert.equal(listadoCapturado.page, 4);
  assert.equal(listadoCapturado.limit, 20);

  await service.listar({ limite: '9' }, admin);
  assert.equal(listadoCapturado.page, 1);
  assert.equal(listadoCapturado.limit, 9);

  await service.listar({ page: '5', pagina: '6', limit: '11', limite: '12' }, admin);
  assert.equal(listadoCapturado.page, 5);
  assert.equal(listadoCapturado.limit, 11);
});

test('Listado: acepta desde o hasta por separado, fechas iguales y timestamps ISO con zona horaria', async () => {
  await service.listar({ desde: '2026-07-01' }, admin);
  assert.deepEqual(listadoCapturado.where.creadaEn, { gte: new Date('2026-07-01T00:00:00.000Z') });

  await service.listar({ hasta: '2026-07-01' }, admin);
  assert.deepEqual(listadoCapturado.where.creadaEn, { lte: new Date('2026-07-01T00:00:00.000Z') });

  await service.listar({ desde: '2026-07-01', hasta: '2026-07-01' }, admin);
  assert.deepEqual(listadoCapturado.where.creadaEn, {
    gte: new Date('2026-07-01T00:00:00.000Z'),
    lte: new Date('2026-07-01T00:00:00.000Z'),
  });

  await service.listar({ desde: '2026-07-01T12:30:00+02:00' }, admin);
  assert.deepEqual(listadoCapturado.where.creadaEn, { gte: new Date('2026-07-01T10:30:00.000Z') });
});

// ─── Regla 1: no cerrar sin resolución documentada ────────────────────────
test('Regla 1: no se puede cerrar sin resolución documentada (422)', async () => {
  solicitudActual = crearSolicitud('resuelta');
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada' }, admin), 422);
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada', resolucion: '   ' }, admin), 422);
});

test('Regla 1: se puede cerrar cuando hay resolución y se registra historial', async () => {
  solicitudActual = crearSolicitud('resuelta');
  const r = await service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada', resolucion: 'Se reemplazó el equipo' }, admin);
  assert.ok(r);
  assert.equal(historialCreado.length, 1);
  assert.equal(historialCreado[0].estadoAnteriorId, ESTADOS.resuelta);
  assert.equal(historialCreado[0].estadoNuevoId, ESTADOS.cerrada);
  assert.equal(txHistorialUltimo, txActualizacionEstado);
});

// ─── Regla 2: el técnico solo modifica solicitudes asignadas a él ─────────
test('Regla 2: un técnico no asignado no puede modificar la solicitud (403)', async () => {
  solicitudActual = crearSolicitud('asignada', {
    asignaciones: [{ activa: true, tecnicoId: 99, tecnico: { usuarioId: 50 } }],
  });
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'en_proceso' }, { id: 4, rol: 'tecnico', tecnicoId: 1 }), 403);
  assert.equal(actualizacionesCondicionales, 0);
  assert.equal(historialCreado.length, 0);
  assert.equal(transaccionesIniciadas, 0);
});

test('Regla 2: el técnico asignado sí puede modificarla', async () => {
  solicitudActual = crearSolicitud('asignada', {
    asignaciones: [{ activa: true, tecnicoId: 1, tecnico: { usuarioId: 4 } }],
  });
  const r = await service.cambiarEstado(1, { estadoNuevoNombre: 'en_proceso' }, { id: 4, rol: 'tecnico', tecnicoId: 1 });
  assert.ok(r);
});

test('Autorización: aplica la matriz completa de roles a todas las transiciones', async () => {
  const transiciones = [
    ['registrada', 'aprobada'],
    ['registrada', 'asignada'],
    ['registrada', 'cancelada'],
    ['aprobada', 'asignada'],
    ['aprobada', 'cancelada'],
    ['asignada', 'en_proceso'],
    ['asignada', 'pendiente_informacion'],
    ['asignada', 'cancelada'],
    ['en_proceso', 'pendiente_informacion'],
    ['en_proceso', 'resuelta'],
    ['en_proceso', 'cancelada'],
    ['pendiente_informacion', 'en_proceso'],
    ['pendiente_informacion', 'cancelada'],
    ['resuelta', 'cerrada'],
    ['resuelta', 'en_proceso'],
  ];
  const roles = ['administrador', 'coordinador', 'tecnico'];
  const transicionesTecnico = new Set([
    'asignada->en_proceso',
    'asignada->pendiente_informacion',
    'en_proceso->pendiente_informacion',
    'en_proceso->resuelta',
    'pendiente_informacion->en_proceso',
  ]);

  for (const [origen, destino] of transiciones) {
    for (const rol of roles) {
      restablecerDatosDePrueba();
      solicitudActual = crearSolicitud(origen, {
        asignaciones: [{ activa: true, tecnicoId: 1, tecnico: { usuarioId: 4 } }],
      });
      const permitido = rol !== 'tecnico' || transicionesTecnico.has(`${origen}->${destino}`);
      const usuario = { id: rol === 'tecnico' ? 4 : 30, rol, tecnicoId: 1 };
      const datos = {
        estadoNuevoNombre: destino,
        ...(destino === 'cerrada' ? { resolucion: 'Resolución documentada' } : {}),
      };

      if (permitido) {
        await service.cambiarEstado(1, datos, usuario);
        assert.equal(historialCreado.length, 1, `${rol}: ${origen} -> ${destino}`);
        assert.equal(txHistorialUltimo, txActualizacionEstado);
      } else {
        await rechazaCon(service.cambiarEstado(1, datos, usuario), 403);
        assert.equal(historialCreado.length, 0, `${rol}: ${origen} -> ${destino}`);
        assert.equal(actualizacionesCondicionales, 0, `${rol}: ${origen} -> ${destino}`);
      }
    }
  }
});

test('Autorización: rechaza roles desconocidos sin iniciar transacción ni registrar historial', async () => {
  solicitudActual = crearSolicitud('registrada');
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'aprobada' }, { id: 8, rol: 'observador' }), 403);
  assert.equal(transaccionesIniciadas, 0);
  assert.equal(actualizacionesCondicionales, 0);
  assert.equal(historialCreado.length, 0);
});

// ─── Regla 3: el cliente solo consulta sus propios registros ──────────────
test('Regla 3: un cliente no puede ver solicitudes de otro cliente (404)', async () => {
  solicitudActual = crearSolicitud('registrada', { clienteId: 1 });
  await rechazaCon(service.obtenerPorId(1, { id: 3, rol: 'cliente', clienteId: 2 }), 404);
  await rechazaCon(service.obtenerHistorial(1, { id: 3, rol: 'cliente', clienteId: 2 }), 404);
});

test('Regla 3: el cliente sí ve su propia solicitud', async () => {
  solicitudActual = crearSolicitud('registrada', { clienteId: 1 });
  const r = await service.obtenerPorId(1, { id: 2, rol: 'cliente', clienteId: 1 });
  assert.equal(r.id, 1);
});

test('Regla 3: un cliente no puede cambiar estados (403)', async () => {
  solicitudActual = crearSolicitud('registrada', { clienteId: 1 });
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'aprobada' }, { id: 2, rol: 'cliente', clienteId: 1 }), 403);
  assert.equal(actualizacionesCondicionales, 0);
  assert.equal(historialCreado.length, 0);
  assert.equal(transaccionesIniciadas, 0);
});

// ─── Regla 4: transiciones de estado válidas / cerrada no retrocede ───────
test('Regla 4: una transición inválida se rechaza (409)', async () => {
  solicitudActual = crearSolicitud('registrada');
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'en_proceso' }, admin), 409);
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada', resolucion: 'x' }, admin), 409);
});

test('Regla 8: rechaza la transición si el estado cambió concurrentemente y no agrega historial obsoleto', async () => {
  solicitudActual = crearSolicitud('registrada');
  estadoConcurrenteAntesDeActualizar = 'aprobada';

  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'cancelada' }, admin), 409);

  assert.equal(solicitudActual.estado.nombre, 'aprobada');
  assert.equal(historialCreado.length, 0);
});

test('Regla 4: una solicitud cerrada no puede retroceder sin reapertura (409)', async () => {
  solicitudActual = crearSolicitud('cerrada');
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'en_proceso' }, admin), 409);
});

test('Regla 4: un estado inexistente se rechaza (422)', async () => {
  solicitudActual = crearSolicitud('registrada');
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'inventado' }, admin), 422);
});

test('Regla 4: una solicitud inexistente devuelve 404', async () => {
  solicitudActual = null;
  await rechazaCon(service.cambiarEstado(999, { estadoNuevoNombre: 'aprobada' }, admin), 404);
});

// ─── Regla 6: plazos calculados desde el backend ──────────────────────────
test('Regla 6: fechaLimite = ahora + plazoHoras de la prioridad', () => {
  const base = new Date('2026-01-01T10:00:00Z');
  assert.equal(service.calcularFechaLimite(4, base).toISOString(), '2026-01-01T14:00:00.000Z');
  assert.equal(service.calcularFechaLimite(24, base).toISOString(), '2026-01-02T10:00:00.000Z');
  assert.equal(service.calcularFechaLimite(168, base).toISOString(), '2026-01-08T10:00:00.000Z');
});

test('Regla 6: marca vencida, próxima a vencer y en plazo', () => {
  const ahora = Date.now();
  const hora = 3600 * 1000;
  const noFinal = { nombre: 'en_proceso', esFinal: false };

  const vencida = service.calcularIndicadoresPlazo({ fechaLimite: new Date(ahora - hora), creadaEn: new Date(ahora - 10 * hora), estado: noFinal });
  assert.equal(vencida.vencida, true);
  assert.equal(vencida.cumplimientoPlazo, false);

  const porVencer = service.calcularIndicadoresPlazo({ fechaLimite: new Date(ahora + 2 * hora), creadaEn: new Date(ahora - 70 * hora), estado: noFinal });
  assert.equal(porVencer.vencida, false);
  assert.equal(porVencer.proximaAVencer, true);

  const enPlazo = service.calcularIndicadoresPlazo({ fechaLimite: new Date(ahora + 100 * hora), creadaEn: new Date(ahora), estado: noFinal });
  assert.equal(enPlazo.vencida, false);
  assert.equal(enPlazo.proximaAVencer, false);
});

test('Regla 6: cumplimiento al cerrar depende de si se cerró a tiempo', () => {
  const ahora = Date.now();
  const hora = 3600 * 1000;
  const cerrada = { nombre: 'cerrada', esFinal: true };
  const aTiempo = service.calcularIndicadoresPlazo({
    fechaLimite: new Date(ahora + hora), creadaEn: new Date(ahora - 5 * hora), cerradaEn: new Date(ahora), estado: cerrada,
  });
  assert.equal(aTiempo.cumplimientoPlazo, true);
  const tarde = service.calcularIndicadoresPlazo({
    fechaLimite: new Date(ahora - 2 * hora), creadaEn: new Date(ahora - 5 * hora), cerradaEn: new Date(ahora), estado: cerrada,
  });
  assert.equal(tarde.cumplimientoPlazo, false);
});

// ─── Semana 2: Reapertura autorizada de solicitudes cerradas (I1 & I2) ────
test('Semana 2 (Reapertura): coordinador o administrador puede reabrir una solicitud cerrada con comentario obligatorio', async () => {
  solicitudActual = crearSolicitud('cerrada');

  const r = await service.reabrir(1, { comentario: 'Falla recurrente reportada por el cliente' }, { id: 2, rol: 'coordinador' });
  assert.ok(r);
  assert.equal(historialCreado.length, 1);
  assert.equal(historialCreado[0].estadoAnteriorId, ESTADOS.cerrada);
  assert.equal(historialCreado[0].estadoNuevoId, ESTADOS.en_proceso);
  assert.ok(historialCreado[0].comentario.includes('Reapertura autorizada'));
});

test('Semana 2 (Reapertura): conserva la derivación desde el cambio de estado genérico', async () => {
  solicitudActual = crearSolicitud('cerrada');
  const reabierta = await service.cambiarEstado(
    1,
    { estadoNuevoNombre: 'en_proceso', reabrir: true, comentario: 'Atención adicional autorizada' },
    { id: 2, rol: 'coordinador' }
  );

  assert.equal(reabierta.estado.nombre, 'en_proceso');
  assert.equal(historialCreado.length, 1);
  assert.equal(historialCreado[0].estadoAnteriorId, ESTADOS.cerrada);
  assert.equal(historialCreado[0].estadoNuevoId, ESTADOS.en_proceso);
  assert.ok(historialCreado[0].comentario.includes('Atención adicional autorizada'));
});

test('Semana 2 (Reapertura): rechaza con 422 si falta comentario obligatorio al reabrir', async () => {
  solicitudActual = crearSolicitud('cerrada');
  await rechazaCon(service.reabrir(1, { comentario: '   ' }, admin), 422);
});

test('Semana 2 (Reapertura): rechaza con 403 si un técnico o cliente intenta reabrir', async () => {
  solicitudActual = crearSolicitud('cerrada');
  await rechazaCon(service.reabrir(1, { comentario: 'Intento no autorizado' }, { id: 3, rol: 'tecnico' }), 403);
  await rechazaCon(service.reabrir(1, { comentario: 'Intento no autorizado' }, { id: 4, rol: 'cliente' }), 403);
});
