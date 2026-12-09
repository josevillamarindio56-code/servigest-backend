// Controlador de Técnicos (I4 - Jonathan Vergara - Semana 1)
const tecnicoService = require('../services/tecnico.service');

const tecnicoController = {
  async listar(req, res, next) {
    try {
      const data = await tecnicoService.listar(req.query);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async listarDisponibles(req, res, next) {
    try {
      const data = await tecnicoService.listarDisponibles(req.query);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async obtenerPorId(req, res, next) {
    try {
      const data = await tecnicoService.obtenerPorId(req.params.id, req.usuario);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async crear(req, res, next) {
    try {
      const data = await tecnicoService.crear(req.body || {});
      res.status(201).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async actualizar(req, res, next) {
    try {
      const data = await tecnicoService.actualizar(req.params.id, req.body || {});
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async eliminar(req, res, next) {
    try {
      const data = await tecnicoService.eliminar(req.params.id);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = tecnicoController;
