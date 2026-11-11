// Servicio de Gestión de Usuarios - Solo Administrador (I1 - José Villamar)
const prisma = require('../config/db');
const usuarioRepository = require('../repositories/usuario.repository');
const { crearError } = require('../middlewares/errorHandler');
const { hashPassword } = require('../utils/seguridad');

const usuarioService = {
  // GET /api/usuarios
  async listar(query = {}) {
    const { pagina, page, limite, limit, rol, activo, q } = query;
    const where = {};

    if (rol) {
      where.rol = { nombre: String(rol).toLowerCase().trim() };
    }
    if (activo !== undefined && activo !== '') {
      where.activo = String(activo) === 'true';
    }
    if (q && String(q).trim()) {
      const busqueda = String(q).trim();
      where.OR = [
        { nombre: { contains: busqueda, mode: 'insensitive' } },
        { correo: { contains: busqueda, mode: 'insensitive' } },
      ];
    }

    return usuarioRepository.listar({
      where,
      page: pagina || page || 1,
      limit: limite || limit || 20,
    });
  },

  // GET /api/usuarios/:id
  async obtenerPorId(id) {
    const usuario = await usuarioRepository.buscarPorId(id);
    if (!usuario) throw crearError(404, 'Usuario no encontrado', 'NO_ENCONTRADO');
    return usuario;
  },

  // POST /api/usuarios
  async crear(datos = {}) {
    const { nombre, correo, password, rol: rolNombre, rolId, cliente, tecnico } = datos;

    if (!nombre || !String(nombre).trim()) {
      throw crearError(400, 'El nombre es obligatorio', 'VALIDACION_FALLIDA');
    }
    if (!correo || !String(correo).trim()) {
      throw crearError(400, 'El correo es obligatorio', 'VALIDACION_FALLIDA');
    }
    if (!password || String(password).length < 6) {
      throw crearError(400, 'La contraseña es obligatoria y debe tener al menos 6 caracteres', 'VALIDACION_FALLIDA');
    }

    const correoNormalizado = String(correo).toLowerCase().trim();
    const existente = await prisma.usuario.findUnique({ where: { correo: correoNormalizado } });
    if (existente) {
      throw crearError(409, 'Ya existe un usuario registrado con ese correo', 'CONFLICTO');
    }

    const rolObj = rolId
      ? await prisma.rol.findUnique({ where: { id: Number(rolId) } })
      : await prisma.rol.findUnique({
          where: { nombre: String(rolNombre || 'cliente').toLowerCase().trim() },
        });

    if (!rolObj) {
      throw crearError(400, 'Rol inválido o no encontrado', 'VALIDACION_FALLIDA');
    }

    const passwordHash = await hashPassword(password);

    const creado = await prisma.$transaction(async (tx) => {
      const nuevoUsuario = await tx.usuario.create({
        data: {
          nombre: String(nombre).trim(),
          correo: correoNormalizado,
          passwordHash,
          rolId: rolObj.id,
          activo: true,
        },
      });

      if (rolObj.nombre === 'cliente' && cliente) {
        if (!cliente.razonSocial || !cliente.identificacion) {
          throw crearError(400, 'Para rol cliente se requiere razonSocial e identificacion', 'VALIDACION_FALLIDA');
        }
        const dupCliente = await tx.cliente.findUnique({
          where: { identificacion: String(cliente.identificacion).trim() },
        });
        if (dupCliente) {
          throw crearError(409, 'Ya existe un cliente con esa identificación (RUC/Cédula)', 'CONFLICTO');
        }
        await tx.cliente.create({
          data: {
            usuarioId: nuevoUsuario.id,
            razonSocial: String(cliente.razonSocial).trim(),
            identificacion: String(cliente.identificacion).trim(),
            telefono: cliente.telefono ? String(cliente.telefono).trim() : null,
          },
        });
      }

      if (rolObj.nombre === 'tecnico' && tecnico) {
        const nuevoTec = await tx.tecnico.create({
          data: {
            usuarioId: nuevoUsuario.id,
            disponible: tecnico.disponible !== undefined ? Boolean(tecnico.disponible) : true,
            cargaMaxima: tecnico.cargaMaxima ? Number(tecnico.cargaMaxima) : 5,
          },
        });
        if (Array.isArray(tecnico.especialidadesIds) && tecnico.especialidadesIds.length > 0) {
          for (const espId of tecnico.especialidadesIds) {
            await tx.tecnicoEspecialidad.create({
              data: { tecnicoId: nuevoTec.id, especialidadId: Number(espId) },
            });
          }
        }
      }

      return nuevoUsuario;
    });

    return usuarioRepository.buscarPorId(creado.id);
  },

  // PATCH /api/usuarios/:id
  async actualizar(id, datos = {}) {
    const usuario = await usuarioRepository.buscarPorId(id);
    if (!usuario) throw crearError(404, 'Usuario no encontrado', 'NO_ENCONTRADO');

    const dataUpdate = {};
    if (datos.nombre !== undefined) {
      if (!String(datos.nombre).trim()) {
        throw crearError(400, 'El nombre no puede estar vacío', 'VALIDACION_FALLIDA');
      }
      dataUpdate.nombre = String(datos.nombre).trim();
    }
    if (datos.activo !== undefined) {
      dataUpdate.activo = Boolean(datos.activo);
    }
    if (datos.rol || datos.rolId) {
      const rolObj = datos.rolId
        ? await prisma.rol.findUnique({ where: { id: Number(datos.rolId) } })
        : await prisma.rol.findUnique({ where: { nombre: String(datos.rol).toLowerCase().trim() } });
      if (!rolObj) throw crearError(400, 'Rol inválido', 'VALIDACION_FALLIDA');
      dataUpdate.rolId = rolObj.id;
    }
    if (datos.password) {
      if (String(datos.password).length < 6) {
        throw crearError(400, 'La contraseña debe tener al menos 6 caracteres', 'VALIDACION_FALLIDA');
      }
      dataUpdate.passwordHash = await hashPassword(datos.password);
    }

    await prisma.usuario.update({
      where: { id: Number(id) },
      data: dataUpdate,
    });

    return usuarioRepository.buscarPorId(id);
  },

  // DELETE /api/usuarios/:id — Borrado lógico (activo = false)
  async desactivar(id) {
    const usuario = await usuarioRepository.buscarPorId(id);
    if (!usuario) throw crearError(404, 'Usuario no encontrado', 'NO_ENCONTRADO');

    await prisma.usuario.update({
      where: { id: Number(id) },
      data: { activo: false },
    });

    return usuarioRepository.buscarPorId(id);
  },
};

module.exports = usuarioService;
