const test = require('node:test');
const assert = require('node:assert/strict');
const db = {};
require.cache[require.resolve('../../src/config/db')] = { loaded: true, exports: db };
const { listar } = require('../../src/controllers/asignacion.controller');

const tecnico = { id: 1, rol: 'tecnico', tecnicoId: 7 };
const cliente = { id: 2, rol: 'cliente', clienteId: 4 };
const filas = [
  { tecnicoId: 7, activa: true },
  { tecnicoId: 8, activa: false, tecnico: { nombre: 'Otro' } },
  { tecnicoId: 7, activa: false },
];

function simular(t, reasignada = false) {
  const solicitud = t.mock.fn(({ where }) => {
    if (where.clienteId && where.id !== 10) return null;
    const filtro = where.asignaciones?.some;
    const registros = where.id === 10 ? filas : filas.slice(1);
    if (filtro && !registros.some(a => a.tecnicoId === filtro.tecnicoId && a.activa)) return null;
    return { id: where.id };
  });
  const historial = t.mock.fn(({ where }) => {
    if (reasignada && where.solicitud?.asignaciones) return [];
    return filas.filter(a => !where.tecnicoId || a.tecnicoId === where.tecnicoId);
  });
  db.solicitud = { findFirst: solicitud };
  db.asignacion = { findMany: historial };
  return { solicitud, historial };
}

async function consultar(usuario, id = 10) {
  const req = { usuario, params: { id: String(id) }, query: { tecnicoId: 8, clienteId: 9 } };
  return listar(req, { json: respuesta => respuesta }, error => { throw error; });
}

for (const rol of ['administrador', 'coordinador']) {
  test(rol + ' conserva el historial completo', async t => {
    const { solicitud, historial } = simular(t);
    assert.deepEqual(await consultar({ id: 3, rol }), { data: filas, error: null });
    assert.deepEqual(solicitud.mock.calls[0].arguments[0].where, { id: 10 });
    assert.deepEqual(historial.mock.calls[0].arguments[0].where, { solicitudId: 10 });
  });
}

test('Cliente solo consulta solicitudes propias aunque manipule el propietario y omite correo interno del técnico', async t => {
  const { solicitud, historial } = simular(t);
  assert.deepEqual(await consultar(cliente), { data: filas, error: null });
  await assert.rejects(consultar(cliente, 11), { status: 404 });
  assert.deepEqual(solicitud.mock.calls[1].arguments[0].where, { id: 11, clienteId: 4 });
  assert.equal(historial.mock.callCount(), 1);
  assert.deepEqual(historial.mock.calls[0].arguments[0].where, { solicitudId: 10, solicitud: { clienteId: 4 } });
  const inc = historial.mock.calls[0].arguments[0].include;
  assert.equal(inc.tecnico.include.usuario.select.correo, undefined);
  assert.equal(inc.asignadoPor.select.id, undefined);
});

test('Técnico activo recibe solo su historial propio aunque envíe otro tecnicoId', async t => {
  const { solicitud, historial } = simular(t);
  assert.deepEqual(await consultar(tecnico), { data: [filas[0], filas[2]], error: null });
  const acceso = { asignaciones: { some: { activa: true, tecnicoId: 7 } } };
  assert.deepEqual(solicitud.mock.calls[0].arguments[0].where, { id: 10, ...acceso });
  assert.deepEqual(historial.mock.calls[0].arguments[0].where, {
    solicitudId: 10, tecnicoId: 7, solicitud: acceso,
  });
});

test('Técnico nunca asignado o con solo historial inactivo recibe 404 sin leer historial', async t => {
  const { historial } = simular(t);
  await assert.rejects(consultar({ ...tecnico, tecnicoId: 9 }), { status: 404 });
  await assert.rejects(consultar(tecnico, 11), { status: 404 });
  assert.equal(historial.mock.callCount(), 0);
});

test('Reasignación entre consultas impide devolver el historial', async t => {
  simular(t, true);
  await assert.rejects(consultar(tecnico), { status: 404 });
});

test('Identidad inválida o rol desconocido impiden ambas consultas', async t => {
  const { solicitud, historial } = simular(t);
  for (const actor of [undefined, { id: 1 }, { ...cliente, id: 0 }, { id: 1, rol: 'tecnico' },
    { ...tecnico, tecnicoId: -1 }, { ...tecnico, tecnicoId: '7' }]) {
    await assert.rejects(consultar(actor), { status: 401 });
  }
  await assert.rejects(consultar({ id: 1, rol: 'otro' }), { status: 403 });
  assert.equal(solicitud.mock.callCount(), 0);
  assert.equal(historial.mock.callCount(), 0);
});
