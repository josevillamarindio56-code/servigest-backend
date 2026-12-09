// Rutas de Notificaciones y SSE en Tiempo Real (I4 - Jonathan Vergara - Semana 2)
const express = require('express');
const router = express.Router();
const notificacionController = require('../controllers/notificacion.controller');
const { verificarToken, verificarTokenSSE } = require('../middlewares/auth');

// Solo el canal EventSource (SSE) admite token por query string además de Bearer
router.get('/stream', verificarTokenSSE, notificacionController.stream);

// Rutas REST estándar: exigen Authorization: Bearer <JWT>
router.get('/', verificarToken, notificacionController.listar);
router.patch('/leer-todas', verificarToken, notificacionController.marcarTodasLeidas);
router.patch('/:id/leida', verificarToken, notificacionController.marcarLeida);
router.patch('/:id/leer', verificarToken, notificacionController.marcarLeida);

module.exports = router;
