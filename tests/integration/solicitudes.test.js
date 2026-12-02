// Pruebas de integración de /api/solicitudes contra la base de datos real.
// Requisitos: PostgreSQL con la migración aplicada y el seed cargado (node prisma/seed.js).
// Ejecutar: npm run test:integration
// Nota: el historial es inalterable (trigger), por eso las solicitudes creadas no se borran.
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '..', '.env') });
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../../index.js');
const prisma = require('../../src/config/db');
const solicitudRepository = require('../../src/repositories/solicitud.repository');

let server;
let base;

const H = (usuarioId, rol, extra = {}) => ({
  'Content-Type': 'application/json', 'x-usuario-id': String(usuarioId), 'x-rol': rol, ...extra,
});
const cliente1 = H(2, 'cliente', { 'x-cliente-id': '1' });
const cliente2 = H(3, 'cliente', { 'x-cliente-id': '2' });
const admin = H(1, 'administrador');
const coordinador = H(5, 'coordinador');
const tecnico = H(4, 'tecnico', { 'x-tecnico-id': '1' });

async function api(method, ruta, headers, body) {
  const r = await fetch(base + ruta, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const nueva = (extra = {}) => ({ categoriaId: 1, sedeId: 1, prioridad: 'alta', descripcion: 'Prueba integración', ...extra });
const crear = async (extra) => (await api('POST', '/solicitudes', cliente1, nueva(extra))).body.data;
const estado = (id, estadoNuevo, extra = {}, h = admin) => api('PATCH', `/solicitudes/${id}/estado`, h, { estadoNuevo, ...extra });

test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://localhost:${server.address().port}/api`;
});
test.after(async () => { server.close(); await prisma.$disconnect(); });

// ─── Salud y documentación ────────────────────────────────────────────────
test('GET /salud responde ok', async () => {
  const r = await api('GET', '/salud', {});
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'ok');
});

test('GET /docs.json expone la especificación OpenAPI', async () => {
  const r = await fetch(base + '/docs.json');
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.ok(j.paths['/api/solicitudes']);
});

test('Ruta inexistente devuelve 404 con formato { data, error }', async () => {
  const r = await api('GET', '/no-existe', {});
  assert.equal(r.status, 404);
  assert.equal(r.body.data, null);
  assert.ok(r.body.error.message);
});

// ─── POST /solicitudes ────────────────────────────────────────────────────
test('POST crea solicitud con código, estado registrada y fechaLimite según prioridad', async () => {
  const antes = Date.now();
  const r = await api('POST', '/solicitudes', cliente1, nueva({ prioridad: 'critica' }));
  assert.equal(r.status, 201);
  assert.match(r.body.data.codigo, /^SOL-\d{4}-\d{4}$/);
  assert.equal(r.body.data.estado.nombre, 'registrada');
  const horas = (new Date(r.body.data.fechaLimite).getTime() - antes) / 3600000;
  assert.ok(Math.abs(horas - 4) < 0.1, `fechaLimite debía ser ~4h y fue ${horas}h`);
});

test('POST crea el primer registro de historial en la misma transacción', async () => {
  const s = await crear();
  const h = await api('GET', `/solicitudes/${s.id}/historial`, cliente1);
  assert.equal(h.status, 200);
  assert.equal(h.body.data.length, 1);
  assert.equal(h.body.data[0].estadoNuevo.nombre, 'registrada');
  assert.equal(h.body.data[0].estadoAnterior, null);
});

test('POST genera códigos únicos consecutivos', async () => {
  const a = await crear();
  const b = await crear();
  assert.notEqual(a.codigo, b.codigo);
  assert.equal(Number(b.codigo.split('-')[2]), Number(a.codigo.split('-')[2]) + 1);
});

