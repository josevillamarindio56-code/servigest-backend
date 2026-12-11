// Pruebas unitarias de los módulos Registro de Cliente, Chat de Ayuda y Reservas
const test = require('node:test');
const assert = require('node:assert/strict');
const prisma = require('../../src/config/db');
const authService = require('../../src/services/auth.service');
const ayudaService = require('../../src/services/ayuda.service');
const reservaService = require('../../src/services/reserva.service');

// ─── 1. Registro de Cliente ────────────────────────────────────────────────
test('Registro: rechaza datos obligatorios faltantes o inválidos (422)', async () => {
  await assert.rejects(
    () => authService.registrarCliente({ nombre: 'A', correo: 'malo', password: '123' }),
    (err) => err.status === 422
  );
  await assert.rejects(
    () =>
      authService.registrarCliente({
        nombre: 'Ana Prueba',
        correo: 'ana@empresa.test',
        password: '123',
        razonSocial: 'Empresa X',
        identificacion: '0991234567001',
        sedeDireccion: 'Av. Principal 123',
      }),
    (err) => err.status === 422
  );
});

test('Registro: rechaza correo o identificación duplicados con 409', async () => {
  const origUserFind = prisma.usuario.findUnique;
  const origCliFind = prisma.cliente.findUnique;
  const origRolFind = prisma.rol.findUnique;
  try {
    prisma.usuario.findUnique = async () => ({ id: 99 });
    prisma.cliente.findUnique = async () => null;
    prisma.rol.findUnique = async () => ({ id: 4, nombre: 'cliente' });

    await assert.rejects(
      () =>
        authService.registrarCliente({
          nombre: 'Ana Prueba',
          correo: 'duplicado@empresa.test',
          password: 'password123',
          razonSocial: 'Empresa X',
          identificacion: '0991234567001',
          sedeDireccion: 'Av. Principal 123',
        }),
      (err) => err.status === 409
    );

    prisma.usuario.findUnique = async () => null;
    prisma.cliente.findUnique = async () => ({ id: 55 });

    await assert.rejects(
      () =>
        authService.registrarCliente({
          nombre: 'Ana Prueba',
          correo: 'nuevo@empresa.test',
          password: 'password123',
          razonSocial: 'Empresa X',
          identificacion: '0991111111001',
          sedeDireccion: 'Av. Principal 123',
        }),
      (err) => err.status === 409
    );
  } finally {
    prisma.usuario.findUnique = origUserFind;
    prisma.cliente.findUnique = origCliFind;
    prisma.rol.findUnique = origRolFind;
  }
});

test('Registro: crea usuario cliente, empresa y sede en transacción y devuelve JWT', async () => {
  const origUserFind = prisma.usuario.findUnique;
  const origCliFind = prisma.cliente.findUnique;
  const origRolFind = prisma.rol.findUnique;
  const origTx = prisma.$transaction;
  try {
    prisma.usuario.findUnique = async () => null;
    prisma.cliente.findUnique = async () => null;
    prisma.rol.findUnique = async () => ({ id: 4, nombre: 'cliente' });
    prisma.$transaction = async (fn) =>
      fn({
        usuario: { create: async ({ data }) => ({ id: 50, ...data }) },
        cliente: { create: async ({ data }) => ({ id: 20, ...data }) },
        sede: { create: async ({ data }) => ({ id: 30, ...data }) },
      });

    const res = await authService.registrarCliente({
      nombre: 'María Torres',
      correo: 'maria@pacifico.test',
      password: 'claveSegura123',
      razonSocial: 'Pacífico S.A.',
      identificacion: '0999888777001',
      sedeNombre: 'Matriz',
      sedeDireccion: 'Av. Orellana 200',
      sedeCiudad: 'Guayaquil',
    });

    assert.ok(res.token);
    assert.equal(res.usuario.rol, 'cliente');
    assert.equal(res.usuario.clienteId, 20);
    assert.equal(res.usuario.correo, 'maria@pacifico.test');
  } finally {
    prisma.usuario.findUnique = origUserFind;
    prisma.cliente.findUnique = origCliFind;
    prisma.rol.findUnique = origRolFind;
    prisma.$transaction = origTx;
  }
});

