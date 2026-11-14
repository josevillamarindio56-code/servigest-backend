// Rutas de Notificaciones y SSE en Tiempo Real (I4 - Jonathan Vergara - Semana 2)
const express = require('express');
const router = express.Router();
const notificacionController = require('../controllers/notificacion.controller');
const { verificarToken } = require('../middlewares/auth');

router.use(verificarToken);

router.get('/', notificacionController.listar);
router.get('/stream', notificacionController.stream);
router.patch('/leer-todas', notificacionController.marcarTodasLeidas);
router.patch('/:id/leida', notificacionController.marcarLeida);
router.patch('/:id/leer', notificacionController.marcarLeida);

module.exports = router;
