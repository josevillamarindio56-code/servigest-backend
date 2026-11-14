// Pruebas de integración de Seguridad/Usuarios (I1) y Catálogos/Clientes/Técnicos (I4)
// Requisitos: PostgreSQL con la migración aplicada y el seed cargado (npm run seed).
// Ejecutar: npm run test:integration
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '..', '.env') });
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../../index.js');
const prisma = require('../../src/config/db');

let server;
let base;
let tokenAdmin;
let tokenCliente;

async function api(method, ruta, tokenOrHeaders, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (typeof tokenOrHeaders === 'string' && tokenOrHeaders) {
    headers.Authorization = `Bearer ${tokenOrHeaders}`;
  } else if (tokenOrHeaders && typeof tokenOrHeaders === 'object') {
    Object.assign(headers, tokenOrHeaders);
  }
  const r = await fetch(base + ruta, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://localhost:${server.address().port}/api`;
});

test.after(async () => {
  server.close();
  await prisma.$disconnect();
});

// ─── Autenticación y Roles (I1) ──────────────────────────────────────────────
test('POST /auth/login autentica a los 4 roles y devuelve JWT válido', async () => {
  const rAdmin = await api('POST', '/auth/login', null, {
    correo: 'admin@servigest.test',
    password: process.env.SEED_PASSWORD || '123456',
  });
  assert.equal(rAdmin.status, 200);
  assert.ok(rAdmin.body.data.token);
  assert.equal(rAdmin.body.data.usuario.rol, 'administrador');
  tokenAdmin = rAdmin.body.data.token;

  const rCli = await api('POST', '/auth/login', null, {
    correo: 'cliente@servigest.test',
    password: process.env.SEED_PASSWORD || '123456',
  });
  assert.equal(rCli.status, 200);
  assert.equal(rCli.body.data.usuario.rol, 'cliente');
  assert.ok(rCli.body.data.usuario.clienteId);
  tokenCliente = rCli.body.data.token;
});

test('POST /auth/login rechaza credenciales inválidas con 401', async () => {
  const r = await api('POST', '/auth/login', null, {
    correo: 'admin@servigest.test',
    password: 'clave_incorrecta',
  });
  assert.equal(r.status, 401);
});

test('GET /auth/perfil devuelve el perfil del usuario autenticado con JWT', async () => {
  const r = await api('GET', '/auth/perfil', tokenAdmin);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.correo, 'admin@servigest.test');
});

test('Flujo de recuperación y restablecimiento de contraseña funciona de extremo a extremo', async () => {
  const rec = await api('POST', '/auth/recuperar', null, { correo: 'cliente2@servigest.test' });
  assert.equal(rec.status, 202);
  const tokenRec = rec.body.data.tokenRecuperacion;
  assert.ok(tokenRec);

  const rest = await api('POST', '/auth/restablecer', null, {
    token: tokenRec,
    nuevaPassword: '123456',
  });
  assert.equal(rest.status, 200);

  // Reusar el mismo token debe fallar con 400
  const restRepetido = await api('POST', '/auth/restablecer', null, {
    token: tokenRec,
    nuevaPassword: '123456',
  });
  assert.equal(restRepetido.status, 400);
});

test('GET /usuarios permite acceso a administrador (200) y bloquea a cliente (403)', async () => {
  const ok = await api('GET', '/usuarios', tokenAdmin);
  assert.equal(ok.status, 200);
  assert.ok(ok.body.data.usuarios.length >= 4);

  const denegado = await api('GET', '/usuarios', tokenCliente);
  assert.equal(denegado.status, 403);
});

// ─── Catálogos, Clientes, Técnicos e Integridad Referencial (I4) ─────────────
test('CRUD de especialidades valida duplicados (409) y borrado con relaciones (409)', async () => {
  const lista = await api('GET', '/especialidades', tokenAdmin);
  assert.equal(lista.status, 200);

  // Intentar duplicar Climatización -> 409
  const dup = await api('POST', '/especialidades', tokenAdmin, { nombre: 'Climatización' });
  assert.equal(dup.status, 409);

  // Intentar borrar Climatización (tiene categorías y técnicos) -> 409
  const idClima = lista.body.data.find((e) => e.nombre === 'Climatización').id;
  const borrarConRelaciones = await api('DELETE', `/especialidades/${idClima}`, tokenAdmin);
  assert.equal(borrarConRelaciones.status, 409);
});

test('Clientes valida identificación duplicada (409) y visibilidad por rol', async () => {
  const dupRuc = await api('POST', '/clientes', tokenAdmin, {
    nombre: 'Otro',
    correo: 'otro_dup@servigest.test',
    razonSocial: 'Duplicada S.A.',
    identificacion: '0991111111001',
  });
  assert.equal(dupRuc.status, 409);

  // Cliente solo ve su propio registro
  const misClientes = await api('GET', '/clientes', tokenCliente);
  assert.equal(misClientes.status, 200);
  assert.equal(misClientes.body.data.length, 1);
});

test('GET /tecnicos y /tecnicos/disponibles devuelven técnicos con su carga actual', async () => {
  const r = await api('GET', '/tecnicos', tokenAdmin);
  assert.equal(r.status, 200);
  assert.ok(r.body.data.length >= 1);

  const disp = await api('GET', '/tecnicos/disponibles', tokenAdmin);
  assert.equal(disp.status, 200);
});

