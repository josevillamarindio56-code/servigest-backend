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
const historialCreado = [];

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
    update: async ({ data }) => ({ ...solicitudActual, ...data, estado: { id: data.estadoId, nombre: 'x', esFinal: false } }),
  },
  $transaction: async (fn) => fn(prismaFalso),
};

const repoSolicitudFalso = { buscarPorId: async () => solicitudActual };
const repoHistorialFalso = {
  crear: async (datos) => { historialCreado.push(datos); return datos; },
  obtenerPorSolicitud: async () => [],
};

const inyectar = (ruta, exports) => {
  require.cache[abs(ruta)] = { id: abs(ruta), filename: abs(ruta), loaded: true, exports };
};
inyectar('config/db.js', prismaFalso);
inyectar('repositories/solicitud.repository.js', repoSolicitudFalso);
inyectar('repositories/historial.repository.js', repoHistorialFalso);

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

// ─── Regla 1: no cerrar sin resolución documentada ────────────────────────
test('Regla 1: no se puede cerrar sin resolución documentada (422)', async () => {
  solicitudActual = crearSolicitud('resuelta');
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada' }, admin), 422);
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada', resolucion: '   ' }, admin), 422);
});

test('Regla 1: se puede cerrar cuando hay resolución y se registra historial', async () => {
  solicitudActual = crearSolicitud('resuelta');
  historialCreado.length = 0;
  const r = await service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada', resolucion: 'Se reemplazó el equipo' }, admin);
  assert.ok(r);
  assert.equal(historialCreado.length, 1);
  assert.equal(historialCreado[0].estadoAnteriorId, ESTADOS.resuelta);
  assert.equal(historialCreado[0].estadoNuevoId, ESTADOS.cerrada);
});

// ─── Regla 2: el técnico solo modifica solicitudes asignadas a él ─────────
test('Regla 2: un técnico no asignado no puede modificar la solicitud (403)', async () => {
  solicitudActual = crearSolicitud('asignada', {
    asignaciones: [{ activa: true, tecnicoId: 99, tecnico: { usuarioId: 50 } }],
  });
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'en_proceso' }, { id: 4, rol: 'tecnico', tecnicoId: 1 }), 403);
});

test('Regla 2: el técnico asignado sí puede modificarla', async () => {
  solicitudActual = crearSolicitud('asignada', {
    asignaciones: [{ activa: true, tecnicoId: 1, tecnico: { usuarioId: 4 } }],
  });
  const r = await service.cambiarEstado(1, { estadoNuevoNombre: 'en_proceso' }, { id: 4, rol: 'tecnico', tecnicoId: 1 });
  assert.ok(r);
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
});

// ─── Regla 4: transiciones de estado válidas / cerrada no retrocede ───────
test('Regla 4: una transición inválida se rechaza (409)', async () => {
  solicitudActual = crearSolicitud('registrada');
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'en_proceso' }, admin), 409);
  await rechazaCon(service.cambiarEstado(1, { estadoNuevoNombre: 'cerrada', resolucion: 'x' }, admin), 409);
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
  historialCreado.length = 0;

  const r = await service.reabrir(1, { comentario: 'Falla recurrente reportada por el cliente' }, { id: 2, rol: 'coordinador' });
  assert.ok(r);
  assert.equal(historialCreado.length, 1);
  assert.equal(historialCreado[0].estadoAnteriorId, ESTADOS.cerrada);
  assert.equal(historialCreado[0].estadoNuevoId, ESTADOS.en_proceso);
  assert.ok(historialCreado[0].comentario.includes('Reapertura autorizada'));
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
