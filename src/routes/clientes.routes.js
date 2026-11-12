// Rutas de Clientes y Sedes (I4 - Jonathan Vergara - Semana 1)
const express = require('express');
const router = express.Router();
const clienteController = require('../controllers/cliente.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth');

router.get('/clientes', verificarToken, requerirRol('administrador', 'coordinador', 'cliente'), clienteController.listar);
router.post('/clientes', verificarToken, requerirRol('administrador'), clienteController.crear);
router.get('/clientes/:id', verificarToken, requerirRol('administrador', 'coordinador', 'cliente'), clienteController.obtenerPorId);
router.patch('/clientes/:id', verificarToken, requerirRol('administrador'), clienteController.actualizar);
router.delete('/clientes/:id', verificarToken, requerirRol('administrador'), clienteController.eliminar);

router.get('/clientes/:id/sedes', verificarToken, requerirRol('administrador', 'coordinador', 'cliente'), clienteController.listarSedes);
router.post('/clientes/:id/sedes', verificarToken, requerirRol('administrador', 'cliente'), clienteController.crearSede);
router.patch('/sedes/:id', verificarToken, requerirRol('administrador', 'cliente'), clienteController.actualizarSede);
router.delete('/sedes/:id', verificarToken, requerirRol('administrador'), clienteController.eliminarSede);

module.exports = router;
