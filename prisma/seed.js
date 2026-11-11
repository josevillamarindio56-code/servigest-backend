// Datos iniciales (Seeds) - ServiGest Ecuador (I1 - José Villamar & I2 - Joseph Chicaiza)
// Idempotente. Crea los 4 roles, 8 estados, 4 prioridades, especialidades, categorías,
// clientes, sedes, técnicos y usuarios con contraseñas hasheadas con bcrypt.
// Uso: npm run seed (o node prisma/seed.js)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { PrismaClient } = require('@prisma/client');
const { hashPassword } = require('../src/utils/seguridad');

const prisma = new PrismaClient();

const PASSWORD_DEMO = process.env.SEED_PASSWORD || '123456';

async function crearOActualizarUsuario(nombre, correo, rolNombre, passwordHash) {
  const rol = await prisma.rol.findUnique({ where: { nombre: rolNombre } });
  return prisma.usuario.upsert({
    where: { correo },
    update: { nombre, passwordHash, rolId: rol.id, activo: true },
    create: { nombre, correo, passwordHash, rolId: rol.id, activo: true },
  });
}

(async () => {
  const passwordHash = await hashPassword(PASSWORD_DEMO);

  // 1. Roles obligatorios
  for (const nombre of ['administrador', 'coordinador', 'tecnico', 'cliente']) {
    await prisma.rol.upsert({ where: { nombre }, update: {}, create: { nombre } });
  }

  // 2. Estados del ciclo de vida de la solicitud
  const estados = [
    ['registrada', false],
    ['aprobada', false],
    ['asignada', false],
    ['en_proceso', false],
    ['pendiente_informacion', false],
    ['resuelta', false],
    ['cerrada', true],
    ['cancelada', true],
  ];
  for (const [nombre, esFinal] of estados) {
    await prisma.estado.upsert({
      where: { nombre },
      update: { esFinal },
      create: { nombre, esFinal },
    });
  }

  // 3. Prioridades y plazos base en horas
  const prioridades = [
    ['baja', 168],
    ['media', 72],
    ['alta', 24],
    ['critica', 4],
  ];
  for (const [nombre, plazoHoras] of prioridades) {
    await prisma.prioridad.upsert({
      where: { nombre },
      update: { plazoHoras },
      create: { nombre, plazoHoras },
    });
  }

  // 4. Especialidades y Categorías de servicio
  const espClima = await prisma.especialidad.upsert({
    where: { nombre: 'Climatización' },
    update: { activa: true },
    create: { nombre: 'Climatización', activa: true },
  });
  const espElec = await prisma.especialidad.upsert({
    where: { nombre: 'Electricidad Industrial' },
    update: { activa: true },
    create: { nombre: 'Electricidad Industrial', activa: true },
  });
  const espRedes = await prisma.especialidad.upsert({
    where: { nombre: 'Redes y Telecomunicaciones' },
    update: { activa: true },
    create: { nombre: 'Redes y Telecomunicaciones', activa: true },
  });

  const catAire = await prisma.categoriaServicio.upsert({
    where: { nombre: 'Aire acondicionado' },
    update: { especialidadId: espClima.id, activa: true },
    create: { nombre: 'Aire acondicionado', especialidadId: espClima.id, activa: true },
  });
  await prisma.categoriaServicio.upsert({
    where: { nombre: 'Ventilación y extracción' },
    update: { especialidadId: espClima.id, activa: true },
    create: { nombre: 'Ventilación y extracción', especialidadId: espClima.id, activa: true },
  });
  await prisma.categoriaServicio.upsert({
    where: { nombre: 'Tableros eléctricos y UPS' },
    update: { especialidadId: espElec.id, activa: true },
    create: { nombre: 'Tableros eléctricos y UPS', especialidadId: espElec.id, activa: true },
  });
  await prisma.categoriaServicio.upsert({
    where: { nombre: 'Cableado estructurado y fibra' },
    update: { especialidadId: espRedes.id, activa: true },
    create: { nombre: 'Cableado estructurado y fibra', especialidadId: espRedes.id, activa: true },
  });

  // 5. Usuarios base (manteniendo el orden exacto de IDs 1..4 para pruebas de integración)
  const admin = await crearOActualizarUsuario(
    'José Villamar (Admin)',
    'admin@servigest.test',
    'administrador',
    passwordHash
  );
  const uCliente = await crearOActualizarUsuario(
    'Ana Mora (Cliente 1)',
    'cliente@servigest.test',
    'cliente',
    passwordHash
  );
  const uCliente2 = await crearOActualizarUsuario(
    'Carlos Vera (Cliente 2)',
    'cliente2@servigest.test',
    'cliente',
    passwordHash
  );
  const uTecnico = await crearOActualizarUsuario(
    'Luis Paz (Técnico)',
    'tecnico@servigest.test',
    'tecnico',
    passwordHash
  );
  const uCoordinador = await crearOActualizarUsuario(
    'Carla Ruiz (Coordinadora)',
    'coordinador@servigest.test',
    'coordinador',
    passwordHash
  );

  // 6. Perfiles de Clientes, Sedes y Técnicos
  const cliente = await prisma.cliente.upsert({
    where: { usuarioId: uCliente.id },
    update: { activo: true },
    create: {
      usuarioId: uCliente.id,
      razonSocial: 'Empresa Uno S.A.',
      identificacion: '0991111111001',
      telefono: '04-2550101',
    },
  });
  const cliente2 = await prisma.cliente.upsert({
    where: { usuarioId: uCliente2.id },
    update: { activo: true },
    create: {
      usuarioId: uCliente2.id,
      razonSocial: 'Empresa Dos S.A.',
      identificacion: '0992222222001',
      telefono: '04-2550202',
    },
  });

  const sede = await prisma.sede.upsert({
    where: { clienteId_nombre: { clienteId: cliente.id, nombre: 'Matriz' } },
    update: { activa: true },
    create: {
      clienteId: cliente.id,
      nombre: 'Matriz',
      direccion: 'Av. 9 de Octubre 100, Guayaquil',
      ciudad: 'Guayaquil',
    },
  });
  await prisma.sede.upsert({
    where: { clienteId_nombre: { clienteId: cliente.id, nombre: 'Sucursal Norte' } },
    update: { activa: true },
    create: {
      clienteId: cliente.id,
      nombre: 'Sucursal Norte',
      direccion: 'Av. Francisco de Orellana, Guayaquil',
      ciudad: 'Guayaquil',
    },
  });
  await prisma.sede.upsert({
    where: { clienteId_nombre: { clienteId: cliente2.id, nombre: 'Planta Durán' } },
    update: { activa: true },
    create: {
      clienteId: cliente2.id,
      nombre: 'Planta Durán',
      direccion: 'Km 4.5 Vía Durán-Tambo',
      ciudad: 'Durán',
    },
  });

  const tecnico = await prisma.tecnico.upsert({
    where: { usuarioId: uTecnico.id },
    update: { disponible: true, activo: true, cargaMaxima: 5 },
    create: { usuarioId: uTecnico.id, disponible: true, cargaMaxima: 5, activo: true },
  });
  await prisma.tecnicoEspecialidad.upsert({
    where: { tecnicoId_especialidadId: { tecnicoId: tecnico.id, especialidadId: espClima.id } },
    update: {},
    create: { tecnicoId: tecnico.id, especialidadId: espClima.id },
  });
  await prisma.tecnicoEspecialidad.upsert({
    where: { tecnicoId_especialidadId: { tecnicoId: tecnico.id, especialidadId: espElec.id } },
    update: {},
    create: { tecnicoId: tecnico.id, especialidadId: espElec.id },
  });

  console.log('SEED_OK');
  console.log(
    JSON.stringify(
      {
        passwordPorDefecto: PASSWORD_DEMO,
        cuentasDemo: {
          administrador: 'admin@servigest.test',
          coordinador: 'coordinador@servigest.test',
          tecnico: 'tecnico@servigest.test',
          cliente1: 'cliente@servigest.test',
          cliente2: 'cliente2@servigest.test',
        },
        adminUsuarioId: admin.id,
        coordinadorUsuarioId: uCoordinador.id,
        cliente1: { usuarioId: uCliente.id, clienteId: cliente.id, sedeId: sede.id },
        cliente2: { usuarioId: uCliente2.id, clienteId: cliente2.id },
        tecnico: { usuarioId: uTecnico.id, tecnicoId: tecnico.id },
        categoriaId: catAire.id,
      },
      null,
      2
    )
  );
})()
  .catch((e) => {
    console.error('SEED_ERROR:', e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
