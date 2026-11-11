// Prueba de humo de los endpoints de solicitudes. Uso: node scripts/smoke-test.js
const app = require('../index.js');
app.listen(3100, () => console.log('Servidor de prueba en http://localhost:3100'));

const base = 'http://localhost:3100/api';
const H = (u, rol, extra = {}) => ({ 'Content-Type': 'application/json', 'x-usuario-id': String(u), 'x-rol': rol, ...extra });

async function call(nombre, method, path, headers, body, esperado) {
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  const ok = r.status === esperado ? 'OK  ' : 'FALLA';
  console.log(`${ok} [${r.status}/${esperado}] ${nombre}${j.error ? ' -> ' + j.error.message : ''}`);
  return j.data;
}

(async () => {
  await new Promise((r) => setTimeout(r, 800));
  const cli = (extra) => H(2, 'cliente', { 'x-cliente-id': '1', ...extra });
  const adm = H(1, 'administrador');

  const s = await call('Crear solicitud (cliente 1)', 'POST', '/solicitudes', cli(),
    { categoriaId: 1, sedeId: 1, prioridad: 'alta', descripcion: 'Aire no enfría', equipoAfectado: 'AC-01' }, 201);
  console.log('     codigo:', s?.codigo, '| fechaLimite:', s?.fechaLimite);
  const id = s?.id;

  await call('Crear sin descripción', 'POST', '/solicitudes', cli(), { categoriaId: 1, sedeId: 1, prioridad: 'alta' }, 422);
  await call('Listar (cliente 1)', 'GET', '/solicitudes?page=1&limit=10&prioridad=alta', cli(), null, 200);
  await call('Detalle', 'GET', `/solicitudes/${id}`, cli(), null, 200);
  await call('Detalle por cliente ajeno', 'GET', `/solicitudes/${id}`, H(3, 'cliente', { 'x-cliente-id': '2' }), null, 404);
  await call('Historial', 'GET', `/solicitudes/${id}/historial`, cli(), null, 200);
  await call('Cliente intenta cambiar estado', 'PATCH', `/solicitudes/${id}/estado`, cli(), { estadoNuevo: 'aprobada' }, 403);
  await call('Saltar registrada -> en_proceso', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'en_proceso' }, 409);
  await call('registrada -> aprobada', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'aprobada' }, 200);
  await call('aprobada -> asignada', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'asignada' }, 200);
  await call('Técnico no asignado intenta modificar', 'PATCH', `/solicitudes/${id}/estado`, H(4, 'tecnico', { 'x-tecnico-id': '1' }), { estadoNuevo: 'en_proceso' }, 403);
  await call('asignada -> en_proceso', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'en_proceso' }, 200);
  await call('en_proceso -> resuelta', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'resuelta' }, 200);
  await call('Cerrar sin resolución', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'cerrada' }, 422);
  await call('Cerrar con resolución', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'cerrada', resolucion: 'Se recargó el gas' }, 200);
  await call('Reabrir cerrada', 'PATCH', `/solicitudes/${id}/estado`, adm, { estadoNuevo: 'en_proceso' }, 409);
  const h = await call('Historial final', 'GET', `/solicitudes/${id}/historial`, adm, null, 200);
  console.log('     entradas de historial:', h?.length);
  process.exit(0);
})().catch((e) => { console.error('ERROR:', e); process.exit(1); });
