// Middleware de autenticación JWT con verificación de vigencia en BD y autorización por roles (I1 - José Villamar)
const prisma = require('../config/db');
const { decodificarToken } = require('../utils/seguridad');
const { crearError } = require('./errorHandler');

function extraerToken(req, { permitirQuery = false } = {}) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (permitirQuery && req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

async function consultarUsuarioVigentePorDefecto(usuarioId) {
  if (!prisma || !prisma.usuario || typeof prisma.usuario.findUnique !== 'function') {
    throw crearError(500, 'Servicio de verificación de usuarios no disponible', 'ERROR_INTERNO');
  }
  return prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: {
      id: true,
      nombre: true,
      correo: true,
      activo: true,
      rol: { select: { nombre: true } },
      cliente: { select: { id: true, activo: true } },
      tecnico: { select: { id: true, activo: true } },
    },
  });
}

function crearVerificarToken({
  permitirQuery = false,
  resolverUsuario = consultarUsuarioVigentePorDefecto,
} = {}) {
  return async function middlewareVerificarToken(req, res, next) {
    let payload;
    try {
      const token = extraerToken(req, { permitirQuery });
      if (!token) {
        return next(crearError(401, 'No autenticado: token no proporcionado', 'NO_AUTENTICADO'));
      }
      payload = decodificarToken(token);
    } catch {
      return next(crearError(401, 'Token inválido o expirado', 'NO_AUTENTICADO'));
    }

    const usuarioId = Number(payload.id || payload.sub);
    const rolToken = String(payload.rol || '').trim().toLowerCase();
    if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0 || !rolToken) {
      return next(crearError(401, 'Token inválido o incompleto', 'NO_AUTENTICADO'));
    }

    try {
      const usuarioBD = await resolverUsuario(usuarioId);
      if (!usuarioBD || !usuarioBD.activo) {
        return next(crearError(401, 'Sesión inválida: usuario inactivo o no encontrado', 'NO_AUTENTICADO'));
      }

      const rolActual = String(usuarioBD.rol?.nombre || usuarioBD.rol || '').trim().toLowerCase();
      if (!rolActual || rolActual !== rolToken) {
        return next(
          crearError(401, 'Tus permisos fueron actualizados. Inicia sesión nuevamente.', 'PERMISOS_ACTUALIZADOS')
        );
      }

      const clienteIdActual = usuarioBD.cliente ? Number(usuarioBD.cliente.id) : null;
      const tecnicoIdActual = usuarioBD.tecnico ? Number(usuarioBD.tecnico.id) : null;

      if (rolActual === 'cliente') {
        if (!usuarioBD.cliente || usuarioBD.cliente.activo === false) {
          return next(crearError(401, 'Sesión inválida: perfil de cliente inactivo', 'NO_AUTENTICADO'));
        }
        if (payload.clienteId && Number(payload.clienteId) !== clienteIdActual) {
          return next(
            crearError(401, 'Tu perfil fue actualizado. Inicia sesión nuevamente.', 'PERMISOS_ACTUALIZADOS')
          );
        }
      }

      if (rolActual === 'tecnico') {
        if (!usuarioBD.tecnico || usuarioBD.tecnico.activo === false) {
          return next(crearError(401, 'Sesión inválida: perfil de técnico inactivo', 'NO_AUTENTICADO'));
        }
        if (payload.tecnicoId && Number(payload.tecnicoId) !== tecnicoIdActual) {
          return next(
            crearError(401, 'Tu perfil fue actualizado. Inicia sesión nuevamente.', 'PERMISOS_ACTUALIZADOS')
          );
        }
      }

      const contexto = {
        id: usuarioBD.id,
        nombre: usuarioBD.nombre || payload.nombre || null,
        correo: usuarioBD.correo || payload.correo || null,
        rol: rolActual,
        clienteId: clienteIdActual,
        tecnicoId: tecnicoIdActual,
      };
      req.usuario = contexto;
      req.user = contexto;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

// Middleware principal: exige Authorization: Bearer <JWT> y valida vigencia en BD
const verificarToken = crearVerificarToken({ permitirQuery: false });

// Middleware exclusivo para canal SSE (EventSource no permite cabeceras personalizadas)
const verificarTokenSSE = crearVerificarToken({ permitirQuery: true });

// Alias estricto para compatibilidad con importaciones existentes
const verificarTokenEstricto = verificarToken;

// Middleware de autorización por rol
function requerirRol(...rolesPermitidos) {
  const normalizados = rolesPermitidos.flat().map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    const usuario = req.usuario || req.user;
    if (!usuario || !usuario.rol) {
      return next(crearError(401, 'No autenticado', 'NO_AUTENTICADO'));
    }
    if (!normalizados.includes(String(usuario.rol).toLowerCase())) {
      return next(
        crearError(
          403,
          `No tienes permiso para realizar esta acción. Rol requerido: ${normalizados.join(', ')}`,
          'SIN_PERMISO'
        )
      );
    }
    return next();
  };
}

module.exports = {
  verificarToken,
  verificarTokenSSE,
  verificarTokenEstricto,
  crearVerificarToken,
  requerirRol,
};
