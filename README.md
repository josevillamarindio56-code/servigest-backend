# ServiGest Ecuador - Backend

API REST (Node.js + Express + PostgreSQL + Prisma) para la gestión de solicitudes de servicios técnicos.
Proyecto Primer Parcial - Desarrollo de Aplicaciones Web Avanzado - Universidad de Guayaquil.

## Requisitos
- Node.js LTS y npm
- PostgreSQL 14 o superior (o Docker Compose con `docker compose up -d`)
- Git

## Instalación local
```bash
git clone https://github.com/josevillamarindio56-code/servigest-backend.git
cd servigest-backend
npm install
cp .env.example .env      # en Windows CMD: copy .env.example .env
# editar .env con tu contraseña de PostgreSQL en DATABASE_URL
```

## Base de datos y Seeds (Datos de prueba)
1. Crear la base de datos vacía `servigest` (en pgAdmin o `psql -U postgres -c "CREATE DATABASE servigest;"`).
2. Ejecutar migraciones y datos de prueba:
```bash
npx prisma migrate deploy
npm run seed
```

### Cuentas de prueba generadas por el Seed (contraseña para todas: `123456`)
| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@servigest.test` | `123456` |
| Coordinador | `coordinador@servigest.test` | `123456` |
| Técnico | `tecnico@servigest.test` | `123456` |
| Cliente 1 | `cliente@servigest.test` | `123456` |
| Cliente 2 | `cliente2@servigest.test` | `123456` |

## Ejecutar servidor y pruebas
```bash
npm run dev              # Levanta el servidor en http://localhost:3000
npm test                 # Pruebas unitarias (sin necesidad de BD)
npm run test:integration # Pruebas de integración contra PostgreSQL
npm run test:all         # Todas las pruebas (unitarias + integración)
```

## Documentación de la API
Swagger UI disponible en: `http://localhost:3000/api/docs`

## Equipo
| Integrante | Rol | Responsabilidad principal |
|---|---|---|
| José Villamar | I1 | BD, migraciones, seeds, autenticación JWT, recuperación de clave, perfiles y roles |
| Joseph Chicaiza | I2 | Solicitudes, estados, historial inalterable, reglas de negocio y plazos |
| Rubén Garcia | I3 | Frontend React (Vite, Router, AuthContext, vistas por rol) |
| Integrante pendiente | I4 | Catálogos, clientes, sedes, técnicos, asignaciones, notificaciones y dashboard |
