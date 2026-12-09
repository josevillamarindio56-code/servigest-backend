const test = require('node:test');
const assert = require('node:assert/strict');
const db = { sede: { findUnique() {}, findMany() {}, update() {} }, tecnico: { findUnique() {} } };
const modulo = require.resolve('../../src/config/db');
require.cache[modulo] = { loaded: true, exports: db };
const clientes = require('../../src/services/cliente.service');
const tecnicos = require('../../src/services/tecnico.service');

test('Sin contexto se rechazan ambas operaciones', async () => {
  await assert.rejects(clientes.actualizarSede(1, {}), { status: 401 });
  await assert.rejects(tecnicos.obtenerPorId(1), { status: 401 });
});

test('Un cliente no puede editar ni desactivar una sede ajena', async t => {
  t.mock.method(db.sede, 'findUnique', async () => ({ clienteId: 2 }));
  const editar = t.mock.method(db.sede, 'update', async () => {});
  for (const datos of [{ ciudad: 'Quito' }, { activa: false }]) {
    await assert.rejects(clientes.actualizarSede(3, datos, { id: 4, rol: 'cliente', clienteId: 1 }), { status: 404 });
  }
  assert.equal(editar.mock.callCount(), 0);
});
