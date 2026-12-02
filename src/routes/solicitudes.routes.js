// Rutas de Solicitudes, Reapertura, Asignaciones y Adjuntos
// (I2 - Joseph Chicaiza, I1 - José Villamar, I4 - Jonathan Vergara)
const express = require('express');
const router = express.Router();
const solicitudController = require('../controllers/solicitud.controller');
const asignacionController = require('../controllers/asignacion.controller');
const adjuntoController = require('../controllers/adjunto.controller');
const { verificarToken } = require('../middlewares/auth');

// POST   /api/solicitudes                   — Registrar nueva solicitud
router.post('/', verificarToken, solicitudController.crear);

// GET    /api/solicitudes                   — Listar (paginado + filtros)
router.get('/', verificarToken, solicitudController.listar);

// GET    /api/solicitudes/:id               — Detalle de solicitud
router.get('/:id', verificarToken, solicitudController.obtenerPorId);

// GET    /api/solicitudes/:id/historial     — Historial inalterable
router.get('/:id/historial', verificarToken, solicitudController.obtenerHistorial);

// PATCH  /api/solicitudes/:id/estado        — Cambiar estado con reglas
router.patch('/:id/estado', verificarToken, solicitudController.cambiarEstado);

// POST   /api/solicitudes/:id/reabrir       — Reapertura autorizada de solicitud cerrada (I1)
router.post('/:id/reabrir', verificarToken, solicitudController.reabrir);

// POST   /api/solicitudes/:id/autorizar-continuidad — Autorizar continuidad de solicitud vencida SLA
router.post('/:id/autorizar-continuidad', verificarToken, solicitudController.autorizarContinuidad);

// POST   /api/solicitudes/:id/peticiones-reapertura — Petición formal de reapertura por Cliente
router.post('/:id/peticiones-reapertura', verificarToken, solicitudController.crearPeticionReapertura);

// GET    /api/solicitudes/:id/peticiones-reapertura — Listar peticiones de reapertura de la solicitud
router.get('/:id/peticiones-reapertura', verificarToken, solicitudController.listarPeticionesPorSolicitud);

// POST   /api/solicitudes/:id/asignaciones  — Asignar o reasignar técnico con justificación (I4)
router.post('/:id/asignaciones', verificarToken, asignacionController.asignar);

// GET    /api/solicitudes/:id/asignaciones  — Historial de asignaciones de la solicitud (I4)
router.get('/:id/asignaciones', verificarToken, asignacionController.listar);

// POST   /api/solicitudes/:id/adjuntos      — Subir archivo adjunto (I1)
router.post('/:id/adjuntos', verificarToken, adjuntoController.subir);

// GET    /api/solicitudes/:id/adjuntos      — Listar archivos adjuntos de la solicitud (I1)
router.get('/:id/adjuntos', verificarToken, adjuntoController.listarPorSolicitud);

module.exports = router;
