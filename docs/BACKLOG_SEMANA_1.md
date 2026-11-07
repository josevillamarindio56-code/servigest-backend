# Backlog Semana 1

Estados: [ ] por hacer, [~] en curso, [x] hecho

## Día 1: Arranque (todos)
- [ ] Repartir roles I1-I4
- [ ] Crear repos y ramas main/develop, invitar al equipo
- [ ] Verificar node, npm, git, psql
- [ ] Acordar decisiones técnicas (docs/DECISIONES_TECNICAS.md)
- [ ] Lluvia de ideas de entidades (docs/ENTIDADES_BORRADOR.md)

## Día 2: Diseño (todos)
- [ ] Diagrama lógico de BD (dbdiagram.io)
- [ ] Diagrama de arquitectura en capas (draw.io)
- [ ] Contrato de la API (rutas, JSON, códigos HTTP)
- [ ] Backlog detallado en GitHub Projects

## Día 3: Cimientos
- [ ] I1: migraciones y scripts de BD (tablas, claves, restricciones, índices)
- [ ] I2: estructura del backend en capas, .env, manejo centralizado de errores
- [ ] I3: proyecto React + Vite, estructura, Router, layout responsivo
- [ ] I4: CRUD de especialidades y categorías

## Día 4: Seguridad
- [ ] I1: seeds, login con bcrypt + JWT, middleware de roles
- [ ] I2: POST y GET /api/solicitudes
- [ ] I3: login, AuthContext, rutas protegidas por rol
- [ ] I4: CRUD de clientes y técnicos con validación de duplicados

## Día 5: Solicitudes
- [ ] I1: recuperación de contraseña y perfiles
- [ ] I2: GET /api/solicitudes/:id, paginación, filtros, historial
- [ ] I3: maquetas de vistas por rol
- [ ] I4: integridad referencial y restricciones de borrado

## Día 6: Integración
- [ ] Conectar login del front con el back real y probar los 4 roles
- [ ] Pruebas manuales en Postman
- [ ] Unificar formato de respuestas y errores

## Día 7: Cierre
- [ ] Merge a develop con revisión cruzada de PR
- [ ] Demo: login por roles, CRUD de catálogos, listado de solicitudes
- [ ] Revisión con el docente
- [ ] Ajustar backlog de la semana 2
