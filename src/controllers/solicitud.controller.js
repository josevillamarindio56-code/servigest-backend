// Controlador: recibe la petición HTTP, llama al servicio y responde con formato { data, error }
// (I2 - Joseph Chicaiza & I1 - José Villamar)
const solicitudService = require('../services/solicitud.service');
const { crearError } = require('../middlewares/errorHandler');

function obtenerContextoUsuario(req) {
  const usuario = req.usuario;
  if (!Number.isSafeInteger(usuario?.id) || usuario.id <= 0 || !usuario.rol) {
    throw crearError(401, 'Contexto de autenticación incompleto', 'NO_AUTENTICADO');
  }
  if (!['administrador', 'coordinador', 'cliente', 'tecnico'].includes(usuario.rol)) {
    throw crearError(403, 'Rol no autorizado', 'SIN_PERMISO');
  }
  if (usuario.rol === 'cliente' && (!Number.isSafeInteger(usuario.clienteId) || usuario.clienteId <= 0)) {
    throw crearError(401, 'Perfil de cliente incompleto', 'NO_AUTENTICADO');
  }
  // El servicio también identifica al técnico por su usuario autenticado.
  return usuario;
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
      const { estadoNuevo, estado, estadoId, resolucion, comentario, nota, reabrir } = req.body;
      const estadoDestino = estadoNuevo || estado || estadoId;

      if (!estadoDestino) {
        return res.status(422).json({
          data: null,
          error: { message: 'El campo estadoNuevo (o estado) es obligatorio' },
        });
      }

      let reabrirNormalizado = false;
      if (typeof reabrir === 'boolean') {
        reabrirNormalizado = reabrir;
      } else if (typeof reabrir === 'string') {
        const valorReapertura = reabrir.trim().toLowerCase();
        if (valorReapertura === 'true') reabrirNormalizado = true;
        else if (valorReapertura !== 'false') {
          return res.status(422).json({
            data: null,
            error: { message: 'El campo reabrir debe ser booleano o la cadena "true"/"false"' },
          });
        }
      } else if (reabrir !== undefined) {
        return res.status(422).json({
          data: null,
          error: { message: 'El campo reabrir debe ser booleano o la cadena "true"/"false"' },
        });
      }

      const solicitud = await solicitudService.cambiarEstado(
        req.params.id,
        {
          estadoNuevoNombre: estadoDestino,
          resolucion,
          comentario: comentario || nota,
          reabrir: reabrirNormalizado,
        },
        usuario
      );
      res.status(200).json({ data: solicitud, error: null });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/solicitudes/:id/reabrir — Reapertura autorizada de solicitudes cerradas (I1)
  async reabrir(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const solicitud = await solicitudService.reabrir(req.params.id, req.body, usuario);
      res.status(200).json({ data: solicitud, error: null });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/solicitudes/:id/autorizar-continuidad
  async autorizarContinuidad(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const solicitud = await solicitudService.autorizarContinuidad(req.params.id, req.body, usuario);
      res.status(200).json({ data: solicitud, error: null });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/solicitudes/:id/peticiones-reapertura
  async crearPeticionReapertura(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const peticion = await solicitudService.solicitarReaperturaCliente(req.params.id, req.body, usuario);
      res.status(201).json({ data: peticion, error: null });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/solicitudes/:id/peticiones-reapertura
  async listarPeticionesPorSolicitud(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const peticiones = await solicitudService.listarPeticionesPorSolicitud(req.params.id, usuario);
      res.status(200).json({ data: peticiones, error: null });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/reaperturas/peticiones
  async listarPeticionesGeneral(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const peticiones = await solicitudService.listarPeticionesReapertura(req.query, usuario);
      res.status(200).json({ data: peticiones, error: null });
    } catch (err) {
      next(err);
    }
  },

  // PATCH /api/reaperturas/peticiones/:peticionId/evaluar
  async evaluarPeticion(req, res, next) {
    try {
      const usuario = obtenerContextoUsuario(req);
      const peticion = await solicitudService.evaluarPeticionReapertura(req.params.peticionId, req.body, usuario);
      res.status(200).json({ data: peticion, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = solicitudController;
