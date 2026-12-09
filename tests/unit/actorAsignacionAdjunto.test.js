const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const db = {};
require.cache[require.resolve('../../src/config/db')] = { loaded: true, exports: db };
const solicitudes = require('../../src/services/solicitud.service');
const asignaciones = require('../../src/services/asignacion.service');
const adjuntos = require('../../src/services/adjunto.service');
const datos = { tecnicoId: 7, justificacion: 'Especialidad compatible', asignadoPorId: 99, usuarioId: 99 };
const archivo = { nombreArchivo: 'x.txt', tipoMime: 'text/plain', buffer: Buffer.from('x'), subidoPorId: 99 };

test('Sin actor válido no se consulta la base ni se escribe el adjunto', async t => {
  const escribir = t.mock.method(fs, 'writeFileSync', () => {});
  for (const usuario of [undefined, { id: 1 }, ...[undefined, 0, -1, 1.5, '2', NaN].map(id => ({ id, rol: 'administrador' }))]) {
    await assert.rejects(asignaciones.asignarTecnico(1, datos, usuario), { status: 401 });
    await assert.rejects(adjuntos.subirAdjunto(1, archivo, usuario), { status: 401 });
  }
  assert.equal(escribir.mock.callCount(), 0);
});

test('Asignación y reasignación registran al actor en la asignación y el historial', async () => {
  const solicitud = { id: 1, creadaPorId: 2, estado: { nombre: 'en_proceso' },
    categoria: { especialidadId: 6 }, asignaciones: [] };
  db.solicitud = { findUnique: async () => solicitud };
  db.tecnico = { findUnique: async () => ({ id: 7, activo: true, disponible: true,
    usuario: { activo: true, id: 8 }, especialidades: [{ especialidadId: 6 }], cargaMaxima: 5 }) };
  const historial = [];
  let bajas = 0;
  db.$transaction = async fn => fn({
    asignacion: { create: async ({ data }) => data, updateMany: async () => { bajas++; } },
    historialEstado: { create: async ({ data }) => historial.push(data.usuarioId) },
  });
  for (const rol of ['cliente', 'tecnico']) {
    await assert.rejects(asignaciones.asignarTecnico(1, datos, { id: 8, rol, clienteId: 3 }), { status: 403 });
  }
  for (const usuario of [{ id: 4, rol: 'administrador' }, { id: 5, rol: 'coordinador' }]) {
    const resultado = await asignaciones.asignarTecnico(1, datos, usuario);
    assert.equal(resultado.asignadoPorId, usuario.id);
    solicitud.asignaciones = [resultado];
  }
  assert.deepEqual(historial, [4, 5]);
  assert.equal(bajas, 1);
  assert.equal(solicitud.creadaPorId, 2);
});

test('La subida conserva al actor autorizado aunque difiera del creador y propietario', async t => {
  t.mock.method(fs, 'existsSync', () => true);
  t.mock.method(fs, 'writeFileSync', () => {});
  t.mock.method(solicitudes, 'obtenerPorId', async () => ({ id: 1, creadaPorId: 2, cliente: { usuarioId: 3 } }));
  db.adjunto = { create: async ({ data }) => data };
  for (const rol of ['tecnico', 'administrador', 'coordinador', 'cliente']) {
    const usuario = { id: rol === 'cliente' ? 3 : 8, rol, clienteId: 6 };
    const resultado = await adjuntos.subirAdjunto(1, archivo, usuario);
    assert.equal(resultado.subidoPorId, usuario.id);
  }
});
