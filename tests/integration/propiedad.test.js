// HTTP y JWT reales. Persistencia simulada para no tocar datos compartidos.
const test = require('node:test');
const assert = require('node:assert/strict');
let rolActualMock = 'cliente';
const db = {
  sede: { findUnique() {}, findMany() {}, update() {} },
  tecnico: { findUnique() {} },
  usuario: {
    async findUnique({ where }) {
      return {
        id: where.id,
        nombre: 'Actor HTTP',
        correo: 'actor@servigest.test',
        activo: true,
        rol: { nombre: rolActualMock },
        cliente: rolActualMock === 'cliente' ? { id: 3, activo: true } : null,
        tecnico: rolActualMock === 'tecnico' ? { id: 5, activo: true } : null,
      };
    },
  },
};
db.cliente = { async findUnique() { return { id: 3, activo: true }; } };
const modulo = require.resolve('../../src/config/db');
require.cache[modulo] = { loaded: true, exports: db };
const app = require('../../index');
const { generarToken } = require('../../src/utils/seguridad');

test('Permisos de sedes y perfiles técnicos por HTTP', async t => {
  const sede = { id: 7, clienteId: 3, activa: true };
  t.mock.method(db.sede, 'findMany', async () => [sede]);
  t.mock.method(db.sede, 'findUnique', async ({ where }) =>
    where.id === sede.id ? sede : { id: 8, clienteId: 4 });
  const editar = t.mock.method(db.sede, 'update', async ({ data }) => ({ ...sede, ...data }));
  t.mock.method(db.tecnico, 'findUnique', async ({ where }) => ({ id: where.id }));
  const server = app.listen(0);
  t.after(() => server.close());
  const base = 'http://localhost:' + server.address().port + '/api';
  async function probar(rol, ruta, estado, datos) {
    const headers = { 'Content-Type': 'application/json' };
    if (rol) {
      rolActualMock = rol;
      const { token } = generarToken({ id: 9, rol, clienteId: 3, tecnicoId: 5 });
      headers.Authorization = 'Bearer ' + token;
    }
    const res = await fetch(base + ruta, {
      method: datos ? 'PATCH' : 'GET', headers, body: JSON.stringify(datos),
    });
    const respuesta = await res.json();
    assert.equal(res.status, estado, rol + ' ' + ruta);
    return respuesta.data;
  }
  assert.equal((await probar('cliente', '/clientes/3/sedes', 200))[0].id, sede.id);
  assert.equal((await probar('cliente', '/sedes/7', 200, { ciudad: 'Quito' })).ciudad, 'Quito');
  assert.equal((await probar('tecnico', '/tecnicos/5', 200)).id, 5);
  await probar('tecnico', '/tecnicos/6', 404);
  await probar('cliente', '/sedes/8', 404, { activa: false });
  await probar('cliente', '/sedes/8', 404, { ciudad: 'Quito' });
  for (const rol of ['administrador', 'coordinador']) {
    await probar(rol, '/tecnicos/6', 200);
    await probar(rol, '/sedes/7', rol === 'administrador' ? 200 : 403, { activa: false });
  }
  await probar(null, '/sedes/7', 401, {});
  await probar(null, '/tecnicos/5', 401);
  assert.equal(editar.mock.callCount(), 2);
});
