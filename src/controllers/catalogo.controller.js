// Controlador de Catálogos (I4 - Jonathan Vergara - Semana 1)
const catalogoService = require('../services/catalogo.service');

const catalogoController = {
  // Especialidades
  async listarEspecialidades(req, res, next) {
    try {
      const data = await catalogoService.listarEspecialidades(req.query);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async crearEspecialidad(req, res, next) {
    try {
      const data = await catalogoService.crearEspecialidad(req.body || {});
      res.status(201).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async actualizarEspecialidad(req, res, next) {
    try {
      const data = await catalogoService.actualizarEspecialidad(req.params.id, req.body || {});
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async eliminarEspecialidad(req, res, next) {
    try {
      const data = await catalogoService.eliminarEspecialidad(req.params.id);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },

  // Categorías de servicio
  async listarCategorias(req, res, next) {
    try {
      const data = await catalogoService.listarCategorias(req.query);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async crearCategoria(req, res, next) {
    try {
      const data = await catalogoService.crearCategoria(req.body || {});
      res.status(201).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async actualizarCategoria(req, res, next) {
    try {
      const data = await catalogoService.actualizarCategoria(req.params.id, req.body || {});
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async eliminarCategoria(req, res, next) {
    try {
      const data = await catalogoService.eliminarCategoria(req.params.id);
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },

  // Prioridades y Estados
  async listarPrioridades(req, res, next) {
    try {
      const data = await catalogoService.listarPrioridades();
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async actualizarPrioridad(req, res, next) {
    try {
      const data = await catalogoService.actualizarPrioridad(req.params.id, req.body || {});
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
  async listarEstados(req, res, next) {
    try {
      const data = await catalogoService.listarEstados();
      res.status(200).json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = catalogoController;
