# Decisiones técnicas (confirmar en equipo el Día 1)

| Tema | Decisión propuesta | Justificación |
|---|---|---|
| Base de datos | PostgreSQL | Opción permitida por el proyecto; buen soporte de restricciones e índices |
| Backend | Node.js + Express | Simple, rápido de montar, permitido por el documento |
| Acceso a datos | Prisma (alternativa: `pg` + SQL) | Migraciones reproducibles y menos código repetitivo |
| Frontend | React + Vite | Componentes funcionales y Hooks, arranque rápido |
| Rutas front | React Router | Rutas protegidas por rol |
| Cliente HTTP | axios | Interceptores para el token |
| Autenticación | JWT + bcrypt | Hash seguro de contraseñas y autorización por roles |
| Tiempo real | WebSocket (socket.io) o SSE | Requisito de notificaciones dinámicas |
| Documentación API | OpenAPI/Swagger | Entregable obligatorio |
| Pruebas | Jest + Supertest (back), Vitest/RTL (front), Cypress o Playwright (E2E) | Cubre unitarias, integración y flujos |
| Idioma del código | Español en rutas y tablas del dominio | Coincide con los contratos del documento |
| Docker | Opcional (extra de semana 3) | No es requisito; PostgreSQL local es suficiente |

Registrar aquí cualquier cambio futuro con fecha y motivo (trazabilidad de decisiones).
