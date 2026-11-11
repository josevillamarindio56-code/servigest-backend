// Controlador de Usuarios (I1 - José Villamar)
const usuarioService = require('../services/usuario.service');

const usuarioController = {
  async listar(req, res, next) {
    try {
      const resultado = await usuarioService.listar(req.query);
      res.status(200).json({ data: resultado, error: null });
    } catch (err) {
      next(err);
    }
  },

  async obtenerPorId(req, res, next) {
    try {
      const usuario = await usuarioService.obtenerPorId(req.params.id);
      res.status(200).json({ data: usuario, error: null });
    } catch (err) {
      next(err);
    }
  },

  async crear(req, res, next) {
    try {
      const usuario = await usuarioService.crear(req.body || {});
      res.status(201).json({ data: usuario, error: null });
    } catch (err) {
      next(err);
    }
  },

  async actualizar(req, res, next) {
    try {
      const usuario = await usuarioService.actualizar(req.params.id, req.body || {});
      res.status(200).json({ data: usuario, error: null });
    } catch (err) {
      next(err);
    }
  },

  async desactivar(req, res, next) {
    try {
      const usuario = await usuarioService.desactivar(req.params.id);
      res.status(200).json({ data: usuario, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = usuarioController;
