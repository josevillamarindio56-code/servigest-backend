# ServiGest Ecuador - Backend

API REST (Node.js + Express + PostgreSQL) para la gestión de solicitudes de servicios técnicos.
Proyecto Primer Parcial - Desarrollo de Aplicaciones Web Avanzado - Universidad de Guayaquil.

## Requisitos
- Node.js LTS y npm
- PostgreSQL 14 o superior
- Git

## Instalación local
```bash
git clone <URL_DEL_REPO_BACKEND>
cd servigest-backend
npm install
cp .env.example .env      # en Windows CMD: copy .env.example .env
# editar .env con tus credenciales de PostgreSQL
```

## Base de datos
1. Crear la base de datos vacía `servigest` (pgAdmin o DBeaver).
2. Ejecutar migraciones y datos de prueba (se documentará aquí el comando exacto cuando esté listo).

## Ejecutar
```bash
npm run dev
```
La API queda en `http://localhost:3000/api`.

## Estructura (arquitectura en capas)
```
src/
  routes/        # definición de rutas
  controllers/   # reciben la petición y responden
  services/      # lógica de negocio y reglas
  repositories/  # acceso a datos
  middlewares/   # auth, roles, errores, validación
  config/        # variables de entorno, conexión BD
  utils/
tests/
docs/            # OpenAPI/Swagger
```

## Documentación de la API
Swagger UI: `http://localhost:3000/api/docs` (pendiente).

## Equipo
| Integrante | Rol | Responsabilidad principal |
|---|---|---|
| José Villamar | I1 | BD, migraciones, seeds, autenticación y roles |
| Joseph Chicaiza | I2 | Solicitudes, estados, historial, reglas de negocio |
| Rubén Garcia | I3 | Frontend React |
| Integrante pendiente | I4 | Catálogos, asignaciones, notificaciones, dashboard |