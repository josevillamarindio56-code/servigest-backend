const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const archivos = require('../../src/utils/archivosAdjuntos');

test('Adjuntos usa escritura exclusiva y solo limpia archivos escritos por la corrida', t => {
  const realpath = t.mock.method(fs, 'realpathSync', ruta => ruta);
  const temporal = t.mock.method(fs, 'mkdtempSync', prefijo => prefijo + 'prueba');
  const escribir = t.mock.method(fs, 'writeFileSync', () => {});
  const borrar = t.mock.method(fs, 'rmSync', () => {});
  const retirar = t.mock.method(fs, 'rmdirSync', () => {});
  archivos.iniciarAdjuntosDePruebas();
  const directorio = archivos.directorioAdjuntos();
  try {
    assert.match(directorio, /\.adjuntos-f11a-prueba$/);
    assert.equal(temporal.mock.callCount(), 1);
    assert.throws(() => archivos.escribirAdjunto('../ajeno.txt', Buffer.alloc(0)), /Nombre/);
    const ruta = archivos.escribirAdjunto('propio.txt', Buffer.from('prueba'));
    assert.equal(ruta, path.join(directorio, 'propio.txt'));
    assert.deepEqual(escribir.mock.calls[0].arguments[2], { flag: 'wx' });
    escribir.mock.mockImplementation(() => { throw Object.assign(new Error('Existe'), { code: 'EEXIST' }); });
    assert.throws(() => archivos.escribirAdjunto('preexistente.txt', Buffer.alloc(0)), { code: 'EEXIST' });
    assert.ok(realpath.mock.callCount() > 1);
  } finally {
    archivos.limpiarAdjuntosDePruebas();
  }
  assert.deepEqual(borrar.mock.calls.map(c => c.arguments[0]), [path.join(directorio, 'propio.txt')]);
  assert.equal(retirar.mock.calls[0].arguments[0], directorio);
});