test('POST concurrentes reintenta una colisión y crea solicitud e historial una sola vez', async () => {
  const resultados = await Promise.all([
    api('POST', '/solicitudes', cliente1, nueva()),
    api('POST', '/solicitudes', cliente1, nueva()),
  ]);

  assert.deepEqual(resultados.map((r) => r.status), [201, 201]);
  const [primera, segunda] = resultados.map((r) => r.body.data);
  assert.notEqual(primera.codigo, segunda.codigo);

  for (const solicitud of [primera, segunda]) {
    const historial = await api('GET', `/solicitudes/${solicitud.id}/historial`, cliente1);
    assert.equal(historial.status, 200);
    assert.equal(historial.body.data.length, 1);
    assert.equal(historial.body.data[0].estadoNuevo.nombre, 'registrada');
  }
});

test('POST rechaza datos inválidos (422)', async () => {
  for (const mal of [{ descripcion: '' }, { categoriaId: 9999 }, { sedeId: 9999 }, { prioridad: 'urgentisima' }]) {
    const r = await api('POST', '/solicitudes', cliente1, nueva(mal));
    assert.equal(r.status, 422, `datos ${JSON.stringify(mal)} debían dar 422`);
  }
});

test('POST rechaza una sede que no pertenece al cliente (422)', async () => {
  const r = await api('POST', '/solicitudes', cliente2, nueva());
  assert.equal(r.status, 422);
});

// ─── GET /solicitudes ─────────────────────────────────────────────────────
test('GET lista con paginación', async () => {
  await crear(); await crear(); await crear();
  const r = await api('GET', '/solicitudes?page=1&limit=2', admin);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.solicitudes.length, 2);
  assert.equal(r.body.data.limit, 2);
  assert.ok(r.body.data.total >= 3);
  assert.ok(r.body.data.totalPaginas >= 2);
});

test('GET filtra por prioridad y por estado', async () => {
  await crear({ prioridad: 'baja' });
  const porPrioridad = await api('GET', '/solicitudes?prioridad=baja&limit=100', admin);
  assert.ok(porPrioridad.body.data.solicitudes.length >= 1);
  assert.ok(porPrioridad.body.data.solicitudes.every((s) => s.prioridad.nombre === 'baja'));

  const porEstado = await api('GET', '/solicitudes?estado=cerrada&limit=100', admin);
  assert.ok(porEstado.body.data.solicitudes.every((s) => s.estado.nombre === 'cerrada'));
});

test('GET: el cliente solo ve sus propias solicitudes', async () => {
  const r = await api('GET', '/solicitudes?limit=100', cliente2);
  assert.equal(r.status, 200);
  assert.ok(r.body.data.solicitudes.every((s) => s.clienteId === 2));
});

test('GET: el técnico sin asignaciones no ve solicitudes ajenas', async () => {
  const s = await crear();
  const r = await api('GET', '/solicitudes?limit=100', tecnico);
  assert.equal(r.status, 200);
  assert.ok(!r.body.data.solicitudes.some((x) => x.id === s.id));
});

test('GET filtros vencidas / porVencer responden 200', async () => {
  assert.equal((await api('GET', '/solicitudes?vencidas=true', admin)).status, 200);
  assert.equal((await api('GET', '/solicitudes?porVencer=true', admin)).status, 200);
});

// ─── GET /solicitudes/:id ─────────────────────────────────────────────────
test('GET detalle devuelve plazo calculado', async () => {
  const s = await crear();
  const r = await api('GET', `/solicitudes/${s.id}`, cliente1);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.plazo.vencida, false);
  assert.ok(r.body.data.plazo.horasRestantes > 0);
});

test('GET detalle: cliente ajeno recibe 404 e inexistente 404', async () => {
  const s = await crear();
  assert.equal((await api('GET', `/solicitudes/${s.id}`, cliente2)).status, 404);
  assert.equal((await api('GET', `/solicitudes/${s.id}/historial`, cliente2)).status, 404);
  assert.equal((await api('GET', '/solicitudes/99999999', admin)).status, 404);
});

