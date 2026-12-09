// Middleware de manejo centralizado de errores
// Formato estándar de respuesta: { data, error }

const CODIGOS_POR_STATUS = {
  400: 'VALIDACION_FALLIDA',
  401: 'NO_AUTENTICADO',
  403: 'SIN_PERMISO',
  404: 'NO_ENCONTRADO',
  409: 'CONFLICTO',
  422: 'REGLA_NEGOCIO',
  500: 'ERROR_INTERNO',
};

function sanitizarUrlParaLog(url) {
  return String(url || '').replace(/([?&]token=)[^&]*/gi, '$1[REDACTED]');
}

const errorHandler = (err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  const message = err.message || 'Error interno del servidor';
  const codigo = err.codigo || CODIGOS_POR_STATUS[status] || 'ERROR_INTERNO';

  if (process.env.NODE_ENV !== 'test') {
    console.error(`[ERROR] ${req.method} ${sanitizarUrlParaLog(req.url)} → ${status}: ${message}`);
  }

  res.status(status).json({
    data: null,
    error: {
      codigo,
      message,
      mensaje: message,
      ...(err.detalles && { detalles: err.detalles }),
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    },
  });
};

// Helper para crear errores con código HTTP
const crearError = (status, message, codigo, detalles) => {
  const err = new Error(message);
  err.status = status;
  if (codigo) err.codigo = codigo;
  if (detalles) err.detalles = detalles;
  return err;
};

module.exports = { errorHandler, crearError };
