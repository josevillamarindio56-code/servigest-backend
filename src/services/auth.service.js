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