// ─── PATCH /solicitudes/:id/estado ────────────────────────────────────────
test('PATCH flujo completo registrada → cerrada con historial completo', async () => {
  const s = await crear();
  for (const e of ['aprobada', 'asignada', 'en_proceso', 'resuelta']) {
    assert.equal((await estado(s.id, e)).status, 200, `transición a ${e}`);
  }
  const cerrar = await estado(s.id, 'cerrada', { resolucion: 'Equipo reparado' });
  assert.equal(cerrar.status, 200);
  assert.equal(cerrar.body.data.estado.nombre, 'cerrada');
  assert.equal(cerrar.body.data.plazo.cumplimientoPlazo, true);

  const h = await api('GET', `/solicitudes/${s.id}/historial`, admin);
  assert.deepEqual(
    h.body.data.map((x) => x.estadoNuevo.nombre),
    ['registrada', 'aprobada', 'asignada', 'en_proceso', 'resuelta', 'cerrada']
  );
});

test('PATCH: conflicto si el estado cambia después de leerlo y no agrega historial obsoleto', async () => {
  const s = await crear();
  const buscarOriginal = solicitudRepository.buscarPorId;
  const lecturaObsoleta = await buscarOriginal(s.id);

  assert.equal((await estado(s.id, 'aprobada')).status, 200);

  solicitudRepository.buscarPorId = async (id) =>
    Number(id) === Number(s.id) ? lecturaObsoleta : buscarOriginal(id);

  let respuesta;
  try {
    respuesta = await estado(s.id, 'cancelada');
  } finally {
    solicitudRepository.buscarPorId = buscarOriginal;
  }

  assert.equal(respuesta.status, 409);
  const actual = await buscarOriginal(s.id);
  assert.equal(actual.estado.nombre, 'aprobada');

  const historial = await api('GET', `/solicitudes/${s.id}/historial`, admin);
  assert.deepEqual(
    historial.body.data.map((h) => h.estadoNuevo.nombre),
    ['registrada', 'aprobada']
  );
});

test('PATCH: no se puede cerrar sin resolución (422)', async () => {
  const s = await crear();
  for (const e of ['aprobada', 'asignada', 'en_proceso', 'resuelta']) await estado(s.id, e);
  assert.equal((await estado(s.id, 'cerrada')).status, 422);
});

test('PATCH: transición inválida da 409 y estado inexistente 422', async () => {
  const s = await crear();
  assert.equal((await estado(s.id, 'en_proceso')).status, 409);
  assert.equal((await estado(s.id, 'inventado')).status, 422);
  assert.equal((await api('PATCH', `/solicitudes/${s.id}/estado`, admin, {})).status, 422);
});

test('PATCH: una solicitud cerrada no puede reabrirse (409)', async () => {
  const s = await crear();
  for (const e of ['aprobada', 'asignada', 'en_proceso', 'resuelta']) await estado(s.id, e);
  await estado(s.id, 'cerrada', { resolucion: 'ok' });
  assert.equal((await estado(s.id, 'en_proceso')).status, 409);
});

test('PATCH: el cliente no puede cambiar estados (403) y el ajeno recibe 404', async () => {
  const s = await crear();
  assert.equal((await estado(s.id, 'aprobada', {}, cliente1)).status, 403);
  assert.equal((await estado(s.id, 'aprobada', {}, cliente2)).status, 404);
});

test('PATCH: un técnico no asignado no puede modificar (403)', async () => {
  const s = await crear();
  assert.equal((await estado(s.id, 'aprobada', {}, tecnico)).status, 403);
});

test('PATCH: solicitud inexistente devuelve 404', async () => {
  assert.equal((await estado(99999999, 'aprobada')).status, 404);
});

