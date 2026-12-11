// Rutas del Chat de Ayuda en tiempo real
const express = require('express');
const router = express.Router();
const ayudaController = require('../controllers/ayuda.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth');

router.use(verificarToken);

router.get('/faq', ayudaController.faq);
router.get('/conversaciones', requerirRol('administrador', 'coordinador'), ayudaController.listarConversaciones);
router.get('/mensajes', ayudaController.listarMensajes);
router.post('/mensajes', ayudaController.enviarMensaje);
router.patch('/conversaciones/:usuarioId/leido', ayudaController.marcarLeidos);

module.exports = router;