// ─── 2. Chat de Ayuda ──────────────────────────────────────────────────────
test('Chat de ayuda: obtenerFaq devuelve guías y listarConversaciones bloquea a roles no soporte (403)', async () => {
  const faq = ayudaService.obtenerFaq();
  assert.ok(Array.isArray(faq) && faq.length >= 3);

  await assert.rejects(
    () => ayudaService.listarConversaciones({ id: 2, rol: 'cliente' }),
    (err) => err.status === 403
  );
  await assert.rejects(
    () => ayudaService.listarConversaciones({ id: 4, rol: 'tecnico' }),
    (err) => err.status === 403
  );
});

test('Chat de ayuda: cliente queda aislado a su propio hilo y rechaza mensaje vacío (422)', async () => {
  const origFindMany = prisma.mensajeAyuda.findMany;
  let capturedWhere = null;
  try {
    prisma.mensajeAyuda.findMany = async ({ where }) => {
      capturedWhere = where;
      return [];
    };
    const r = await ayudaService.listarMensajes({ id: 2, rol: 'cliente' }, { usuarioId: 999 });
    assert.equal(r.usuarioId, 2);
    assert.equal(capturedWhere.usuarioId, 2);

    await assert.rejects(
      () => ayudaService.enviarMensaje({ id: 2, rol: 'cliente' }, { contenido: '   ' }),
      (err) => err.status === 422
    );
  } finally {
    prisma.mensajeAyuda.findMany = origFindMany;
  }
});

// ─── 3. Reservas e Historial ───────────────────────────────────────────────
test('Reservas: técnico no puede crear reservas (403) y se rechazan franja/fecha inválidas (422)', async () => {
  await assert.rejects(
    () => reservaService.crear({ id: 4, rol: 'tecnico', tecnicoId: 1 }, {}),
    (err) => err.status === 403
  );

  await assert.rejects(
    () =>
      reservaService.crear(
        { id: 2, rol: 'cliente', clienteId: 1 },
        {
          sedeId: 1,
          categoriaId: 1,
          fechaProgramada: '2020-01-01',
          franjaHoraria: '08:00 - 10:00',
          observaciones: 'Revisión anual',
        }
      ),
    (err) => err.status === 422
  );

  await assert.rejects(
    () =>
      reservaService.crear(
        { id: 2, rol: 'cliente', clienteId: 1 },
        {
          sedeId: 1,
          categoriaId: 1,
          fechaProgramada: '2027-05-10',
          franjaHoraria: '23:00 - 24:00',
          observaciones: 'Revisión anual',
        }
      ),
    (err) => err.status === 422
  );
});

test('Reservas: cliente solo puede cancelar sus reservas y no puede ver ajenas (404) ni editar finalizadas (409)', async () => {
  const origFind = prisma.reservaServicio.findUnique;
  try {
    prisma.reservaServicio.findUnique = async () => ({
      id: 10,
      codigo: 'RES-2026-0001',
      clienteId: 1,
      tecnicoId: null,
      estado: 'pendiente',
    });

    // Cliente ajeno recibe 404
    await assert.rejects(
      () => reservaService.actualizarEstado({ id: 3, rol: 'cliente', clienteId: 2 }, 10, { estado: 'cancelada' }),
      (err) => err.status === 404
    );

    // Cliente propio no puede confirmar (403)
    await assert.rejects(
      () => reservaService.actualizarEstado({ id: 2, rol: 'cliente', clienteId: 1 }, 10, { estado: 'confirmada' }),
      (err) => err.status === 403
    );

    // Reserva ya completada devuelve 409
    prisma.reservaServicio.findUnique = async () => ({
      id: 10,
      codigo: 'RES-2026-0001',
      clienteId: 1,
      tecnicoId: 1,
      estado: 'completada',
    });
    await assert.rejects(
      () => reservaService.actualizarEstado({ id: 5, rol: 'coordinador' }, 10, { estado: 'cancelada' }),
      (err) => err.status === 409
    );
  } finally {
    prisma.reservaServicio.findUnique = origFind;
  }
});
