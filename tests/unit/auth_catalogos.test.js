// Pruebas unitarias de Seguridad (I1 - José Villamar) y Vigencia JWT en BD
// No requieren conexión a base de datos real (usan resolverUsuario simulado). Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hashPassword,
  verificarPassword,
  generarToken,
  decodificarToken,
  hashTokenRecuperacion,
  generarTokenRecuperacionPlano,
  validarConfiguracionJwt,
} = require('../../src/utils/seguridad');
const { crearVerificarToken, requerirRol } = require('../../src/middlewares/auth');

function usuariosMock(mapa) {
  return async (id) => mapa[id] || null;
}

const verificarTokenMock = crearVerificarToken({
  permitirQuery: false,
  resolverUsuario: usuariosMock({
    1: { id: 1, nombre: 'Admin Demo', correo: 'admin@servigest.test', activo: true, rol: { nombre: 'administrador' }, cliente: null, tecnico: null },
    2: { id: 2, nombre: 'Cliente Demo', correo: 'cliente@servigest.test', activo: true, rol: { nombre: 'cliente' }, cliente: { id: 1, activo: true }, tecnico: null },
    4: { id: 4, nombre: 'Tecnico Demo', correo: 'tecnico@servigest.test', activo: true, rol: { nombre: 'tecnico' }, cliente: null, tecnico: { id: 1, activo: true } },
  }),
});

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

test('Seguridad (I1): verificarToken inyecta req.usuario desde un Bearer JWT válido y vigente', async () => {
  const { token } = generarToken({ id: 2, rol: 'cliente', clienteId: 1 });
  const req = { headers: { authorization: `Bearer ${token}` }, query: {} };
  let errorPasado = null;

  await verificarTokenMock(req, {}, (err) => {
    errorPasado = err;
  });

  assert.equal(errorPasado, undefined);
  assert.equal(req.usuario.id, 2);
  assert.equal(req.usuario.rol, 'cliente');
  assert.equal(req.usuario.clienteId, 1);
});

