// Rutas de Usuarios - Solo Administrador (I1 - José Villamar)
const express = require('express');
const router = express.Router();
const usuarioController = require('../controllers/usuario.controller');
const { verificarToken, requerirRol } = require('../middlewares/auth');

router.use(verificarToken, requerirRol('administrador'));

router.get('/', usuarioController.listar);
router.post('/', usuarioController.crear);
router.get('/:id', usuarioController.obtenerPorId);
router.patch('/:id', usuarioController.actualizar);
router.delete('/:id', usuarioController.desactivar);

module.exports = router;
