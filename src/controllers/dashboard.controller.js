// Controlador de Dashboard Gerencial (I4 - Jonathan Vergara - Semana 2)
const dashboardService = require('../services/dashboard.service');

const dashboardController = {
  async indicadores(req, res, next) {
    try {
      const data = await dashboardService.obtenerIndicadores(req.query, req.usuario);
      return res.json({ data, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = dashboardController;
