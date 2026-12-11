const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const swaggerUi = require('swagger-ui-express');

// Cargar variables de entorno
dotenv.config();

const { errorHandler } = require('./src/middlewares/errorHandler');
const saludRoutes = require('./src/routes/salud.routes');
const authRoutes = require('./src/routes/auth.routes');
const usuariosRoutes = require('./src/routes/usuarios.routes');
const catalogosRoutes = require('./src/routes/catalogos.routes');
const clientesRoutes = require('./src/routes/clientes.routes');
const tecnicosRoutes = require('./src/routes/tecnicos.routes');
const solicitudesRoutes = require('./src/routes/solicitudes.routes');
const adjuntosRoutes = require('./src/routes/adjuntos.routes');
const notificacionesRoutes = require('./src/routes/notificaciones.routes');
const dashboardRoutes = require('./src/routes/dashboard.routes');
const reaperturasRoutes = require('./src/routes/reaperturas.routes');
const ayudaRoutes = require('./src/routes/ayuda.routes');
const reservasRoutes = require('./src/routes/reservas.routes');
const openapi = require('./src/docs/openapi');
const { validarConfiguracionJwt } = require('./src/utils/seguridad');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);

// ─── Middlewares globales ───────────────────────────────────────────────────
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes('*') || allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Documentación Swagger/OpenAPI ──────────────────────────────────────────
app.get('/api/docs.json', (req, res) => res.json(openapi));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));

// ─── Rutas de la API (Semana 1 completa: I1, I2, I4) ────────────────────────
app.use('/api/salud', saludRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api', catalogosRoutes);
app.use('/api', clientesRoutes);
app.use('/api', tecnicosRoutes);
app.use('/api/solicitudes', solicitudesRoutes);
app.use('/api', adjuntosRoutes);
app.use('/api/notificaciones', notificacionesRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reaperturas', reaperturasRoutes);
app.use('/api/ayuda', ayudaRoutes);
app.use('/api/reservas', reservasRoutes);

// Ruta base — redirige a /api/salud
app.get('/', (req, res) => {
  res.redirect('/api/salud');
});

// Ruta no encontrada (404)
app.use((req, res) => {
  res.status(404).json({
    data: null,
    error: {
      codigo: 'NO_ENCONTRADO',
      message: `Ruta no encontrada: ${req.method} ${req.url}`,
      mensaje: `Ruta no encontrada: ${req.method} ${req.url}`,
    },
  });
});

// ─── Manejo centralizado de errores ────────────────────────────────────────
app.use(errorHandler);

// ─── Iniciar servidor (solo si se ejecuta directamente, no al importarlo en pruebas) ──
if (require.main === module) {
  try {
    validarConfiguracionJwt();
  } catch (err) {
    console.error(`[ERROR CRÍTICO] ${err.message}`);
    process.exit(1);
  }
  app.listen(PORT, () => {
    console.log(`[OK] ServiGest Backend corriendo en http://localhost:${PORT}`);
    console.log(`[INFO] Entorno: ${process.env.NODE_ENV || 'development'}`);
    console.log(`[INFO] Health check: http://localhost:${PORT}/api/salud`);
    console.log(`[INFO] Swagger: http://localhost:${PORT}/api/docs`);
  });
}

module.exports = app;
