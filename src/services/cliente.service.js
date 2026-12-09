// Servicio de Clientes y Sedes con validación de duplicados e integridad referencial (I4 - Jonathan Vergara - Semana 1)
const prisma = require('../config/db');
const { crearError } = require('../middlewares/errorHandler');
const { hashPassword } = require('../utils/seguridad');

const INCLUDE_CLIENTE = {
  usuario: { select: { id: true, nombre: true, correo: true, activo: true } },
  sedes: { orderBy: { id: 'asc' } },
  _count: { select: { solicitudes: true, sedes: true } },
};

const clienteService = {
  async listar(query = {}, usuarioContexto = {}) {
    const where = {};

    if (usuarioContexto.rol === 'cliente') {
      where.id = Number(usuarioContexto.clienteId || -1);
    }

    if (query.activo !== undefined && query.activo !== '') {
      where.activo = String(query.activo) === 'true';
    }
    if (query.q && String(query.q).trim()) {
      const q = String(query.q).trim();
      where.OR = [
        { razonSocial: { contains: q, mode: 'insensitive' } },
        { identificacion: { contains: q, mode: 'insensitive' } },
      ];
    }

    return prisma.cliente.findMany({
      where,
      include: INCLUDE_CLIENTE,
      orderBy: { id: 'asc' },
    });
  },

  async obtenerPorId(id, usuarioContexto = {}) {
    const idNum = Number(id);
    if (usuarioContexto.rol === 'cliente' && Number(usuarioContexto.clienteId) !== idNum) {
      throw crearError(404, 'Cliente no encontrado', 'NO_ENCONTRADO');
    }

    const cliente = await prisma.cliente.findUnique({
      where: { id: idNum },
      include: INCLUDE_CLIENTE,
    });
    if (!cliente) throw crearError(404, 'Cliente no encontrado', 'NO_ENCONTRADO');
    return cliente;
  },

  async crear(datos = {}) {
    const {
      usuarioId,
      nombre,
      correo,
      password,
      razonSocial,
      identificacion,
      telefono,
      sedeInicial,
    } = datos;

    if (!razonSocial || !String(razonSocial).trim()) {
      throw crearError(400, 'razonSocial es obligatoria', 'VALIDACION_FALLIDA');
    }
    if (!identificacion || !String(identificacion).trim()) {
      throw crearError(400, 'identificacion (RUC o cédula) es obligatoria', 'VALIDACION_FALLIDA');
    }

    const idLimpia = String(identificacion).trim();
    const dupIdentificacion = await prisma.cliente.findUnique({
      where: { identificacion: idLimpia },
    });
    if (dupIdentificacion) {
      throw crearError(409, `Ya existe un cliente con la identificación "${idLimpia}"`, 'CONFLICTO');
    }

    const creado = await prisma.$transaction(async (tx) => {
      let uid = usuarioId ? Number(usuarioId) : null;

      if (uid) {
        const uExiste = await tx.usuario.findUnique({ where: { id: uid } });
        if (!uExiste) throw crearError(404, 'El usuario indicado no existe', 'NO_ENCONTRADO');
        const yaEsCliente = await tx.cliente.findUnique({ where: { usuarioId: uid } });
        if (yaEsCliente) {
          throw crearError(409, 'Ese usuario ya tiene un perfil de cliente asociado', 'CONFLICTO');
        }
      } else {
        if (!correo || !String(correo).trim()) {
          throw crearError(400, 'Se requiere usuarioId o bien correo y nombre para crear el usuario del cliente', 'VALIDACION_FALLIDA');
        }
        const correoLimpio = String(correo).toLowerCase().trim();
        const dupCorreo = await tx.usuario.findUnique({ where: { correo: correoLimpio } });
        if (dupCorreo) {
          throw crearError(409, `Ya existe un usuario con el correo "${correoLimpio}"`, 'CONFLICTO');
        }
        const rolCliente = await tx.rol.findUnique({ where: { nombre: 'cliente' } });
        const passwordHash = await hashPassword(password || '123456');
        const nuevoU = await tx.usuario.create({
          data: {
            nombre: String(nombre || razonSocial).trim(),
            correo: correoLimpio,
            passwordHash,
            rolId: rolCliente.id,
            activo: true,
          },
        });
        uid = nuevoU.id;
      }

      const nuevoCliente = await tx.cliente.create({
        data: {
          usuarioId: uid,
          razonSocial: String(razonSocial).trim(),
          identificacion: idLimpia,
          telefono: telefono ? String(telefono).trim() : null,
          activo: true,
        },
      });

      if (sedeInicial && sedeInicial.nombre && sedeInicial.direccion) {
        await tx.sede.create({
          data: {
            clienteId: nuevoCliente.id,
            nombre: String(sedeInicial.nombre).trim(),
            direccion: String(sedeInicial.direccion).trim(),
            ciudad: sedeInicial.ciudad ? String(sedeInicial.ciudad).trim() : 'Guayaquil',
            activa: true,
          },
        });
      }

      return nuevoCliente;
    });

    return this.obtenerPorId(creado.id);
  },

  async actualizar(id, datos = {}) {
    const idNum = Number(id);
    const actual = await prisma.cliente.findUnique({ where: { id: idNum } });
    if (!actual) throw crearError(404, 'Cliente no encontrado', 'NO_ENCONTRADO');

    const data = {};
    if (datos.razonSocial !== undefined) {
      const rs = String(datos.razonSocial).trim();
      if (!rs) throw crearError(400, 'razonSocial no puede estar vacía', 'VALIDACION_FALLIDA');
      data.razonSocial = rs;
    }
    if (datos.identificacion !== undefined) {
      const ident = String(datos.identificacion).trim();
      if (!ident) throw crearError(400, 'identificacion no puede estar vacía', 'VALIDACION_FALLIDA');
      if (ident !== actual.identificacion) {
        const dup = await prisma.cliente.findUnique({ where: { identificacion: ident } });
        if (dup) {
          throw crearError(409, `Ya existe un cliente con la identificación "${ident}"`, 'CONFLICTO');
        }
      }
      data.identificacion = ident;
    }
    if (datos.telefono !== undefined) {
      data.telefono = datos.telefono ? String(datos.telefono).trim() : null;
    }
    if (datos.activo !== undefined) {
      data.activo = Boolean(datos.activo);
    }

    await prisma.cliente.update({ where: { id: idNum }, data });
    return this.obtenerPorId(idNum);
  },

  async eliminar(id) {
    const idNum = Number(id);
    const actual = await prisma.cliente.findUnique({
      where: { id: idNum },
      include: { _count: { select: { solicitudes: true, sedes: true } } },
    });
    if (!actual) throw crearError(404, 'Cliente no encontrado', 'NO_ENCONTRADO');

    if (actual._count.solicitudes > 0 || actual._count.sedes > 0) {
      throw crearError(
        409,
        'No se puede eliminar el cliente porque tiene sedes o solicitudes relacionadas. Use PATCH con activo=false para desactivarlo.',
        'CONFLICTO'
      );
    }

    await prisma.cliente.delete({ where: { id: idNum } });
    return { id: idNum, eliminado: true };
  },

  // ─── Sedes ─────────────────────────────────────────────────────────────────
  async listarSedes(clienteId, usuarioContexto = {}) {
    const cid = Number(clienteId);
    if (usuarioContexto.rol === 'cliente' && Number(usuarioContexto.clienteId) !== cid) {
      throw crearError(404, 'Cliente no encontrado', 'NO_ENCONTRADO');
    }
    const cliente = await prisma.cliente.findUnique({ where: { id: cid } });
    if (!cliente) throw crearError(404, 'Cliente no encontrado', 'NO_ENCONTRADO');

    return prisma.sede.findMany({
      where: { clienteId: cid },
      orderBy: { id: 'asc' },
    });
  },

  async crearSede(clienteId, { nombre, direccion, ciudad, activa }, usuarioContexto = {}) {
    const cid = Number(clienteId);
    if (usuarioContexto.rol === 'cliente' && Number(usuarioContexto.clienteId) !== cid) {
      throw crearError(403, 'No puedes crear sedes para otro cliente', 'SIN_PERMISO');
    }
    const cliente = await prisma.cliente.findUnique({ where: { id: cid } });
    if (!cliente) throw crearError(404, 'Cliente no encontrado', 'NO_ENCONTRADO');

    if (!nombre || !String(nombre).trim() || !direccion || !String(direccion).trim()) {
      throw crearError(400, 'nombre y direccion son obligatorios para la sede', 'VALIDACION_FALLIDA');
    }

    const nombreLimpio = String(nombre).trim();
    const dup = await prisma.sede.findUnique({
      where: { clienteId_nombre: { clienteId: cid, nombre: nombreLimpio } },
    });
    if (dup) {
      throw crearError(409, `El cliente ya tiene una sede llamada "${nombreLimpio}"`, 'CONFLICTO');
    }

    return prisma.sede.create({
      data: {
        clienteId: cid,
        nombre: nombreLimpio,
        direccion: String(direccion).trim(),
        ciudad: ciudad ? String(ciudad).trim() : 'Guayaquil',
        activa: activa !== undefined ? Boolean(activa) : true,
      },
    });
  },

  async actualizarSede(sedeId, { nombre, direccion, ciudad, activa }, usuario) {
    if (!usuario?.id) throw crearError(401, 'No autenticado', 'NO_AUTENTICADO');
    if (!['administrador', 'cliente'].includes(usuario.rol)) {
      throw crearError(403, 'Sin permiso para actualizar sedes', 'SIN_PERMISO');
    }
    const idNum = Number(sedeId);
    const actual = await prisma.sede.findUnique({ where: { id: idNum } });
    if (!actual || (usuario.rol === 'cliente' && usuario.clienteId !== actual.clienteId)) {
      throw crearError(404, 'Sede no encontrada', 'NO_ENCONTRADO');
    }

    const data = {};
    if (nombre !== undefined) {
      const n = String(nombre).trim();
      if (!n) throw crearError(400, 'El nombre no puede estar vacío', 'VALIDACION_FALLIDA');
      if (n !== actual.nombre) {
        const dup = await prisma.sede.findUnique({
          where: { clienteId_nombre: { clienteId: actual.clienteId, nombre: n } },
        });
        if (dup) throw crearError(409, `El cliente ya tiene una sede llamada "${n}"`, 'CONFLICTO');
      }
      data.nombre = n;
    }
    if (direccion !== undefined) data.direccion = String(direccion).trim();
    if (ciudad !== undefined) data.ciudad = String(ciudad).trim();
    if (activa !== undefined) data.activa = Boolean(activa);

    return prisma.sede.update({ where: { id: idNum }, data });
  },

  async eliminarSede(sedeId) {
    const idNum = Number(sedeId);
    const actual = await prisma.sede.findUnique({
      where: { id: idNum },
      include: { _count: { select: { solicitudes: true } } },
    });
    if (!actual) throw crearError(404, 'Sede no encontrada', 'NO_ENCONTRADO');

    if (actual._count.solicitudes > 0) {
      throw crearError(
        409,
        'No se puede eliminar la sede porque tiene solicitudes registradas. Use PATCH con activa=false para desactivarla.',
        'CONFLICTO'
      );
    }

    await prisma.sede.delete({ where: { id: idNum } });
    return { id: idNum, eliminada: true };
  },
};

module.exports = clienteService;
