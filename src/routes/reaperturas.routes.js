// Rutas de Bandeja y Evaluación de Peticiones de Reapertura (Admin / Coordinador)
const express = require('express');
const router = express.Router();
const solicitudController = require('../controllers/solicitud.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth');

router.use(verificarToken, requerirRol('administrador', 'coordinador'));

router.get('/peticiones', solicitudController.listarPeticionesGeneral);
router.patch('/peticiones/:peticionId/evaluar', solicitudController.evaluarPeticion);

module.exports = router;
