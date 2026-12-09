// Pruebas unitarias de Archivos Adjuntos (I2 - Joseph Chicaiza)
// Se simulan Prisma, solicitudService y node:fs: no toca PostgreSQL ni uploads/adjuntos/.
// Ejecutar: node --test "tests/unit/adjunto.service.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', 'src');
const abs = (p) => require.resolve(path.join(root, p));

let prismaCreateImpl = async (args) => ({ id: 101, ...args.data, subidoPor: { id: 2, nombre: 'Cliente', correo: 'c@test.com' } });
let prismaFindManyImpl = async () => [];
let prismaFindUniqueImpl = async () => null;
let obtenerPorIdImpl = async (id) => ({ id: Number(id), creadaPorId: 2, plazo: { bloqueadaPorVencimiento: false } });

require.cache[abs('config/db.js')] = {
  exports: {
    adjunto: {
      create: (args) => prismaCreateImpl(args),
      findMany: (args) => prismaFindManyImpl(args),
      findUnique: (args) => prismaFindUniqueImpl(args),
    },
  },
};

require.cache[abs('services/solicitud.service.js')] = {
  exports: {
    obtenerPorId: (id, usuario) => obtenerPorIdImpl(id, usuario),
  },
};

const adjuntoService = require('../../src/services/adjunto.service');
const adjuntoController = require('../../src/controllers/adjunto.controller');
const { crearError } = require('../../src/middlewares/errorHandler');

const usuarioCliente = { id: 2, rol: 'cliente', clienteId: 1 };
const usuarioTecnico = { id: 4, rol: 'tecnico', tecnicoId: 1 };

test.beforeEach(() => {
  prismaCreateImpl = async (args) => ({ id: 101, ...args.data, subidoPor: { id: 2, nombre: 'Cliente', correo: 'c@test.com' } });
  prismaFindManyImpl = async () => [];
  prismaFindUniqueImpl = async () => null;
  obtenerPorIdImpl = async (id) => ({ id: Number(id), creadaPorId: 2, plazo: { bloqueadaPorVencimiento: false } });
});

test.afterEach((t) => {
  t.mock.restoreAll();
});

test('Caso 1: rechaza archivo vacío (0 bytes) con 400', async (t) => {
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});
  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'vacio.txt', tipoMime: 'text/plain', buffer: Buffer.alloc(0) }, usuarioCliente),
    (err) => err.status === 400 && err.codigo === 'VALIDACION_FALLIDA'
  );
  assert.equal(writeMock.mock.callCount(), 0);
});

test('Caso 2: rechaza archivo mayor a 5 MB con 422', async (t) => {
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});
  const grande = Buffer.alloc(5 * 1024 * 1024 + 1, 'a');
  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'grande.pdf', tipoMime: 'application/pdf', buffer: grande }, usuarioCliente),
    (err) => err.status === 422 && err.codigo === 'TAMANO_ARCHIVO_EXCEDIDO'
  );
  assert.equal(writeMock.mock.callCount(), 0);
});

test('Caso 3: rechaza MIME type no permitido con 422', async (t) => {
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});
  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'doc.pdf', tipoMime: 'application/x-msdownload', buffer: Buffer.from('abc') }, usuarioCliente),
    (err) => err.status === 422 && err.codigo === 'TIPO_ARCHIVO_NO_PERMITIDO'
  );
  assert.equal(writeMock.mock.callCount(), 0);
});

test('Caso 4: rechaza extensión no permitida con 422', async (t) => {
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});
  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'malware.exe', tipoMime: 'application/pdf', buffer: Buffer.from('abc') }, usuarioCliente),
    (err) => err.status === 422 && err.codigo === 'TIPO_ARCHIVO_NO_PERMITIDO'
  );
  assert.equal(writeMock.mock.callCount(), 0);
});

