// Rutas de Bandeja y Evaluación de Peticiones de Reapertura (Admin / Coordinador)
const express = require('express');
const router = express.Router();
const solicitudController = require('../controllers/solicitud.controller');
const { verificarToken } = require('../middlewares/auth');

router.get('/peticiones', verificarToken, solicitudController.listarPeticionesGeneral);
router.patch('/peticiones/:peticionId/evaluar', verificarToken, solicitudController.evaluarPeticion);

module.exports = router;
