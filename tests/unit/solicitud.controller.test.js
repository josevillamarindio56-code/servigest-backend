const test = require('node:test');
const assert = require('node:assert/strict');
const controller = require('../../src/controllers/solicitud.controller');
const service = require('../../src/services/solicitud.service');
const { crearVerificarToken } = require('../../src/middlewares/auth');
const { generarToken } = require('../../src/utils/seguridad');

function peticion() {
  return {
    headers: { 'x-usuario-id': '99', 'x-rol': 'administrador', 'x-cliente-id': '99', 'x-tecnico-id': '99' },
    body: { usuarioId: 99, creadaPorId: 99, rol: 'administrador', clienteId: 99 },
    user: { id: 99, rol: 'administrador' },
  };
}

test('Todas las operaciones rechazan la identidad simulada o incompleta antes del servicio', async t => {
  const llamadas = [];
  for (const [nombre, metodo] of Object.entries(service)) {
    if (typeof metodo === 'function') t.mock.method(service, nombre, () => llamadas.push(nombre));
  }
  for (const [nombre, ejecutar] of Object.entries(controller)) {
    for (const usuario of [undefined, {}, { id: 2 }, { rol: 'administrador' }, { id: 2, rol: 'cliente' }]) {
      let error;
      await ejecutar({ ...peticion(), usuario }, {}, err => { error = err; });
      assert.equal(error?.status, 401, nombre);
    }
  }
  assert.deepEqual(llamadas, []);
});

test('El JWT determina la identidad para los cuatro roles aunque el cuerpo y las cabeceras discrepen', async t => {
  const crear = t.mock.method(service, 'crear', async () => ({ id: 7 }));
  for (const rol of ['administrador', 'coordinador', 'cliente', 'tecnico']) {
    const req = peticion();
    const { token } = generarToken({ id: 2, rol, clienteId: 3, tecnicoId: 4 });
    req.headers.authorization = 'Bearer ' + token;
    const verificar = crearVerificarToken({
      resolverUsuario: async (id) => ({
        id,
        nombre: 'Usuario Prueba',
        correo: 'prueba@servigest.test',
        activo: true,
        rol: { nombre: rol },
        cliente: rol === 'cliente' ? { id: 3, activo: true } : null,
        tecnico: rol === 'tecnico' ? { id: 4, activo: true } : null,
      }),
    });
    await verificar(req, {}, assert.ifError);
    const res = { status: () => res, json: () => {} };
    await controller.crear(req, res, assert.ifError);
    const identidad = crear.mock.calls.at(-1).arguments[1];
    assert.equal(identidad, req.usuario);
    assert.equal(identidad.id, 2);
    assert.equal(identidad.rol, rol);
  }
});