test('Caso 5: calcula tamaño exclusivamente con buffer.length ignorando tamanoBytes del cliente y NaN', async (t) => {
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});
  const bufferGrande = Buffer.alloc(5 * 1024 * 1024 + 10, 'x');

  // Intento de evasión con tamanoBytes pequeño
  await assert.rejects(
    adjuntoService.subirAdjunto(1, {
      nombreArchivo: 'evasion.pdf',
      tipoMime: 'application/pdf',
      buffer: bufferGrande,
      tamanoBytes: 100,
    }, usuarioCliente),
    (err) => err.status === 422 && err.codigo === 'TAMANO_ARCHIVO_EXCEDIDO'
  );

  // Intento con tamanoBytes NaN sobre buffer válido -> debe usar buffer.length (3)
  t.mock.method(fs, 'existsSync', () => true);
  let tamanoGuardado = null;
  prismaCreateImpl = async (args) => {
    tamanoGuardado = args.data.tamanoBytes;
    return { id: 102, ...args.data };
  };
  await adjuntoService.subirAdjunto(1, {
    nombreArchivo: 'valido.txt',
    tipoMime: 'text/plain',
    buffer: Buffer.from('abc'),
    tamanoBytes: Number.NaN,
  }, usuarioCliente);

  assert.equal(tamanoGuardado, 3);
  assert.equal(writeMock.mock.callCount(), 1);
});

test('Caso 6: rechaza solicitud inexistente con 404', async (t) => {
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});
  obtenerPorIdImpl = async () => {
    throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
  };
  await assert.rejects(
    adjuntoService.subirAdjunto(99999, { nombreArchivo: 'ok.txt', tipoMime: 'text/plain', buffer: Buffer.from('ok') }, usuarioCliente),
    (err) => err.status === 404 && err.codigo === 'NO_ENCONTRADO'
  );
  assert.equal(writeMock.mock.callCount(), 0);
});

test('Caso 7: rechaza cliente que intenta acceder a solicitud ajena (subida, listado y descarga)', async () => {
  obtenerPorIdImpl = async () => {
    throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
  };
  await assert.rejects(
    adjuntoService.subirAdjunto(50, { nombreArchivo: 'ok.txt', tipoMime: 'text/plain', buffer: Buffer.from('ok') }, usuarioCliente),
    (err) => err.status === 404
  );
  await assert.rejects(adjuntoService.listarPorSolicitud(50, usuarioCliente), (err) => err.status === 404);

  prismaFindUniqueImpl = async () => ({ id: 10, solicitudId: 50, ruta: 'archivo.txt', nombreArchivo: 'archivo.txt' });
  await assert.rejects(adjuntoService.obtenerAdjuntoParaDescarga(10, usuarioCliente), (err) => err.status === 404);
});

test('Caso 8: rechaza técnico sin asignación activa con 404', async () => {
  obtenerPorIdImpl = async () => {
    throw crearError(404, 'Solicitud no encontrada', 'NO_ENCONTRADO');
  };
  await assert.rejects(
    adjuntoService.subirAdjunto(50, { nombreArchivo: 'evidencia.png', tipoMime: 'image/png', buffer: Buffer.from('img') }, usuarioTecnico),
    (err) => err.status === 404
  );
  prismaFindUniqueImpl = async () => ({ id: 11, solicitudId: 50, ruta: 'evidencia.png', nombreArchivo: 'evidencia.png' });
  await assert.rejects(adjuntoService.obtenerAdjuntoParaDescarga(11, usuarioTecnico), (err) => err.status === 404);
});

test('Caso 9: rechaza técnico bloqueado por SLA vencido con 403', async (t) => {
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});
  obtenerPorIdImpl = async (id) => ({ id: Number(id), creadaPorId: 2, plazo: { bloqueadaPorVencimiento: true } });

  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'evidencia.png', tipoMime: 'image/png', buffer: Buffer.from('img') }, usuarioTecnico),
    (err) => err.status === 403 && err.codigo === 'SOLICITUD_BLOQUEADA_SLA'
  );
  assert.equal(writeMock.mock.callCount(), 0);
});

