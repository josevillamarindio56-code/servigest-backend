// Controlador de Notificaciones y Stream SSE (I4 - Jonathan Vergara - Semana 2)
const notificacionService = require('../services/notificacion.service');

const notificacionController = {
  async listar(req, res, next) {
    try {
      const resultado = await notificacionService.listarPorUsuario(req.usuario.id, req.query);
      return res.json({
        data: resultado.items,
        meta: { noLeidas: resultado.noLeidas, total: resultado.items.length },
        error: null,
      });
    } catch (err) {
      next(err);
    }
  },

  async marcarLeida(req, res, next) {
    try {
      const notif = await notificacionService.marcarLeida(req.params.id, req.usuario.id);
      return res.json({ data: notif, error: null });
    } catch (err) {
      next(err);
    }
  },

  async marcarTodasLeidas(req, res, next) {
    try {
      const resultado = await notificacionService.marcarTodasLeidas(req.usuario.id);
      return res.json({ data: resultado, error: null });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/notificaciones/stream — Canal Server-Sent Events (SSE)
  async stream(req, res) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const usuarioId = req.usuario.id;
    notificacionService.registrarClienteSSE(usuarioId, res);

    res.write(`event: conectado\ndata: ${JSON.stringify({ usuarioId, conectadoEn: new Date().toISOString() })}\n\n`);

    // Si es una petición de prueba o con ?once=true, cerramos luego del evento inicial
    if (req.query.once === 'true' || process.env.NODE_ENV === 'test') {
      return res.end();
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (_) {
        clearInterval(heartbeat);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
    });
  },
};

module.exports = notificacionController;
