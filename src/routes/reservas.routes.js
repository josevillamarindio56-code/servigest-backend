// Rutas de Reservas e Historial de Reservas
const express = require('express');
const router = express.Router();
const reservaController = require('../controllers/reserva.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth');

router.use(verificarToken);

router.get('/', reservaController.listar);
router.post('/', requerirRol('administrador', 'coordinador', 'cliente'), reservaController.crear);
router.patch('/:id/estado', reservaController.actualizarEstado);

module.exports = router;
