// Rutas de Técnicos (I4 - Jonathan Vergara - Semana 1)
const express = require('express');
const router = express.Router();
const tecnicoController = require('../controllers/tecnico.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth');

router.get('/tecnicos/disponibles', verificarToken, requerirRol('administrador', 'coordinador'), tecnicoController.listarDisponibles);
router.get('/tecnicos', verificarToken, requerirRol('administrador', 'coordinador'), tecnicoController.listar);
router.post('/tecnicos', verificarToken, requerirRol('administrador'), tecnicoController.crear);
router.get('/tecnicos/:id', verificarToken, requerirRol('administrador', 'coordinador', 'tecnico'), tecnicoController.obtenerPorId);
router.patch('/tecnicos/:id', verificarToken, requerirRol('administrador', 'coordinador'), tecnicoController.actualizar);
router.delete('/tecnicos/:id', verificarToken, requerirRol('administrador'), tecnicoController.eliminar);

module.exports = router;