test('Seguridad (I1): verificarToken rechaza con 401 si no hay token ni cabeceras', async () => {
  const req = { headers: {}, query: {} };
  let errorPasado = null;

  await verificarTokenMock(req, {}, (err) => {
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

test('Seguridad (I1): verificarToken rechaza con 401 un token inválido o manipulado', async () => {
  const req = { headers: { authorization: 'Bearer token.invalido.firma' }, query: {} };
  let errorPasado = null;

  await verificarTokenMock(req, {}, (err) => {
    errorPasado = err;
  });

  assert.ok(errorPasado);
  assert.equal(errorPasado.status, 401);
  assert.equal(req.usuario, undefined);
});

test('Seguridad (I1): verificarToken rechaza con 401 cabeceras simuladas x-usuario-id y x-rol sin JWT', async () => {
  const req = {
    headers: {
      'x-usuario-id': '1',
      'x-rol': 'administrador',
      'x-cliente-id': '1',
      'x-tecnico-id': '1',
    },
    query: {},
  };
  let errorPasado = null;

  await verificarTokenMock(req, {}, (err) => {
    errorPasado = err;
  });

  assert.ok(errorPasado);
  assert.equal(errorPasado.status, 401);
  assert.equal(errorPasado.codigo, 'NO_AUTENTICADO');
  assert.equal(req.usuario, undefined);
});

test('Seguridad (I1): las cabeceras simuladas no pueden sustituir la identidad ni el rol del JWT real', async () => {
  const { token } = generarToken({ id: 2, rol: 'cliente', clienteId: 1 });
  const req = {
    headers: {
      authorization: `Bearer ${token}`,
      'x-usuario-id': '1',
      'x-rol': 'administrador',
      'x-cliente-id': '999',
    },
    query: {},
  };
  let errorPasado = null;

  await verificarTokenMock(req, {}, (err) => {
    errorPasado = err;
  });

  assert.equal(errorPasado, undefined);
  assert.equal(req.usuario.id, 2);
  assert.equal(req.usuario.rol, 'cliente');
  assert.equal(req.usuario.clienteId, 1);
});

test('Seguridad (I1): ?token= en query es rechazado en rutas REST y permitido solo en SSE', async () => {
  const { token } = generarToken({ id: 2, rol: 'cliente', clienteId: 1 });
  const reqRest = { headers: {}, query: { token } };
  let errRest = null;
  await verificarTokenMock(reqRest, {}, (e) => { errRest = e; });
  assert.equal(errRest?.status, 401);

  const verificarSSEMock = crearVerificarToken({
    permitirQuery: true,
    resolverUsuario: usuariosMock({
      2: { id: 2, nombre: 'Cliente Demo', correo: 'cliente@servigest.test', activo: true, rol: { nombre: 'cliente' }, cliente: { id: 1, activo: true }, tecnico: null },
    }),
  });
  const reqSse = { headers: {}, query: { token } };
  let errSse = null;
  await verificarSSEMock(reqSse, {}, (e) => { errSse = e; });
  assert.equal(errSse, undefined);
  assert.equal(reqSse.usuario.id, 2);
});

test('Seguridad (I1): verificarToken rechaza con 401 si el usuario fue desactivado en BD', async () => {
  const mw = crearVerificarToken({
    resolverUsuario: usuariosMock({
      2: { id: 2, nombre: 'Inactivo', correo: 'x@test.com', activo: false, rol: { nombre: 'cliente' }, cliente: { id: 1, activo: true }, tecnico: null },
    }),
  });
  const { token } = generarToken({ id: 2, rol: 'cliente', clienteId: 1 });
  const req = { headers: { authorization: `Bearer ${token}` }, query: {} };
  let err = null;
  await mw(req, {}, (e) => { err = e; });
  assert.equal(err?.status, 401);
  assert.equal(req.usuario, undefined);
});

test('Seguridad (I1): verificarToken rechaza con 401 si cambió el rol en BD respecto al JWT', async () => {
  const mw = crearVerificarToken({
    resolverUsuario: usuariosMock({
      2: { id: 2, nombre: 'Rol Cambiado', correo: 'x@test.com', activo: true, rol: { nombre: 'coordinador' }, cliente: null, tecnico: null },
    }),
  });
  const { token } = generarToken({ id: 2, rol: 'administrador' });
  const req = { headers: { authorization: `Bearer ${token}` }, query: {} };
  let err = null;
  await mw(req, {}, (e) => { err = e; });
  assert.equal(err?.status, 401);
  assert.equal(err?.codigo, 'PERMISOS_ACTUALIZADOS');
  assert.equal(req.usuario, undefined);
});

test('Seguridad (I1): verificarToken rechaza con 401 si el perfil de cliente o técnico está inactivo en BD', async () => {
  const mw = crearVerificarToken({
    resolverUsuario: usuariosMock({
      2: { id: 2, nombre: 'Cli', correo: 'c@test.com', activo: true, rol: { nombre: 'cliente' }, cliente: { id: 1, activo: false }, tecnico: null },
      4: { id: 4, nombre: 'Tec', correo: 't@test.com', activo: true, rol: { nombre: 'tecnico' }, cliente: null, tecnico: { id: 1, activo: false } },
    }),
  });

  const tCli = generarToken({ id: 2, rol: 'cliente', clienteId: 1 }).token;
  let errCli = null;
  await mw({ headers: { authorization: `Bearer ${tCli}` }, query: {} }, {}, (e) => { errCli = e; });
  assert.equal(errCli?.status, 401);

  const tTec = generarToken({ id: 4, rol: 'tecnico', tecnicoId: 1 }).token;
  let errTec = null;
  await mw({ headers: { authorization: `Bearer ${tTec}` }, query: {} }, {}, (e) => { errTec = e; });
  assert.equal(errTec?.status, 401);
});

async function conEntornoTemporal(vars, fn) {
  const previoEnv = process.env.NODE_ENV;
  const previoSecret = process.env.JWT_SECRET;
  try {
    if (vars.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = vars.NODE_ENV;
    if (vars.JWT_SECRET === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = vars.JWT_SECRET;
    return await fn();
  } finally {
    if (previoEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previoEnv;
    if (previoSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previoSecret;
  }
}

test('Seguridad (I1): producción rechaza JWT_SECRET ausente o vacío', async () => {
  await conEntornoTemporal({ NODE_ENV: 'production', JWT_SECRET: undefined }, () => {
    assert.throws(() => validarConfiguracionJwt(), /obligatorio en producción/);
  });
  await conEntornoTemporal({ NODE_ENV: 'production', JWT_SECRET: '   ' }, () => {
    assert.throws(() => validarConfiguracionJwt(), /obligatorio en producción/);
  });
});

test('Seguridad (I1): producción rechaza JWT_SECRET menor de 32 caracteres', async () => {
  await conEntornoTemporal({ NODE_ENV: 'production', JWT_SECRET: 'secreto_muy_corto_de_12345' }, () => {
    assert.throws(() => validarConfiguracionJwt(), /al menos 32 caracteres/);
  });
});

test('Seguridad (I1): producción rechaza secretos de ejemplo conocidos', async () => {
  await conEntornoTemporal({ NODE_ENV: 'production', JWT_SECRET: 'servigest_secreto_desarrollo_2026' }, () => {
    assert.throws(() => validarConfiguracionJwt(), /ejemplo conocido/);
  });
  await conEntornoTemporal({ NODE_ENV: 'production', JWT_SECRET: 'cambia_por_un_secreto_largo_y_aleatorio' }, () => {
    assert.throws(() => validarConfiguracionJwt(), /ejemplo conocido/);
  });
});

test('Seguridad (I1): producción acepta un JWT_SECRET válido de al menos 32 caracteres', async () => {
  const secretoValido = 'clave_produccion_aleatoria_segura_2026_9f8e7d6c';
  await conEntornoTemporal({ NODE_ENV: 'production', JWT_SECRET: secretoValido }, async () => {
    assert.equal(validarConfiguracionJwt(), secretoValido);
    const { token } = generarToken({ id: 1, rol: 'administrador' });
    const req = { headers: { authorization: `Bearer ${token}` }, query: {} };
    let errorPasado = null;
    await verificarTokenMock(req, {}, (err) => { errorPasado = err; });
    assert.equal(errorPasado, undefined);
    assert.equal(req.usuario.rol, 'administrador');
  });
});

test('Seguridad (I1): un token firmado con otro secreto es rechazado con 401 por verificarToken', async () => {
  let tokenOtroSecreto = null;
  await conEntornoTemporal({ NODE_ENV: 'development', JWT_SECRET: 'secreto_alpha_para_firma_1234567890' }, () => {
    tokenOtroSecreto = generarToken({ id: 1, rol: 'administrador' }).token;
  });

  await conEntornoTemporal({ NODE_ENV: 'development', JWT_SECRET: 'secreto_beta_distinto_para_verificar_123' }, async () => {
    const req = { headers: { authorization: `Bearer ${tokenOtroSecreto}` }, query: {} };
    let errorPasado = null;
    await verificarTokenMock(req, {}, (err) => { errorPasado = err; });
    assert.ok(errorPasado);
    assert.equal(errorPasado.status, 401);
    assert.equal(req.usuario, undefined);
  });
});