test('Caso 10: propaga error de escritura en disco y no llama a Prisma', async (t) => {
  t.mock.method(fs, 'existsSync', () => true);
  t.mock.method(fs, 'writeFileSync', () => {
    throw new Error('ENOSPC: no space left on device');
  });
  let prismaLlamado = false;
  prismaCreateImpl = async () => {
    prismaLlamado = true;
    return {};
  };

  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'ok.txt', tipoMime: 'text/plain', buffer: Buffer.from('ok') }, usuarioCliente),
    /ENOSPC/
  );
  assert.equal(prismaLlamado, false);
});

test('Caso 11: elimina únicamente el archivo creado si falla Prisma y propaga el error original aunque falle unlink', async (t) => {
  t.mock.method(fs, 'existsSync', () => true);
  let rutaEscrita = null;
  t.mock.method(fs, 'writeFileSync', (ruta) => {
    rutaEscrita = ruta;
  });
  const rutasEliminadas = [];
  t.mock.method(fs, 'unlinkSync', (ruta) => {
    rutasEliminadas.push(ruta);
  });
  prismaCreateImpl = async () => {
    throw new Error('PRISMA_DB_FAIL');
  };

  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'ok.txt', tipoMime: 'text/plain', buffer: Buffer.from('ok') }, usuarioCliente),
    /PRISMA_DB_FAIL/
  );
  assert.equal(rutasEliminadas.length, 1);
  assert.equal(rutasEliminadas[0], rutaEscrita);

  // Si también falla unlinkSync, no debe ocultar PRISMA_DB_FAIL
  t.mock.restoreAll();
  t.mock.method(fs, 'existsSync', () => true);
  t.mock.method(fs, 'writeFileSync', () => {});
  t.mock.method(fs, 'unlinkSync', () => {
    throw new Error('UNLINK_FAIL');
  });
  await assert.rejects(
    adjuntoService.subirAdjunto(1, { nombreArchivo: 'ok.txt', tipoMime: 'text/plain', buffer: Buffer.from('ok') }, usuarioCliente),
    /PRISMA_DB_FAIL/
  );
});

test('Caso 12: archivo físico inexistente devuelve 404 ADJUNTO_ARCHIVO_NO_DISPONIBLE en descarga normal y 200 en ?meta=true', async (t) => {
  prismaFindUniqueImpl = async () => ({
    id: 77,
    solicitudId: 1,
    nombreArchivo: 'faltante.pdf',
    ruta: 'faltante.pdf',
    tipoMime: 'application/pdf',
    tamanoBytes: 123,
  });
  t.mock.method(fs, 'existsSync', () => false);

  // Servicio mantiene separación de responsabilidades
  const { adjunto, rutaFisica } = await adjuntoService.obtenerAdjuntoParaDescarga(77, usuarioCliente);
  assert.equal(adjunto.id, 77);
  assert.ok(rutaFisica.endsWith('faltante.pdf'));

  // Descarga normal -> 404 ADJUNTO_ARCHIVO_NO_DISPONIBLE
  let errorCapturado = null;
  await adjuntoController.descargar(
    { params: { id: '77' }, query: {}, usuario: usuarioCliente },
    {},
    (err) => { errorCapturado = err; }
  );
  assert.ok(errorCapturado);
  assert.equal(errorCapturado.status, 404);
  assert.equal(errorCapturado.codigo, 'ADJUNTO_ARCHIVO_NO_DISPONIBLE');

  // ?meta=true -> 200 con metadatos
  let respuestaJson = null;
  await adjuntoController.descargar(
    { params: { id: '77' }, query: { meta: 'true' }, usuario: usuarioCliente },
    { json: (body) => { respuestaJson = body; return body; } },
    (err) => { errorCapturado = err; }
  );
  assert.equal(respuestaJson.data.id, 77);
  assert.equal(respuestaJson.error, null);
});

