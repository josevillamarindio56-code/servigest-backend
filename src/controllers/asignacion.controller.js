// Controlador de Asignaciones de Técnicos (I4 - Jonathan Vergara - Semana 2)
const asignacionService = require('../services/asignacion.service');

const asignacionController = {
  async asignar(req, res, next) {
    try {
      const asignacion = await asignacionService.asignarTecnico(req.params.id, req.body, req.usuario);
      return res.status(201).json({ data: asignacion, error: null });
    } catch (err) {
      next(err);
    }
  },

  async listar(req, res, next) {
    try {
      const asignaciones = await asignacionService.listarPorSolicitud(req.params.id, req.usuario);
      return res.json({ data: asignaciones, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = asignacionController;