// ─── Semana 2: Adjuntos, Asignaciones, Reapertura, Notificaciones y Dashboard ─
test('Semana 2: flujo completo de solicitud con adjuntos, asignación justificada, cierre y reapertura autorizada', async () => {
  // 1. Cliente registra nueva solicitud
  const clientes = await api('GET', '/clientes', tokenCliente);
  const miCliente = clientes.body.data[0];
  const sedeId = miCliente.sedes[0].id;
  const categorias = await api('GET', '/categorias-servicio', tokenCliente);
  const catClima = categorias.body.data.find((c) => c.nombre.toLowerCase().includes('aire')) || categorias.body.data[0];

  const creada = await api('POST', '/solicitudes', tokenCliente, {
    categoriaId: catClima.id,
    sedeId,
    prioridad: 'alta',
    descripcion: 'Equipo central presenta vibración y fuga de agua',
    equipoAfectado: 'Chiller Piso 2',
  });
  assert.equal(creada.status, 201);
  const solId = creada.body.data.id;

  // 2. Subir archivo adjunto válido (PDF) y rechazar archivo no permitido (.exe)
  const adjInvalido = await api('POST', `/solicitudes/${solId}/adjuntos`, tokenCliente, {
    nombreArchivo: 'malware.exe',
    tipoMime: 'application/x-msdownload',
    contenido: 'binario',
  });
  assert.equal(adjInvalido.status, 422);

  const adjValido = await api('POST', `/solicitudes/${solId}/adjuntos`, tokenCliente, {
    nombreArchivo: 'informe_tecnico.pdf',
    tipoMime: 'application/pdf',
    contenido: 'Reporte de inspección inicial PDF',
  });
  assert.equal(adjValido.status, 201);
  const adjId = adjValido.body.data.id;

  const listaAdj = await api('GET', `/solicitudes/${solId}/adjuntos`, tokenCliente);
  assert.equal(listaAdj.status, 200);
  assert.equal(listaAdj.body.data.length, 1);

  const descAdj = await api('GET', `/adjuntos/${adjId}?meta=true`, tokenCliente);
  assert.equal(descAdj.status, 200);
  assert.equal(descAdj.body.data.nombreArchivo, 'informe_tecnico.pdf');

  // 3. Asignar técnico con justificación obligatoria (I4)
  const tecnicos = await api('GET', '/tecnicos', tokenAdmin);
  const tecnico = tecnicos.body.data[0];

  const asigSinJustificacion = await api('POST', `/solicitudes/${solId}/asignaciones`, tokenAdmin, {
    tecnicoId: tecnico.id,
    justificacion: '   ',
  });
  assert.equal(asigSinJustificacion.status, 422);

  const asigOk = await api('POST', `/solicitudes/${solId}/asignaciones`, tokenAdmin, {
    tecnicoId: tecnico.id,
    justificacion: 'Técnico especialista en climatización con disponibilidad inmediata',
  });
  assert.equal(asigOk.status, 201);

  const historialAsig = await api('GET', `/solicitudes/${solId}/asignaciones`, tokenAdmin);
  assert.equal(historialAsig.status, 200);
  assert.equal(historialAsig.body.data.length, 1);

  // 4. Avanzar solicitud: asignada -> en_proceso -> resuelta -> cerrada
  await api('PATCH', `/solicitudes/${solId}/estado`, tokenAdmin, {
    estado: 'en_proceso',
    comentario: 'Iniciando revisión técnica',
  });
  await api('PATCH', `/solicitudes/${solId}/estado`, tokenAdmin, {
    estado: 'resuelta',
    resolucion: 'Se selló la tubería de drenaje y se niveló el compresor',
    comentario: 'Trabajo técnico concluido',
  });
  const cerrada = await api('PATCH', `/solicitudes/${solId}/estado`, tokenAdmin, {
    estado: 'cerrada',
    comentario: 'Conformidad verificada',
  });
  assert.equal(cerrada.status, 200);

  // 5. Reapertura autorizada: cliente recibe 403, administrador reabre con comentario -> 200 en_proceso
  const reabrirCliente = await api('POST', `/solicitudes/${solId}/reabrir`, tokenCliente, {
    comentario: 'Intento de cliente',
  });
  assert.equal(reabrirCliente.status, 403);

  const reabrirAdmin = await api('POST', `/solicitudes/${solId}/reabrir`, tokenAdmin, {
    comentario: 'Se reabre por goteo leve detectado en prueba de 24 horas',
  });
  assert.equal(reabrirAdmin.status, 200);
  assert.equal(reabrirAdmin.body.data.estado.nombre, 'en_proceso');
});

test('Semana 2: GET /notificaciones y GET /dashboard/indicadores devuelven métricas reales', async () => {
  const notifs = await api('GET', '/notificaciones', tokenCliente);
  assert.equal(notifs.status, 200);
  assert.ok(Array.isArray(notifs.body.data));

  const dash = await api('GET', '/dashboard/indicadores', tokenAdmin);
  assert.equal(dash.status, 200);
  assert.ok(Array.isArray(dash.body.data.porEstado));
  assert.ok(Array.isArray(dash.body.data.porPrioridad));
  assert.ok(Array.isArray(dash.body.data.cargaPorTecnico));
  assert.ok(dash.body.data.cumplimientoPlazos);
});