test('Multipart: archivo dentro del límite de 5 MB se procesa correctamente (201)', async (t) => {
  const { EventEmitter } = require('node:events');
  t.mock.method(fs, 'existsSync', () => true);
  t.mock.method(fs, 'writeFileSync', () => {});

  const boundary = '----ServiGestBoundary';
  const contenido = Buffer.from('Contenido válido de prueba');
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="archivo"; filename="nota.txt"\r\nContent-Type: text/plain\r\n\r\n`),
    contenido,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const req = new EventEmitter();
  req.headers = { 'content-type': `multipart/form-data; boundary=${boundary}` };
  req.params = { id: '1' };
  req.usuario = usuarioCliente;

  let statusCode = null;
  let bodyJson = null;
  const res = {
    headersSent: false,
    writableEnded: false,
    status(code) { statusCode = code; return this; },
    json(body) { bodyJson = body; return this; },
  };

  const promesa = adjuntoController.subir(req, res, (err) => { throw err; });
  req.emit('data', payload.subarray(0, 20));
  req.emit('data', payload.subarray(20));
  req.emit('end');
  await promesa;

  assert.equal(statusCode, 201);
  assert.equal(bodyJson.data.nombreArchivo, 'nota.txt');
  assert.equal(bodyJson.data.tamanoBytes, contenido.length);
});

test('Multipart: archivo que supera 5 MB dentro del margen multipart devuelve 422 TAMANO_ARCHIVO_EXCEDIDO', async (t) => {
  const { EventEmitter } = require('node:events');
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});

  const boundary = '----ServiGestBoundary';
  const contenido = Buffer.alloc(5 * 1024 * 1024 + 100, 'b');
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="archivo"; filename="grande.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    contenido,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const req = new EventEmitter();
  req.headers = { 'content-type': `multipart/form-data; boundary=${boundary}` };
  req.params = { id: '1' };
  req.usuario = usuarioCliente;

  let errorCapturado = null;
  const promesa = adjuntoController.subir(req, { headersSent: false, writableEnded: false }, (err) => {
    errorCapturado = err;
  });
  req.emit('data', payload);
  req.emit('end');
  await promesa;

  assert.ok(errorCapturado);
  assert.equal(errorCapturado.status, 422);
  assert.equal(errorCapturado.codigo, 'TAMANO_ARCHIVO_EXCEDIDO');
  assert.equal(writeMock.mock.callCount(), 0);
});

test('Multipart: stream que excede el límite durante la lectura se detiene, no acumula memoria y responde 413 ADJUNTO_EXCEDE_TAMANO_MAXIMO', async (t) => {
  const { EventEmitter } = require('node:events');
  const writeMock = t.mock.method(fs, 'writeFileSync', () => {});

  const req = new EventEmitter();
  req.headers = { 'content-type': 'multipart/form-data; boundary=----BoundaryTest' };
  req.params = { id: '1' };
  req.usuario = usuarioCliente;
  let drenado = false;
  req.resume = () => { drenado = true; };

  const errores = [];
  const headersSet = {};
  const res = {
    headersSent: false,
    writableEnded: false,
    setHeader(k, v) { headersSet[k] = v; },
  };
  const promesa = adjuntoController.subir(req, res, (err) => {
    errores.push(err);
  });

  // Emitir 2 MB + 2 MB + 2 MB (supera 5 MB + 64 KB en el tercer chunk)
  const chunk2MB = Buffer.alloc(2 * 1024 * 1024, 'z');
  req.emit('data', chunk2MB);
  assert.equal(req.listenerCount('data'), 1);
  req.emit('data', chunk2MB);
  req.emit('data', chunk2MB);

  // Tras superar el límite, los listeners fueron removidos y el stream drenado sin acumular
  assert.equal(drenado, true);
  assert.equal(req.listenerCount('data'), 0);
  assert.equal(req.listenerCount('end'), 0);

  // Chunks posteriores o end no deben acumularse ni generar respuestas duplicadas
  req.emit('data', Buffer.alloc(10 * 1024 * 1024, 'q'));
  req.emit('end');
  await promesa;

  assert.equal(headersSet.Connection, 'close');

  assert.equal(errores.length, 1);
  assert.equal(errores[0].status, 413);
  assert.equal(errores[0].codigo, 'ADJUNTO_EXCEDE_TAMANO_MAXIMO');
  assert.equal(writeMock.mock.callCount(), 0);
});
