// Controlador de Reservas de Servicio e Historial
const reservaService = require('../services/reserva.service');

const reservaController = {
  async listar(req, res, next) {
    try {
      const resultado = await reservaService.listar(req.usuario, req.query || {});
      res.status(200).json({
        data: resultado.items,
        meta: {
          resumen: resultado.resumen,
          paginacion: resultado.paginacion,
          franjas: reservaService.FRANJAS_HORARIAS,
        },
        error: null,
      });
    } catch (err) {
      next(err);
    }
  },

  async crear(req, res, next) {
    try {
      const creada = await reservaService.crear(req.usuario, req.body || {});
      res.status(201).json({ data: creada, error: null });
    } catch (err) {
      next(err);
    }
  },

  async actualizarEstado(req, res, next) {
    try {
      const actualizada = await reservaService.actualizarEstado(req.usuario, req.params.id, req.body || {});
      res.status(200).json({ data: actualizada, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = reservaController;