test('PATCH: false y "false" no activan reapertura; el controlador valida los valores', async () => {
  const s = await crear();
  for (const e of ['aprobada', 'asignada', 'en_proceso', 'resuelta']) await estado(s.id, e);
  await estado(s.id, 'cerrada', { resolucion: 'Reparación terminada' });
  const historialAntes = (await api('GET', `/solicitudes/${s.id}/historial`, admin)).body.data.length;

  const booleanoFalso = await api('PATCH', `/solicitudes/${s.id}/estado`, admin, {
    estadoNuevo: 'en_proceso', reabrir: false,
  });
  const cadenaFalsa = await api('PATCH', `/solicitudes/${s.id}/estado`, admin, {
    estadoNuevo: 'en_proceso', reabrir: 'false',
  });
  const valorInvalido = await api('PATCH', `/solicitudes/${s.id}/estado`, admin, {
    estadoNuevo: 'en_proceso', reabrir: 'sí',
  });
  assert.equal(booleanoFalso.status, 409);
  assert.equal(cadenaFalsa.status, 409);
  assert.equal(valorInvalido.status, 422);
  assert.equal((await api('GET', `/solicitudes/${s.id}/historial`, admin)).body.data.length, historialAntes);

  const cadenaVerdadera = await api('PATCH', `/solicitudes/${s.id}/estado`, admin, {
    estadoNuevo: 'en_proceso', reabrir: 'true', comentario: 'Reapertura autorizada',
  });
  assert.equal(cadenaVerdadera.status, 200);
  assert.equal(cadenaVerdadera.body.data.estado.nombre, 'en_proceso');
});

test('POST continuidad SLA exige bloqueo, justificación y valida extensiones; registra historial', async () => {
  const vigente = await crear();
  const historialVigente = (await api('GET', `/solicitudes/${vigente.id}/historial`, admin)).body.data.length;
  const denegadaVigente = await api('POST', `/solicitudes/${vigente.id}/autorizar-continuidad`, admin, {
    justificacion: 'Todavía vigente',
  });
  assert.equal(denegadaVigente.status, 409);
  assert.equal((await api('GET', `/solicitudes/${vigente.id}/historial`, admin)).body.data.length, historialVigente);

  const sinJustificacion = await crear();
  await prisma.solicitud.update({ where: { id: sinJustificacion.id }, data: { fechaLimite: new Date(Date.now() - 3600000) } });
  assert.equal((await api('POST', `/solicitudes/${sinJustificacion.id}/autorizar-continuidad`, coordinador, {})).status, 422);

  for (const horasExtension of [0, -1, '2.5', 'no-numérico', 'Infinity', Number.MAX_VALUE, null, '']) {
    const s = await crear();
    await prisma.solicitud.update({ where: { id: s.id }, data: { fechaLimite: new Date(Date.now() - 3600000) } });
    const historialAntes = (await api('GET', `/solicitudes/${s.id}/historial`, admin)).body.data.length;
    const resultado = await api('POST', `/solicitudes/${s.id}/autorizar-continuidad`, admin, {
      justificacion: 'Validación de extensión', horasExtension,
    });
    assert.equal(resultado.status, 422, `horasExtension=${String(horasExtension)} debe rechazarse`);
    assert.equal((await api('GET', `/solicitudes/${s.id}/historial`, admin)).body.data.length, historialAntes);
  }

  const sinExtension = await crear();
  const limiteOriginal = new Date(Date.now() - 3600000);
  await prisma.solicitud.update({ where: { id: sinExtension.id }, data: { fechaLimite: limiteOriginal } });
  const autorizaSinExtension = await api('POST', `/solicitudes/${sinExtension.id}/autorizar-continuidad`, admin, {
    justificacion: 'Continuidad autorizada sin ampliar plazo',
  });
  assert.equal(autorizaSinExtension.status, 200);
  assert.equal(new Date(autorizaSinExtension.body.data.fechaLimite).getTime(), limiteOriginal.getTime());
  const historialSinExtension = await api('GET', `/solicitudes/${sinExtension.id}/historial`, admin);
  assert.ok(historialSinExtension.body.data.some((h) => h.comentario.includes('AUTORIZACIÓN DE CONTINUIDAD SLA')));

  const conExtension = await crear();
  await prisma.solicitud.update({ where: { id: conExtension.id }, data: { fechaLimite: new Date(Date.now() - 3600000) } });
  const autorizaExtension = await api('POST', `/solicitudes/${conExtension.id}/autorizar-continuidad`, coordinador, {
    justificacion: 'Extensión aprobada', horasExtension: 2,
  });
  assert.equal(autorizaExtension.status, 200);
  const diferenciaMs = new Date(autorizaExtension.body.data.fechaLimite).getTime()
    - new Date(autorizaExtension.body.data.continuidadAutorizadaEn).getTime();
  assert.equal(diferenciaMs, 2 * 60 * 60 * 1000);
});

