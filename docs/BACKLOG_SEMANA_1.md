# Backlog Semana 1

Estados: [ ] por hacer, [~] en curso, [x] hecho

## Equipo del Proyecto
| Rol | Integrante | Responsabilidad principal |
|---|---|---|
| I1 | José Villamar | Base de datos, migraciones, seeds, autenticación JWT y roles |
| I2 | Joseph Chicaiza | Estructura del backend, solicitudes, estados, historial y reglas de negocio |
| I3 | Rubén García | Frontend React (rutas protegidas, formularios, vistas por rol) |
| I4 | Jonathan Vergara | Catálogos, clientes, sedes, técnicos, asignaciones, notificaciones y dashboard |

## Día 1: Arranque (todos)
- [x] Repartir roles I1-I4
- [x] Crear repos y ramas main/develop, invitar al equipo
- [x] Verificar node, npm, git, psql
- [x] Acordar decisiones técnicas (docs/DECISIONES_TECNICAS.md)
- [x] Lluvia de ideas de entidades (docs/ENTIDADES_BORRADOR.md)

## Día 2: Diseño (todos)
- [x] Diagrama lógico de BD (dbdiagram.io)
- [x] Diagrama de arquitectura en capas (draw.io)
- [x] Contrato de la API (rutas, JSON, códigos HTTP)
- [x] Backlog detallado en GitHub Projects

## Día 3: Cimientos
- [x] I1: migraciones y scripts de BD (tablas, claves, restricciones, índices)
- [x] I2: estructura del backend en capas, .env, manejo centralizado de errores
- [x] I3: proyecto React + Vite, estructura, Router, layout responsivo
- [x] I4: CRUD de especialidades y categorías + Docker Compose

## Día 4: Seguridad
- [x] I1: seeds con bcrypt, login con bcrypt + JWT, middleware de roles
- [x] I2: POST y GET /api/solicitudes
- [x] I3: login, AuthContext, rutas protegidas por rol
- [x] I4: CRUD de clientes y técnicos con validación de duplicados

## Día 5: Solicitudes
- [x] I1: recuperación de contraseña, perfiles y gestión de usuarios
- [x] I2: GET /api/solicitudes/:id, paginación, filtros, historial
- [x] I3: maquetas y vistas conectadas por rol
- [x] I4: integridad referencial y restricciones de borrado

## Día 6: Integración
- [x] Conectar login del front con el back real y probar los 4 roles
- [x] Pruebas manuales y automatizadas (Unitarias + Integración + Smoke Test)
- [x] Unificar formato de respuestas y errores

## Día 7: Cierre
- [x] Merge a develop con revisión cruzada de PR
- [x] Demo: login por roles, CRUD de catálogos, listado de solicitudes
- [ ] Revisión con el docente
- [ ] Ajustar backlog de la semana 2

