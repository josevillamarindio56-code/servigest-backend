const { crearError } = require('../middlewares/errorHandler');

function exigirActor(usuario) {
  if (!Number.isSafeInteger(usuario?.id) || usuario.id <= 0 ||
      typeof usuario.rol !== 'string' || !usuario.rol.trim()) {
    throw crearError(401, 'Contexto de autenticación incompleto', 'NO_AUTENTICADO');
  }
  if (!['administrador', 'coordinador', 'tecnico', 'cliente'].includes(usuario.rol)) {
    throw crearError(403, 'Rol no autorizado', 'SIN_PERMISO');
  }
  if (usuario.rol === 'cliente' && (!Number.isSafeInteger(usuario.clienteId) || usuario.clienteId <= 0)) {
    throw crearError(401, 'Perfil de cliente incompleto', 'NO_AUTENTICADO');
  }
  return usuario.id;
}

module.exports = exigirActor;
