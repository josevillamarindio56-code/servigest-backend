// Servicio de Autenticación, Perfil y Recuperación de Contraseña (I1 - José Villamar)
const prisma = require('../config/db');
const usuarioRepository = require('../repositories/usuario.repository');
const { crearError } = require('../middlewares/errorHandler');
const {
  hashPassword,
  verificarPassword,
  generarToken,
  hashTokenRecuperacion,
  generarTokenRecuperacionPlano,
} = require('../utils/seguridad');

function formatearUsuarioAuth(u) {
  if (!u) return null;
  return {
    id: u.id,
    nombre: u.nombre,
    correo: u.correo,
    rol: u.rol?.nombre || u.rol,
    activo: u.activo,
    clienteId: u.cliente?.id || null,
    tecnicoId: u.tecnico?.id || null,
    cliente: u.cliente || null,
    tecnico: u.tecnico
      ? {
          id: u.tecnico.id,
          disponible: u.tecnico.disponible,
          cargaMaxima: u.tecnico.cargaMaxima,
          activo: u.tecnico.activo,
          especialidades: (u.tecnico.especialidades || []).map((te) => te.especialidad || te),
        }
      : null,
  };
}

const authService = {

  // POST /api/auth/registro — Registro publico de Cliente (Usuario + Empresa + Sede principal)
  async registrarCliente({
    nombre,
    correo,
    password,
    razonSocial,
    identificacion,
    telefono,
    sedeNombre,
    sedeDireccion,
    sedeCiudad,
  }) {
    const nombreLimpio = String(nombre || '').trim();
    const correoLimpio = String(correo || '').trim().toLowerCase();
    const passStr = String(password || '');
    const razonLimpia = String(razonSocial || '').trim();
    const idLimpia = String(identificacion || '').trim();
    const dirLimpia = String(sedeDireccion || '').trim();
    const sedeNomLimpio = String(sedeNombre || 'Matriz').trim() || 'Matriz';
    const ciudadLimpia = String(sedeCiudad || 'Guayaquil').trim() || 'Guayaquil';
    const telLimpio = telefono ? String(telefono).trim() : null;

    if (nombreLimpio.length < 2) {
      throw crearError(422, 'El nombre completo es obligatorio (mínimo 2 caracteres)', 'VALIDACION_FALLIDA');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      throw crearError(422, 'Ingresa un correo electrónico válido', 'VALIDACION_FALLIDA');
    }
    if (passStr.length < 6) {
      throw crearError(422, 'La contraseña debe tener al menos 6 caracteres', 'VALIDACION_FALLIDA');
    }
    if (razonLimpia.length < 2) {
      throw crearError(422, 'La razón social o nombre de empresa es obligatoria', 'VALIDACION_FALLIDA');
    }
    if (idLimpia.length < 6) {
      throw crearError(422, 'La identificación (RUC o cédula) es obligatoria', 'VALIDACION_FALLIDA');
    }
    if (dirLimpia.length < 4) {
      throw crearError(422, 'La dirección de la sede principal es obligatoria', 'VALIDACION_FALLIDA');
    }

    const [existenteCorreo, existenteId, rolCliente] = await Promise.all([
      prisma.usuario.findUnique({ where: { correo: correoLimpio }, select: { id: true } }),
      prisma.cliente.findUnique({ where: { identificacion: idLimpia }, select: { id: true } }),
      prisma.rol.findUnique({ where: { nombre: 'cliente' } }),
    ]);

    if (existenteCorreo) {
      throw crearError(409, 'Ya existe una cuenta registrada con ese correo electrónico', 'CONFLICTO');
    }
    if (existenteId) {
      throw crearError(409, 'Ya existe una empresa registrada con esa identificación (RUC/cédula)', 'CONFLICTO');
    }
    if (!rolCliente) {
      throw crearError(500, 'No se encontró el rol cliente en la base de datos', 'ERROR_INTERNO');
    }

    const passwordHash = await hashPassword(passStr);

    let creado;
    try {
      creado = await prisma.$transaction(async (tx) => {
        const usuario = await tx.usuario.create({
          data: {
            nombre: nombreLimpio,
            correo: correoLimpio,
            passwordHash,
            rolId: rolCliente.id,
            activo: true,
          },
        });
        const cliente = await tx.cliente.create({
          data: {
            usuarioId: usuario.id,
            razonSocial: razonLimpia,
            identificacion: idLimpia,
            telefono: telLimpio,
            activo: true,
          },
        });
        const sede = await tx.sede.create({
          data: {
            clienteId: cliente.id,
            nombre: sedeNomLimpio,
            direccion: dirLimpia,
            ciudad: ciudadLimpia,
            activa: true,
          },
        });
        return {
          ...usuario,
          rol: rolCliente,
          cliente: { ...cliente, sedes: [sede] },
          tecnico: null,
        };
      });
    } catch (err) {
      if (err && err.code === 'P2002') {
        throw crearError(409, 'El correo o la identificación ya están registrados', 'CONFLICTO');
      }
      throw err;
    }

    const usuarioFormateado = formatearUsuarioAuth(creado);
    const payload = {
      id: usuarioFormateado.id,
      nombre: usuarioFormateado.nombre,
      correo: usuarioFormateado.correo,
      rol: usuarioFormateado.rol,
      clienteId: usuarioFormateado.clienteId,
      tecnicoId: null,
    };
    const { token, expiraEn } = generarToken(payload);

    return {
      token,
      expiraEn,
      usuario: usuarioFormateado,
    };
  },

  // POST /api/auth/login
  async login({ correo, password }) {
    if (!correo || !password) {
      throw crearError(400, 'Correo y contraseña son obligatorios', 'VALIDACION_FALLIDA');
    }

    const usuario = await usuarioRepository.buscarPorCorreoConPassword(correo);
    if (!usuario || !usuario.activo) {
      throw crearError(401, 'Credenciales inválidas', 'NO_AUTENTICADO');
    }

    const passwordValida = await verificarPassword(password, usuario.passwordHash);
    if (!passwordValida) {
      throw crearError(401, 'Credenciales inválidas', 'NO_AUTENTICADO');
    }

    const usuarioFormateado = formatearUsuarioAuth(usuario);
    const payload = {
      id: usuarioFormateado.id,
      nombre: usuarioFormateado.nombre,
      correo: usuarioFormateado.correo,
      rol: usuarioFormateado.rol,
      clienteId: usuarioFormateado.clienteId,
      tecnicoId: usuarioFormateado.tecnicoId,
    };

    const { token, expiraEn } = generarToken(payload);

    return {
      token,
      expiraEn,
      usuario: usuarioFormateado,
    };
  },

  // GET /api/auth/perfil
  async obtenerPerfil(usuarioId) {
    const usuario = await usuarioRepository.buscarPorId(usuarioId);
    if (!usuario) {
      throw crearError(404, 'Usuario no encontrado', 'NO_ENCONTRADO');
    }
    return formatearUsuarioAuth(usuario);
  },

  // PATCH /api/auth/perfil
  async actualizarPerfil(usuarioId, { nombre, passwordActual, nuevaPassword }) {
    const usuario = await usuarioRepository.buscarPorIdConPassword(usuarioId);
    if (!usuario) {
      throw crearError(404, 'Usuario no encontrado', 'NO_ENCONTRADO');
    }

    const dataUpdate = {};
    if (nombre !== undefined) {
      if (!String(nombre).trim()) {
        throw crearError(400, 'El nombre no puede estar vacío', 'VALIDACION_FALLIDA');
      }
      dataUpdate.nombre = String(nombre).trim();
    }

    if (nuevaPassword !== undefined) {
      if (String(nuevaPassword).length < 6) {
        throw crearError(400, 'La nueva contraseña debe tener al menos 6 caracteres', 'VALIDACION_FALLIDA');
      }
      if (passwordActual) {
        const coincide = await verificarPassword(passwordActual, usuario.passwordHash);
        if (!coincide) {
          throw crearError(401, 'La contraseña actual es incorrecta', 'NO_AUTENTICADO');
        }
      }
      dataUpdate.passwordHash = await hashPassword(nuevaPassword);
    }

    if (Object.keys(dataUpdate).length === 0) {
      throw crearError(400, 'No se enviaron datos para actualizar', 'VALIDACION_FALLIDA');
    }

    await prisma.usuario.update({
      where: { id: Number(usuarioId) },
      data: dataUpdate,
    });

    return this.obtenerPerfil(usuarioId);
  },

  // POST /api/auth/recuperar — Solicitar token de restablecimiento (siempre 202)
  async solicitarRecuperacion({ correo }) {
    if (!correo || !String(correo).trim()) {
      throw crearError(400, 'El correo es obligatorio', 'VALIDACION_FALLIDA');
    }

    const usuario = await usuarioRepository.buscarPorCorreoConPassword(correo);
    let tokenPlano = null;

    if (usuario && usuario.activo) {
      tokenPlano = generarTokenRecuperacionPlano();
      const tokenHash = hashTokenRecuperacion(tokenPlano);
      const expiraEn = new Date(Date.now() + 60 * 60 * 1000); // 1 hora

      await prisma.tokenRecuperacion.create({
        data: {
          usuarioId: usuario.id,
          tokenHash,
          expiraEn,
          usado: false,
        },
      });
    }

    return {
      mensaje: 'Si el correo está registrado, se enviaron las instrucciones para restablecer la contraseña.',
      ...(process.env.NODE_ENV !== 'production' && tokenPlano ? { tokenRecuperacion: tokenPlano } : {}),
    };
  },

  // POST /api/auth/restablecer — Usar token para definir nueva contraseña
  async restablecerPassword({ token, nuevaPassword }) {
    if (!token || !nuevaPassword) {
      throw crearError(400, 'El token y la nueva contraseña son obligatorios', 'VALIDACION_FALLIDA');
    }
    if (String(nuevaPassword).length < 6) {
      throw crearError(400, 'La nueva contraseña debe tener al menos 6 caracteres', 'VALIDACION_FALLIDA');
    }

    const tokenHash = hashTokenRecuperacion(String(token).trim());
    const registroToken = await prisma.tokenRecuperacion.findUnique({
      where: { tokenHash },
      include: { usuario: true },
    });

    if (!registroToken || registroToken.usado || new Date() > new Date(registroToken.expiraEn)) {
      throw crearError(400, 'El token de recuperación es inválido, ya fue usado o ha expirado', 'VALIDACION_FALLIDA');
    }

    const nuevoHash = await hashPassword(nuevaPassword);

    await prisma.$transaction([
      prisma.usuario.update({
        where: { id: registroToken.usuarioId },
        data: { passwordHash: nuevoHash },
      }),
      prisma.tokenRecuperacion.update({
        where: { id: registroToken.id },
        data: { usado: true },
      }),
    ]);

    return { mensaje: 'Contraseña restablecida correctamente' };
  },
};

module.exports = authService;
