// Rutas de Descarga de Adjuntos (/api/adjuntos/:id) (I1 - José Villamar - Semana 2)
const express = require('express');
const router = express.Router();
const adjuntoController = require('../controllers/adjunto.controller');
const { verificarToken } = require('../middlewares/auth');

router.get('/adjuntos/:id', verificarToken, adjuntoController.descargar);

module.exports = router;
