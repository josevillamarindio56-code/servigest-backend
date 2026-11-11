// Pruebas unitarias de Seguridad (I1 - José Villamar) y Validaciones de Catálogos (I4)
// No requieren conexión a base de datos. Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hashPassword,
  verificarPassword,
  generarToken,
  decodificarToken,
  hashTokenRecuperacion,
  generarTokenRecuperacionPlano,
} = require('../../src/utils/seguridad');
const { verificarToken, requerirRol } = require('../../src/middlewares/auth');

test('Seguridad (I1): hashPassword y verificarPassword validan contraseñas correctamente', async () => {
  const hash = await hashPassword('ClaveSegura2026!');
  assert.notEqual(hash, 'ClaveSegura2026!');
  assert.equal(await verificarPassword('ClaveSegura2026!', hash), true);
  assert.equal(await verificarPassword('Incorrecta', hash), false);
});

test('Seguridad (I1): generarToken y decodificarToken firman y validan JWT con rol y perfil', () => {
  const payload = {
    id: 1,
    nombre: 'José Villamar',
    correo: 'admin@servigest.test',
    rol: 'administrador',
    clienteId: null,
    tecnicoId: null,
  };
  const { token, expiraEn } = generarToken(payload, '2h');
  assert.ok(token);
  assert.ok(expiraEn);

  const decodificado = decodificarToken(token);
  assert.equal(decodificado.id, 1);
  assert.equal(decodificado.rol, 'administrador');
  assert.equal(decodificado.correo, 'admin@servigest.test');
});

test('Seguridad (I1): verificarToken inyecta req.usuario desde un Bearer JWT válido', () => {
  const { token } = generarToken({ id: 2, rol: 'cliente', clienteId: 1 });
  const req = { headers: { authorization: `Bearer ${token}` }, query: {} };
  let errorPasado = null;

  verificarToken(req, {}, (err) => {
    errorPasado = err;
  });

  assert.equal(errorPasado, undefined);
  assert.equal(req.usuario.id, 2);
  assert.equal(req.usuario.rol, 'cliente');
  assert.equal(req.usuario.clienteId, 1);
});

test('Seguridad (I1): verificarToken rechaza con 401 si no hay token ni cabeceras', () => {
  const req = { headers: {}, query: {} };
  let errorPasado = null;

  verificarToken(req, {}, (err) => {
    errorPasado = err;
  });

  assert.ok(errorPasado);
  assert.equal(errorPasado.status, 401);
});

test('Seguridad (I1): requerirRol permite roles autorizados y rechaza con 403 roles no autorizados', () => {
  const mwAdmin = requerirRol('administrador', 'coordinador');

  let err1 = null;
  mwAdmin({ usuario: { id: 1, rol: 'administrador' } }, {}, (e) => {
    err1 = e;
  });
  assert.equal(err1, undefined);

  let err2 = null;
  mwAdmin({ usuario: { id: 2, rol: 'cliente' } }, {}, (e) => {
    err2 = e;
  });
  assert.ok(err2);
  assert.equal(err2.status, 403);
});

test('Seguridad (I1): token de recuperación genera hash SHA-256 determinístico', () => {
  const plano = generarTokenRecuperacionPlano();
  assert.equal(plano.length, 48);
  const h1 = hashTokenRecuperacion(plano);
  const h2 = hashTokenRecuperacion(plano);
  assert.equal(h1, h2);
  assert.notEqual(h1, plano);
});
