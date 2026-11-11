// Middleware de autenticación JWT y autorización por roles (I1 - José Villamar)
const { decodificarToken } = require('../utils/seguridad');
const { crearError } = require('./errorHandler');

function extraerBearerToken(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

// Middleware principal: valida JWT en Authorization: Bearer <token>.
// En entorno de desarrollo/pruebas acepta cabeceras x-usuario-id / x-rol si no se envía Bearer token,
// manteniendo compatibilidad con las pruebas de integración de solicitudes (I2).
function verificarToken(req, res, next) {
  try {
    const token = extraerBearerToken(req);

    if (token) {
      const payload = decodificarToken(token);
      const contexto = {
        id: Number(payload.id || payload.sub),
        nombre: payload.nombre || null,
        correo: payload.correo || null,
        rol: String(payload.rol || '').toLowerCase(),
        clienteId: payload.clienteId ? Number(payload.clienteId) : null,
        tecnicoId: payload.tecnicoId ? Number(payload.tecnicoId) : null,
      };
      req.usuario = contexto;
      req.user = contexto;
      return next();
    }

    // Compatibilidad con cabeceras simuladas en desarrollo y pruebas automáticas de I2
    const tieneCabeceraSimulada =
      req.headers['x-usuario-id'] !== undefined ||
      req.headers['x-rol'] !== undefined ||
      req.headers['x-cliente-id'] !== undefined ||
      req.headers['x-tecnico-id'] !== undefined;

    if (process.env.NODE_ENV !== 'production' && tieneCabeceraSimulada) {
      const contexto = {
        id: req.headers['x-usuario-id']
          ? Number(req.headers['x-usuario-id'])
          : req.body?.usuarioId || req.body?.creadaPorId || 1,
        rol: req.headers['x-rol']
          ? String(req.headers['x-rol']).toLowerCase()
          : 'administrador',
        clienteId: req.headers['x-cliente-id']
          ? Number(req.headers['x-cliente-id'])
          : req.body?.clienteId || null,
        tecnicoId: req.headers['x-tecnico-id']
          ? Number(req.headers['x-tecnico-id'])
          : null,
      };
      req.usuario = contexto;
      req.user = contexto;
      return next();
    }

    return next(crearError(401, 'No autenticado: token no proporcionado', 'NO_AUTENTICADO'));
  } catch (err) {
    return next(crearError(401, 'Token inválido o expirado', 'NO_AUTENTICADO'));
  }
}

// Exige siempre un token JWT real (para rutas de /api/auth/perfil, /api/auth/logout, etc.)
function verificarTokenEstricto(req, res, next) {
  try {
    const token = extraerBearerToken(req);
    if (!token) {
      return next(crearError(401, 'No autenticado: token requerido', 'NO_AUTENTICADO'));
    }
    const payload = decodificarToken(token);
    const contexto = {
      id: Number(payload.id || payload.sub),
      nombre: payload.nombre || null,
      correo: payload.correo || null,
      rol: String(payload.rol || '').toLowerCase(),
      clienteId: payload.clienteId ? Number(payload.clienteId) : null,
      tecnicoId: payload.tecnicoId ? Number(payload.tecnicoId) : null,
    };
    req.usuario = contexto;
    req.user = contexto;
    return next();
  } catch (err) {
    return next(crearError(401, 'Token inválido o expirado', 'NO_AUTENTICADO'));
  }
}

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
  verificarTokenEstricto,
  requerirRol,
};
