// Controlador del Chat de Ayuda en tiempo real
const ayudaService = require('../services/ayuda.service');

const ayudaController = {
  faq(req, res) {
    res.status(200).json({ data: ayudaService.obtenerFaq(), error: null });
  },

  async listarConversaciones(req, res, next) {
    try {
      const items = await ayudaService.listarConversaciones(req.usuario);
      res.status(200).json({ data: items, error: null });
    } catch (err) {
      next(err);
    }
  },

  async listarMensajes(req, res, next) {
    try {
      const resultado = await ayudaService.listarMensajes(req.usuario, req.query || {});
      res.status(200).json({
        data: resultado.items,
        meta: { usuarioId: resultado.usuarioId, noLeidos: resultado.noLeidos },
        error: null,
      });
    } catch (err) {
      next(err);
    }
  },

  async enviarMensaje(req, res, next) {
    try {
      const mensaje = await ayudaService.enviarMensaje(req.usuario, req.body || {});
      res.status(201).json({ data: mensaje, error: null });
    } catch (err) {
      next(err);
    }
  },

  async marcarLeidos(req, res, next) {
    try {
      const resData = await ayudaService.marcarLeidos(req.usuario, req.params.usuarioId);
      res.status(200).json({ data: resData, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = ayudaController;
