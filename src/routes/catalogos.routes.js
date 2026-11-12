// Rutas de Catálogos: Especialidades, Categorías, Prioridades y Estados (I4 - Jonathan Vergara - Semana 1)
const express = require('express');
const router = express.Router();
const catalogoController = require('../controllers/catalogo.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth');

// Lectura abierta a todo usuario autenticado; escritura solo administrador
router.get('/especialidades', verificarToken, catalogoController.listarEspecialidades);
router.post('/especialidades', verificarToken, requerirRol('administrador'), catalogoController.crearEspecialidad);
router.patch('/especialidades/:id', verificarToken, requerirRol('administrador'), catalogoController.actualizarEspecialidad);
router.delete('/especialidades/:id', verificarToken, requerirRol('administrador'), catalogoController.eliminarEspecialidad);

router.get('/categorias-servicio', verificarToken, catalogoController.listarCategorias);
router.post('/categorias-servicio', verificarToken, requerirRol('administrador'), catalogoController.crearCategoria);
router.patch('/categorias-servicio/:id', verificarToken, requerirRol('administrador'), catalogoController.actualizarCategoria);
router.delete('/categorias-servicio/:id', verificarToken, requerirRol('administrador'), catalogoController.eliminarCategoria);

router.get('/prioridades', verificarToken, catalogoController.listarPrioridades);
router.patch('/prioridades/:id', verificarToken, requerirRol('administrador'), catalogoController.actualizarPrioridad);

router.get('/estados', verificarToken, catalogoController.listarEstados);

module.exports = router;
