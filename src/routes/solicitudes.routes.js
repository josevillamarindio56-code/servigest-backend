const express = require('express');
const router = express.Router();
const solicitudController = require('../controllers/solicitud.controller');
const { verificarToken } = require('../middlewares/auth');

// POST   /api/solicitudes        — Registrar nueva solicitud
router.post('/', verificarToken, solicitudController.crear);

// GET    /api/solicitudes        — Listar (paginado + filtros)
router.get('/', verificarToken, solicitudController.listar);

// GET    /api/solicitudes/:id    — Detalle de solicitud
router.get('/:id', verificarToken, solicitudController.obtenerPorId);

// GET    /api/solicitudes/:id/historial — Historial inalterable
router.get('/:id/historial', verificarToken, solicitudController.obtenerHistorial);

// PATCH  /api/solicitudes/:id/estado — Cambiar estado con reglas
router.patch('/:id/estado', verificarToken, solicitudController.cambiarEstado);

module.exports = router;