test('Peticiones de reapertura: duplicado concurrente y evaluación simultánea quedan protegidos', async () => {
  const s = await crear();
  for (const e of ['aprobada', 'asignada', 'en_proceso', 'resuelta']) await estado(s.id, e);
  await estado(s.id, 'cerrada', { resolucion: 'Solicitud cerrada para prueba' });

  const solicitudesSimultaneas = await Promise.all([
    api('POST', `/solicitudes/${s.id}/peticiones-reapertura`, cliente1, {
      motivo: 'Falla recurrente', descripcion: 'El equipo vuelve a presentar la misma falla',
    }),
    api('POST', `/solicitudes/${s.id}/peticiones-reapertura`, cliente1, {
      motivo: 'Falla recurrente', descripcion: 'El equipo vuelve a presentar la misma falla',
    }),
  ]);
  assert.deepEqual(solicitudesSimultaneas.map((r) => r.status).sort(), [201, 409]);

  const pendientes = await prisma.solicitudReapertura.findMany({
    where: { solicitudId: s.id, estado: 'pendiente' },
  });
  assert.equal(pendientes.length, 1);
  const peticionId = pendientes[0].id;
  const historialAntes = (await api('GET', `/solicitudes/${s.id}/historial`, admin)).body.data.length;

  const decisiones = await Promise.all([
    api('PATCH', `/reaperturas/peticiones/${peticionId}/evaluar`, admin, {
      decision: 'aprobar', justificacion: 'Reingresa a revisión técnica',
    }),
    api('PATCH', `/reaperturas/peticiones/${peticionId}/evaluar`, coordinador, {
      decision: 'rechazar', justificacion: 'La petición no procede',
    }),
  ]);
  assert.deepEqual(decisiones.map((r) => r.status).sort(), [200, 409]);

  const peticionFinal = await prisma.solicitudReapertura.findUnique({ where: { id: peticionId } });
  const solicitudFinal = await prisma.solicitud.findUnique({ where: { id: s.id }, include: { estado: true } });
  assert.equal(
    solicitudFinal.estado.nombre,
    peticionFinal.estado === 'aprobada' ? 'en_proceso' : 'cerrada'
  );
  const historialFinal = await api('GET', `/solicitudes/${s.id}/historial`, admin);
  const decisionesRegistradas = historialFinal.body.data.filter((h) =>
    h.comentario.includes('[REAPERTURA APROBADA]') || h.comentario.includes('[REAPERTURA RECHAZADA]')
  );
  assert.equal(decisionesRegistradas.length, 1);
  assert.equal(historialFinal.body.data.length, historialAntes + 1);
});

// ─── Historial inalterable ────────────────────────────────────────────────
test('El historial no se puede modificar ni borrar (trigger de la BD)', async () => {
  const s = await crear();
  await assert.rejects(prisma.historialEstado.updateMany({ where: { solicitudId: s.id }, data: { comentario: 'manipulado' } }));
  await assert.rejects(prisma.historialEstado.deleteMany({ where: { solicitudId: s.id } }));
});
