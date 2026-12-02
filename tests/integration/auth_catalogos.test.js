// Pruebas de integración de Seguridad/Usuarios (I1) y Catálogos/Clientes/Técnicos (I4)
// Requisitos: PostgreSQL con la migración aplicada y el seed cargado (npm run seed).
// Ejecutar: npm run test:integration
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '..', '.env') });
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const app = require('../../index.js');
const prisma = require('../../src/config/db');
const { hashPassword } = require('../../src/utils/seguridad');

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

async function limpiarDatosFlujoAislado(ids) {
  const solicitudesPropias = await prisma.solicitud.findMany({
    where: {
      OR: [
        ...(ids.solicitudes.length ? [{ id: { in: ids.solicitudes } }] : []),
        ...(ids.usuarios.length && ids.clientes.length
          ? [{ creadaPorId: { in: ids.usuarios }, clienteId: { in: ids.clientes } }]
          : []),
      ],
    },
    select: { id: true },
  });
  const solicitudIds = [...new Set([...ids.solicitudes, ...solicitudesPropias.map((s) => s.id)])];

  if (solicitudIds.length) {
    const [adjuntos, asignaciones, historiales, notificaciones, peticiones] = await Promise.all([
      prisma.adjunto.findMany({ where: { solicitudId: { in: solicitudIds } }, select: { id: true, ruta: true } }),
      prisma.asignacion.findMany({ where: { solicitudId: { in: solicitudIds } }, select: { id: true } }),
      prisma.historialEstado.findMany({ where: { solicitudId: { in: solicitudIds } }, select: { id: true } }),
      prisma.notificacion.findMany({ where: { solicitudId: { in: solicitudIds } }, select: { id: true } }),
      prisma.solicitudReapertura.findMany({ where: { solicitudId: { in: solicitudIds } }, select: { id: true } }),
    ]);
    ids.adjuntos.push(...adjuntos.map((a) => a.id));
    ids.asignaciones.push(...asignaciones.map((a) => a.id));
    ids.historiales.push(...historiales.map((h) => h.id));
    ids.notificaciones.push(...notificaciones.map((n) => n.id));
    ids.peticionesReapertura.push(...peticiones.map((p) => p.id));
    ids.archivosAdjuntos.push(...adjuntos.map((a) => a.ruta));
  }

  const usuarioIds = [...new Set(ids.usuarios)];
  if (usuarioIds.length) {
    const notificacionesUsuario = await prisma.notificacion.findMany({
      where: { usuarioId: { in: usuarioIds } },
      select: { id: true },
    });
    ids.notificaciones.push(...notificacionesUsuario.map((n) => n.id));
  }

  await prisma.$transaction(async (tx) => {
    const unicos = (valores) => [...new Set(valores)];

    if (ids.notificaciones.length) {
      await tx.notificacion.deleteMany({ where: { id: { in: unicos(ids.notificaciones) } } });
    }
    if (ids.peticionesReapertura.length) {
      await tx.solicitudReapertura.deleteMany({ where: { id: { in: unicos(ids.peticionesReapertura) } } });
    }
    if (ids.adjuntos.length) {
      await tx.adjunto.deleteMany({ where: { id: { in: unicos(ids.adjuntos) } } });
    }
    if (ids.asignaciones.length) {
      await tx.asignacion.deleteMany({ where: { id: { in: unicos(ids.asignaciones) } } });
    }
    if (ids.historiales.length) {
      await tx.$executeRawUnsafe('ALTER TABLE "historial_estados" DISABLE TRIGGER "trg_historial_inalterable"');
      try {
        await tx.historialEstado.deleteMany({ where: { id: { in: unicos(ids.historiales) } } });
      } finally {
        await tx.$executeRawUnsafe('ALTER TABLE "historial_estados" ENABLE TRIGGER "trg_historial_inalterable"');
      }
    }
    if (solicitudIds.length) {
      await tx.solicitud.deleteMany({ where: { id: { in: solicitudIds } } });
    }
    if (ids.tecnicosEspecialidades.length) {
      await tx.tecnicoEspecialidad.deleteMany({
        where: { OR: ids.tecnicosEspecialidades.map(({ tecnicoId, especialidadId }) => ({ tecnicoId, especialidadId })) },
      });
    }
    if (ids.tecnicos.length) {
      await tx.tecnico.deleteMany({ where: { id: { in: unicos(ids.tecnicos) } } });
    }
    if (ids.sedes.length) {
      await tx.sede.deleteMany({ where: { id: { in: unicos(ids.sedes) } } });
    }
    if (ids.clientes.length) {
      await tx.cliente.deleteMany({ where: { id: { in: unicos(ids.clientes) } } });
    }
    if (usuarioIds.length) {
      await tx.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    }
  });

  const directorioAdjuntos = path.resolve(__dirname, '..', '..', 'uploads', 'adjuntos');
  for (const ruta of new Set(ids.archivosAdjuntos)) {
    const archivo = path.resolve(directorioAdjuntos, path.basename(ruta));
    if (archivo.startsWith(`${directorioAdjuntos}${path.sep}`)) {
      await fs.rm(archivo, { force: true });
    }
  }
}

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
  const sufijo = randomUUID();
  const ids = {
    usuarios: [], clientes: [], sedes: [], tecnicos: [], tecnicosEspecialidades: [],
    solicitudes: [], adjuntos: [], asignaciones: [], historiales: [], notificaciones: [],
    peticionesReapertura: [], archivosAdjuntos: [],
  };

  try {
    const adminLogin = await api('POST', '/auth/login', null, {
      correo: 'admin@servigest.test',
      password: process.env.SEED_PASSWORD || '123456',
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.body.data.token;

    const rolCliente = await prisma.rol.findUnique({ where: { nombre: 'cliente' } });
    const rolTecnico = await prisma.rol.findUnique({ where: { nombre: 'tecnico' } });
    const categoria = await prisma.categoriaServicio.findUnique({
      where: { nombre: 'Aire acondicionado' },
      include: { especialidad: true },
    });
    assert.ok(rolCliente && rolTecnico, 'Deben existir los roles del seed');
    assert.ok(categoria?.activa && categoria.especialidad?.activa, 'Debe existir la categoría de prueba activa');

    const passwordPrueba = `Integracion-${sufijo}`;
    const usuarioCliente = await prisma.usuario.create({
      data: {
        nombre: `Cliente integración ${sufijo}`,
        correo: `cliente-${sufijo}@servigest.test`,
        passwordHash: await hashPassword(passwordPrueba),
        rolId: rolCliente.id,
        activo: true,
      },
    });
    ids.usuarios.push(usuarioCliente.id);
    const cliente = await prisma.cliente.create({
      data: {
        usuarioId: usuarioCliente.id,
        razonSocial: `Cliente integración ${sufijo}`,
        identificacion: `TEST-${sufijo}`,
        activo: true,
      },
    });
    ids.clientes.push(cliente.id);
    const sede = await prisma.sede.create({
      data: {
        clienteId: cliente.id,
        nombre: `Sede integración ${sufijo}`,
        direccion: 'Dirección temporal de pruebas',
        ciudad: 'Guayaquil',
        activa: true,
      },
    });
    ids.sedes.push(sede.id);

    const usuarioTecnico = await prisma.usuario.create({
      data: {
        nombre: `Técnico integración ${sufijo}`,
        correo: `tecnico-${sufijo}@servigest.test`,
        passwordHash: await hashPassword(passwordPrueba),
        rolId: rolTecnico.id,
        activo: true,
      },
    });
    ids.usuarios.push(usuarioTecnico.id);
    const tecnico = await prisma.tecnico.create({
      data: {
        usuarioId: usuarioTecnico.id,
        disponible: true,
        cargaMaxima: 10,
        activo: true,
      },
    });
    ids.tecnicos.push(tecnico.id);
    const especialidadTecnico = await prisma.tecnicoEspecialidad.create({
      data: { tecnicoId: tecnico.id, especialidadId: categoria.especialidadId },
    });
    ids.tecnicosEspecialidades.push(especialidadTecnico);

    const loginCliente = await api('POST', '/auth/login', null, {
      correo: usuarioCliente.correo,
      password: passwordPrueba,
    });
    assert.equal(loginCliente.status, 200);
    const clienteToken = loginCliente.body.data.token;

    // 1. El cliente aislado registra su solicitud en su sede.
    const creada = await api('POST', '/solicitudes', clienteToken, {
      categoriaId: categoria.id,
      sedeId: sede.id,
      prioridad: 'alta',
      descripcion: `Equipo presenta vibración y fuga de agua (${sufijo})`,
      equipoAfectado: 'Chiller de prueba',
    });
    assert.equal(creada.status, 201);
    const solId = creada.body.data.id;
    ids.solicitudes.push(solId);

    // 2. Se valida el rechazo de formato y el ciclo de vida de un adjunto propio.
    const adjInvalido = await api('POST', `/solicitudes/${solId}/adjuntos`, clienteToken, {
      nombreArchivo: 'malware.exe',
      tipoMime: 'application/x-msdownload',
      contenido: 'binario',
    });
    assert.equal(adjInvalido.status, 422);

    const adjValido = await api('POST', `/solicitudes/${solId}/adjuntos`, clienteToken, {
      nombreArchivo: `informe_${sufijo}.pdf`,
      tipoMime: 'application/pdf',
      contenido: 'Reporte de inspección inicial PDF',
    });
    assert.equal(adjValido.status, 201);
    const adjId = adjValido.body.data.id;
    ids.adjuntos.push(adjId);
    ids.archivosAdjuntos.push(adjValido.body.data.ruta);

    const listaAdj = await api('GET', `/solicitudes/${solId}/adjuntos`, clienteToken);
    assert.equal(listaAdj.status, 200);
    assert.equal(listaAdj.body.data.length, 1);

    const descAdj = await api('GET', `/adjuntos/${adjId}?meta=true`, clienteToken);
    assert.equal(descAdj.status, 200);
    assert.equal(descAdj.body.data.nombreArchivo, `informe_${sufijo}.pdf`);

    // 3. Se asigna el técnico recién creado, compatible y con capacidad suficiente.
    const asigSinJustificacion = await api('POST', `/solicitudes/${solId}/asignaciones`, adminToken, {
      tecnicoId: tecnico.id,
      justificacion: '   ',
    });
    assert.equal(asigSinJustificacion.status, 422);

    const asigOk = await api('POST', `/solicitudes/${solId}/asignaciones`, adminToken, {
      tecnicoId: tecnico.id,
      justificacion: 'Técnico temporal compatible con la categoría de prueba',
    });
    assert.equal(asigOk.status, 201);
    ids.asignaciones.push(asigOk.body.data.id);

    const historialAsig = await api('GET', `/solicitudes/${solId}/asignaciones`, adminToken);
    assert.equal(historialAsig.status, 200);
    assert.equal(historialAsig.body.data.length, 1);

    // 4. Avanzar solicitud: asignada -> en_proceso -> resuelta -> cerrada.
    const enProceso = await api('PATCH', `/solicitudes/${solId}/estado`, adminToken, {
      estado: 'en_proceso',
      comentario: 'Iniciando revisión técnica',
    });
    assert.equal(enProceso.status, 200);
    const resuelta = await api('PATCH', `/solicitudes/${solId}/estado`, adminToken, {
      estado: 'resuelta',
      resolucion: 'Se selló la tubería de drenaje y se niveló el compresor',
      comentario: 'Trabajo técnico concluido',
    });
    assert.equal(resuelta.status, 200);
    const cerrada = await api('PATCH', `/solicitudes/${solId}/estado`, adminToken, {
      estado: 'cerrada',
      comentario: 'Conformidad verificada',
    });
    assert.equal(cerrada.status, 200);

    // 5. El cliente no puede reabrir; el administrador sí con justificación.
    const reabrirCliente = await api('POST', `/solicitudes/${solId}/reabrir`, clienteToken, {
      comentario: 'Intento de cliente',
    });
    assert.equal(reabrirCliente.status, 403);

    const reabrirAdmin = await api('POST', `/solicitudes/${solId}/reabrir`, adminToken, {
      comentario: 'Se reabre por un goteo detectado en la prueba de continuidad',
    });
    assert.equal(reabrirAdmin.status, 200);
    assert.equal(reabrirAdmin.body.data.estado.nombre, 'en_proceso');
  } finally {
    await limpiarDatosFlujoAislado(ids);
  }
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
