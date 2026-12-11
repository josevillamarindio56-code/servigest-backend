// Controlador de Autenticación y Perfil (I1 - José Villamar)
const authService = require('../services/auth.service');

const authController = {
  // POST /api/auth/registro
  async registro(req, res, next) {
    try {
      const resultado = await authService.registrarCliente(req.body || {});
      res.status(201).json({ data: resultado, error: null });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/auth/login
  async login(req, res, next) {
    try {
      const resultado = await authService.login(req.body || {});
      res.status(200).json({ data: resultado, error: null });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/auth/logout
  async logout(req, res, next) {
    try {
      res.status(200).json({
        data: { mensaje: 'Sesión cerrada correctamente' },
        error: null,
      });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/auth/perfil
  async perfil(req, res, next) {
    try {
      const usuario = await authService.obtenerPerfil(req.usuario.id);
      res.status(200).json({ data: usuario, error: null });
    } catch (err) {
      next(err);
    }
  },

  // PATCH /api/auth/perfil
  async actualizarPerfil(req, res, next) {
    try {
      const usuario = await authService.actualizarPerfil(req.usuario.id, req.body || {});
      res.status(200).json({ data: usuario, error: null });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/auth/recuperar
  async recuperar(req, res, next) {
    try {
      const resultado = await authService.solicitarRecuperacion(req.body || {});
      res.status(202).json({ data: resultado, error: null });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/auth/restablecer
  async restablecer(req, res, next) {
    try {
      const resultado = await authService.restablecerPassword(req.body || {});
      res.status(200).json({ data: resultado, error: null });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = authController;
