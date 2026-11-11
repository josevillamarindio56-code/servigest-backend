const express = require('express');
const router = express.Router();

// GET /api/salud — Ruta de prueba para verificar que el servidor está corriendo
router.get('/', (req, res) => {
  res.status(200).json({
    data: {
      status: 'ok',
      mensaje: 'ServiGest Backend funcionando correctamente',
      timestamp: new Date().toISOString(),
      entorno: process.env.NODE_ENV || 'development',
    },
    error: null,
  });
});

module.exports = router;
