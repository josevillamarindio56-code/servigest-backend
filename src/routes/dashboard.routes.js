// Rutas de Dashboard Gerencial (/api/dashboard/indicadores) (I4 - Jonathan Vergara - Semana 2)
const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboard.controller');
const { verificarToken } = require('../middlewares/auth');

router.get('/indicadores', verificarToken, dashboardController.indicadores);

module.exports = router;
