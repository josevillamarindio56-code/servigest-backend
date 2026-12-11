// Rutas de Autenticación y Perfil (I1 - José Villamar)
const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { verificarToken } = require('../middlewares/auth');

router.post('/login', authController.login);
router.post('/registro', authController.registro);
router.post('/logout', verificarToken, authController.logout);
router.get('/perfil', verificarToken, authController.perfil);
router.patch('/perfil', verificarToken, authController.actualizarPerfil);
router.post('/recuperar', authController.recuperar);
router.post('/restablecer', authController.restablecer);

module.exports = router;
