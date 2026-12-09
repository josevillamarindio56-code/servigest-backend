// Controlador de Clientes y Sedes (I4 - Jonathan Vergara - Semana 1)
const clienteService = require('../services/cliente.service');

const clienteController = {
  async listar(req, res, next) {
    try {
      const data = await clienteService.listar(req.query, req.usuario);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async obtenerPorId(req, res, next) {
    try {
      const data = await clienteService.obtenerPorId(req.params.id, req.usuario);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async crear(req, res, next) {
    try {
      const data = await clienteService.crear(req.body || {});
      res.status(201).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async actualizar(req, res, next) {
    try {
      const data = await clienteService.actualizar(req.params.id, req.body || {});
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async eliminar(req, res, next) {
    try {
      const data = await clienteService.eliminar(req.params.id);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },

  // Sedes
  async listarSedes(req, res, next) {
    try {
      const data = await clienteService.listarSedes(req.params.id, req.usuario);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async crearSede(req, res, next) {
    try {
      const data = await clienteService.crearSede(req.params.id, req.body || {}, req.usuario);
      res.status(201).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async actualizarSede(req, res, next) {
    try {
      const data = await clienteService.actualizarSede(req.params.id, req.body || {}, req.usuario);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async eliminarSede(req, res, next) {
    try {
      const data = await clienteService.eliminarSede(req.params.id);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = clienteController;
