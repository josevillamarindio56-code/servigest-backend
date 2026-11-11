// Controlador: recibe la petición HTTP, llama al servicio y responde con formato { data, error }
const solicitudService = require('../services/solicitud.service');

// Helper: obtiene el usuario autenticado desde el middleware JWT de José (req.usuario o req.user)
// o desde cabeceras/body de prueba en entorno de desarrollo mientras se integra el login
function obtenerContextoUsuario(req) {
  if (req.usuario) return req.usuario;
  if (req.user)    return req.user;

  return {
    id:        req.headers['x-usuario-id'] ? Number(req.headers['x-usuario-id']) : (req.body?.usuarioId || req.body?.creadaPorId || null),
    rol:       req.headers['x-rol']        ? String(req.headers['x-rol']).toLowerCase() : 'administrador',
    clienteId: req.headers['x-cliente-id'] ? Number(req.headers['x-cliente-id']) : (req.body?.clienteId || null),
    tecnicoId: req.headers['x-tecnico-id'] ? Number(req.headers['x-tecnico-id']) : null,
  };
}

const solicitudController = {

  // POST /api/solicitudes
  async crear(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const solicitud = await solicitudService.crear(req.body, usuario);
      res.status(201).json({ data: solicitud, error: null });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/solicitudes
  async listar(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const resultado = await solicitudService.listar(req.query, usuario);
      res.status(200).json({ data: resultado, error: null });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/solicitudes/:id
  async obtenerPorId(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const solicitud = await solicitudService.obtenerPorId(req.params.id, usuario);
      res.status(200).json({ data: solicitud, error: null });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/solicitudes/:id/historial
  async obtenerHistorial(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const historial = await solicitudService.obtenerHistorial(req.params.id, usuario);
      res.status(200).json({ data: historial, error: null });
    } catch (err) {
      next(err);
    }
  },

  // PATCH /api/solicitudes/:id/estado
  async cambiarEstado(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const { estadoNuevo, estado, estadoId, resolucion, comentario, nota } = req.body;
      const estadoDestino = estadoNuevo || estado || estadoId;

      if (!estadoDestino) {
        return res.status(422).json({
          data: null,
          error: { message: 'El campo estadoNuevo (o estado) es obligatorio' },
        });
      }

      const solicitud = await solicitudService.cambiarEstado(
        req.params.id,
        {
          estadoNuevoNombre: estadoDestino,
          resolucion,
          comentario: comentario || nota,
        },
        usuario
      );
      res.status(200).json({ data: solicitud, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = solicitudController;
