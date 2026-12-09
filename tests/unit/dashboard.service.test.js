const test = require('node:test');
const assert = require('node:assert/strict');
const db = {};
require.cache[require.resolve('../../src/config/db')] = { exports: db };
const { obtenerIndicadores } = require('../../src/services/dashboard.service');

function simularPrisma() {
  const consultas = [];
  const solicitudes = [
    { clienteId: 1, tecnicoId: 7, activa: true, creadaEn: '2026-01-01' },
    { clienteId: 2, tecnicoId: 8, activa: true, creadaEn: '2026-01-02' },
    { clienteId: 2, tecnicoId: 7, activa: false, creadaEn: '2026-01-03' },
  ];
  for (const modelo of ['solicitud', 'estado', 'prioridad', 'tecnico']) {
    db[modelo] = { async findMany(args) {
      consultas.push({ modelo, ...args });
      const filtro = args.where;
      if (modelo === 'solicitud') {
        const asignada = filtro.asignaciones?.some;
        return solicitudes.filter(s =>
          (!filtro.clienteId || s.clienteId === filtro.clienteId) &&
          (!asignada || (s.tecnicoId === asignada.tecnicoId && s.activa === asignada.activa)));
      }
      if (modelo === 'tecnico') {
        return [7, 8].filter(id => !filtro.id || id === filtro.id).map(id => ({
          id, usuario: { nombre: 'Perfil ' + id }, disponible: id === 7,
          cargaMaxima: 5, asignaciones: id === 7 ? [{}] : [{}, {}],
          especialidades: [{ especialidad: { nombre: 'Área ' + id } }],
        }));
      }
      return [];
    } };
  }
  return consultas;
}

test('Dashboard rechaza contextos inválidos antes de consultar Prisma', async () => {
  const consultas = simularPrisma();
  for (const usuario of [undefined, null, { id: 1 }, { rol: 'administrador' }]) {
    await assert.rejects(obtenerIndicadores({}, usuario), { status: 401 });
  }
  for (const valor of [undefined, null, 0, -1, 1.5, '7', NaN]) {
    for (const usuario of [
      { id: valor, rol: 'administrador' },
      { id: 1, rol: 'cliente', clienteId: valor },
      { id: 1, rol: 'tecnico', tecnicoId: valor },
    ]) {
      await assert.rejects(obtenerIndicadores({}, usuario), { status: 401 });
    }
  }
  await assert.rejects(obtenerIndicadores({}, { id: 1, rol: 'otro' }), { status: 403 });
  assert.deepEqual(consultas, []);
});

for (const rol of ['administrador', 'coordinador']) {
  test('Dashboard global para ' + rol, async () => {
    const consultas = simularPrisma();
    const data = await obtenerIndicadores({}, { id: 3, rol });
    assert.deepEqual(consultas.find(c => c.modelo === 'solicitud').where, {});
    assert.deepEqual(consultas.find(c => c.modelo === 'tecnico').where, { activo: true });
    assert.equal(data.totalSolicitudes, 3);
    assert.deepEqual(data.cargaPorTecnico.map(t => t.tecnicoId), [7, 8]);
  });
}

test('Dashboard de cliente ignora propietario externo y omite la consulta de carga', async () => {
  const consultas = simularPrisma();
  const data = await obtenerIndicadores({ clienteId: 2 }, { id: 3, rol: 'cliente', clienteId: 1 });
  assert.deepEqual(consultas.find(c => c.modelo === 'solicitud').where, { clienteId: 1 });
  assert.equal(consultas.some(c => c.modelo === 'tecnico'), false);
  assert.equal(data.totalSolicitudes, 1);
  assert.deepEqual(data.cargaPorTecnico, []);
});

test('Dashboard técnico limita solicitudes y carga al perfil autenticado', async () => {
  const consultas = simularPrisma();
  const data = await obtenerIndicadores({ tecnicoId: 8 }, { id: 3, rol: 'tecnico', tecnicoId: 7 });
  assert.deepEqual(consultas.find(c => c.modelo === 'solicitud').where, {
    asignaciones: { some: { activa: true, tecnicoId: 7 } },
  });
  const tecnico = consultas.find(c => c.modelo === 'tecnico');
  assert.deepEqual(tecnico.where, { activo: true, id: 7 });
  assert.deepEqual(tecnico.select.asignaciones.where, {
    activa: true, solicitud: { estado: { esFinal: false } },
  });
  assert.equal(data.totalSolicitudes, 1);
  assert.deepEqual(data.cargaPorTecnico, [{
    tecnicoId: 7, nombre: 'Perfil 7', disponible: true, activas: 1,
    cargaMaxima: 5, porcentajeOcupacion: 20, especialidades: ['Área 7'],
  }]);
});
