const fs = require('node:fs');
const path = require('node:path');

const backend = path.resolve(__dirname, '..', '..');
let espacio;

function directorioAdjuntos() {
  return espacio?.directorio || path.join(backend, 'uploads', 'adjuntos');
}

function iniciarAdjuntosDePruebas() {
  if (espacio) throw new Error('Ya existe un directorio de adjuntos de pruebas');
  const raiz = fs.realpathSync(backend);
  const directorio = fs.mkdtempSync(path.join(raiz, '.adjuntos-f11a-'));
  espacio = { directorio, archivos: new Set() };
}

function rutaAdjunto(nombre) {
  const dir = directorioAdjuntos();
  if (typeof nombre !== 'string' || nombre !== path.basename(nombre) ||
      !/^[a-zA-Z0-9._-]+$/.test(nombre)) throw new Error('Nombre de adjunto inválido');
  const ruta = path.resolve(dir, nombre);
  if (path.dirname(ruta) !== dir) throw new Error('Ruta fuera del directorio de adjuntos');
  if (espacio && fs.realpathSync(dir) !== dir) throw new Error('Directorio de adjuntos cambiado');
  return ruta;
}

function escribirAdjunto(nombre, buffer) {
  const ruta = rutaAdjunto(nombre);
  fs.writeFileSync(ruta, buffer, { flag: 'wx' });
  espacio?.archivos.add(nombre);
  return ruta;
}

function limpiarAdjuntosDePruebas() {
  if (!espacio) return;
  for (const nombre of espacio.archivos) fs.rmSync(rutaAdjunto(nombre), { force: true });
  fs.rmdirSync(espacio.directorio);
  espacio = undefined;
}

module.exports = { directorioAdjuntos, rutaAdjunto, escribirAdjunto,
  iniciarAdjuntosDePruebas, limpiarAdjuntosDePruebas };
