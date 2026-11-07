# Contrato de la API - ServiGest Ecuador (v1, borrador para confirmar en equipo)

Este documento es el acuerdo entre backend y frontend. Sirve para que el frontend avance con datos simulados mientras el backend se construye, y es la base para escribir la especificación OpenAPI/Swagger en la semana 2.

## 1. Convenciones generales

- **Base URL:** `http://localhost:3000/api`
- **Formato:** JSON (`Content-Type: application/json`). Excepción: adjuntos (`multipart/form-data`).
- **Autenticación:** header `Authorization: Bearer <token JWT>` en todo endpoint excepto los marcados como públicos.
- **Nombres:** rutas en español y minúsculas, campos JSON en `camelCase`, fechas en ISO 8601 UTC (`2026-11-10T15:30:00Z`).
- **Roles:** `administrador`, `coordinador`, `tecnico`, `cliente`.

### Respuesta exitosa
Un recurso:
```json
{ "data": { "id": 12, "codigo": "SOL-2026-0012" } }
```
Una lista paginada:
```json
{
  "data": [ { "id": 12 }, { "id": 13 } ],
  "meta": { "pagina": 1, "limite": 10, "total": 42, "totalPaginas": 5 }
}
```

### Respuesta de error (formato único)
```json
{
  "error": {
    "codigo": "VALIDACION_FALLIDA",
    "mensaje": "Los datos enviados no son válidos.",
    "detalles": [ { "campo": "descripcion", "mensaje": "Es obligatoria" } ]
  }
}
```
`detalles` solo aparece cuando aplica. Los mensajes no deben revelar información sensible (stack traces, SQL, existencia de usuarios).

### Códigos HTTP
| Código | Uso |
|---|---|
| 200 | Consulta o actualización correcta |
| 201 | Recurso creado |
| 202 | Petición aceptada sin revelar resultado (recuperación de contraseña) |
| 204 | Correcto sin contenido (logout, eliminar) |
| 400 | Formato inválido o campos faltantes (`VALIDACION_FALLIDA`) |
| 401 | Sin token, token inválido o expirado (`NO_AUTENTICADO`) |
| 403 | Autenticado pero sin permiso para la acción (`SIN_PERMISO`) |
| 404 | Recurso inexistente, o que el usuario no puede ver (`NO_ENCONTRADO`) |
| 409 | Conflicto: duplicado, borrado con datos relacionados, transición de estado inválida (`CONFLICTO`, `TRANSICION_INVALIDA`) |
| 422 | Regla de negocio incumplida (`RESOLUCION_REQUERIDA`, `CARGA_EXCEDIDA`, `ESPECIALIDAD_NO_COINCIDE`, `TECNICO_NO_DISPONIBLE`) |
| 500 | Error interno (`ERROR_INTERNO`), mensaje genérico |

### Paginación y filtros (listados)
`?pagina=1&limite=10` (límite máximo 100). Los filtros de cada listado se indican en su endpoint.

---

## 2. Autenticación y perfil

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| POST | `/auth/login` | Público | Iniciar sesión |
| POST | `/auth/logout` | Autenticado | Cerrar sesión |
| GET | `/auth/perfil` | Autenticado | Ver mi perfil |
| PATCH | `/auth/perfil` | Autenticado | Editar nombre o contraseña |
| POST | `/auth/recuperar` | Público | Solicitar restablecimiento |
| POST | `/auth/restablecer` | Público | Definir nueva contraseña con token |

**POST /auth/login**
```json
// Request
{ "correo": "ana@empresa.com", "password": "Secreta123" }
// 200
{ "data": { "token": "eyJhbGciOi...", "expiraEn": "2026-11-10T23:30:00Z",
  "usuario": { "id": 3, "nombre": "Ana Mora", "correo": "ana@empresa.com", "rol": "cliente" } } }
```
Error: `401 NO_AUTENTICADO` con mensaje genérico "Credenciales inválidas" (sin indicar si falló el correo o la contraseña).

**POST /auth/recuperar** → siempre `202`, exista o no el correo.
```json
{ "correo": "ana@empresa.com" }
```
**POST /auth/restablecer** → `200`, o `400` si el token es inválido, expiró o ya se usó.
```json
{ "token": "abc123...", "nuevaPassword": "NuevaClave456" }
```
**Logout:** el token es sin estado; el frontend lo descarta. El endpoint existe para auditoría y para una posible lista de tokens revocados.

---

## 3. Usuarios (solo administrador)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/usuarios` | Listado paginado. Filtros: `rol`, `activo`, `q` |
| POST | `/usuarios` | Crear usuario (con perfil de cliente o técnico según el rol) |
| GET | `/usuarios/:id` | Detalle |
| PATCH | `/usuarios/:id` | Editar (nombre, rol, activo) |
| DELETE | `/usuarios/:id` | Desactivar (borrado lógico). `409` si tiene datos relacionados y se pidiera borrado físico |

```json
// POST /usuarios (técnico)
{ "nombre": "Luis Paz", "correo": "luis@servigest.ec", "password": "Temporal123",
  "rol": "tecnico", "tecnico": { "cargaMaxima": 5, "especialidadesIds": [1, 3] } }
```
Nunca se devuelve `passwordHash`.

---

## 4. Clientes, técnicos y catálogos

Escritura (`POST`, `PATCH`, `DELETE`): **administrador**. Lectura (`GET`): administrador y coordinador, salvo donde se indica.

| Recurso | Rutas | Notas |
|---|---|---|
| Clientes | `GET/POST /clientes`, `GET/PATCH/DELETE /clientes/:id` | Validar `identificacion` única (`409`). Un cliente solo ve su propio registro |
| Sedes | `GET/POST /clientes/:id/sedes`, `PATCH/DELETE /sedes/:id` | El cliente ve y crea las suyas |
| Técnicos | `GET/POST /tecnicos`, `GET/PATCH/DELETE /tecnicos/:id` | Incluye especialidades, `disponible` y `cargaMaxima` |
| Técnicos disponibles | `GET /tecnicos/disponibles?especialidadId=1` | Coordinador. Devuelve técnicos aptos con su carga actual |
| Especialidades | `GET/POST /especialidades`, `PATCH/DELETE /especialidades/:id` | `GET` abierto a todo autenticado |
| Categorías | `GET/POST /categorias-servicio`, `PATCH/DELETE /categorias-servicio/:id` | `GET` abierto a todo autenticado |
| Prioridades | `GET /prioridades`, `PATCH /prioridades/:id` | `PATCH` solo para cambiar `plazoHoras` |
| Estados | `GET /estados` | Solo lectura |

Reglas de eliminación: si el registro tiene datos relacionados (por ejemplo, una especialidad con técnicos o categorías), responder `409 CONFLICTO` con un mensaje útil. Para desactivar sin borrar se usa `PATCH` con `"activo": false`.

---

## 5. Solicitudes

### 5.1 Listar: `GET /solicitudes`
Filtros: `pagina`, `limite`, `estado`, `prioridadId`, `categoriaId`, `clienteId`, `tecnicoId`, `desde`, `hasta` (sobre fecha de creación), `porVencer=true`, `vencidas=true`, `q` (código o descripción).

**Visibilidad según rol (la aplica el backend, no el frontend):**
- `cliente`: solo sus solicitudes.
- `tecnico`: solo las asignadas a él.
- `coordinador` y `administrador`: todas.

```json
// 200
{ "data": [ {
    "id": 12, "codigo": "SOL-2026-0012",
    "estado": "asignada", "prioridad": "alta",
    "categoria": "Aire acondicionado", "cliente": "Empresa XYZ", "sede": "Matriz",
    "tecnico": "Luis Paz",
    "fechaLimite": "2026-11-11T09:00:00Z", "vencida": false, "proximaAVencer": true,
    "creadaEn": "2026-11-10T09:00:00Z" } ],
  "meta": { "pagina": 1, "limite": 10, "total": 1, "totalPaginas": 1 } }
```

### 5.2 Registrar: `POST /solicitudes`
Acceso: `cliente` (se toma su cliente del token), `coordinador` y `administrador` (deben enviar `clienteId`).
```json
{ "categoriaId": 2, "sedeId": 5, "prioridadId": 3,
  "descripcion": "El equipo de aire no enfría", "equipoAfectado": "Split sala de servidores" }
```
`201`: la solicitud nace en estado `registrada`, con `codigo` único y `fechaLimite` calculada por el backend según la prioridad. Errores: `400` (campos), `404` (categoría o sede inexistente o de otro cliente), `422`.

### 5.3 Detalle: `GET /solicitudes/:id`
Devuelve la solicitud completa: datos, estado, prioridad, cliente, sede, técnico activo, `resolucion`, `fechaLimite`, adjuntos. Si el usuario no tiene permiso para verla, responder **`404`** (no `403`) para no revelar que existe.

### 5.4 Cambiar estado: `PATCH /solicitudes/:id/estado`
```json
{ "estado": "resuelta", "comentario": "Se reemplazó el compresor", "resolucion": "Compresor reemplazado y equipo probado" }
```
Reglas: `resolucion` es obligatoria para pasar a `resuelta` y `cerrada` (`422 RESOLUCION_REQUERIDA`). Cada cambio válido genera una fila en el historial y una notificación, dentro de una transacción. Transición no permitida: `409 TRANSICION_INVALIDA`.

**Transiciones permitidas (propuesta, confirmar en equipo):**
| Desde | Hacia | Quién |
|---|---|---|
| registrada | aprobada | coordinador, administrador |
| registrada, aprobada | cancelada | dueño de la solicitud (cliente), coordinador, administrador |
| aprobada | asignada | automático al asignar técnico (sección 5.5) |
| asignada | en_proceso | técnico asignado |
| en_proceso | pendiente_informacion | técnico asignado |
| pendiente_informacion | en_proceso | técnico asignado, coordinador |
| en_proceso | resuelta | técnico asignado (exige `resolucion`) |
| resuelta | cerrada | coordinador, administrador |
| resuelta | en_proceso | coordinador, administrador (la solución no fue aceptada) |
| cerrada | en_proceso | **solo reapertura**: coordinador o administrador, con `comentario` obligatorio; queda auditada |
| cancelada | (ninguna) | estado final |

Un técnico solo puede cambiar el estado de solicitudes asignadas a él (`403` en otro caso).

### 5.5 Asignar o reasignar: `POST /solicitudes/:id/asignaciones`
Acceso: `coordinador`, `administrador`.
```json
{ "tecnicoId": 4, "justificacion": "Especialista en climatización con carga baja" }
```
El backend valida: que la solicitud esté en `aprobada`, `asignada`, `en_proceso` o `pendiente_informacion`; que el técnico exista y esté activo y disponible (`422 TECNICO_NO_DISPONIBLE`); que tenga la especialidad de la categoría (`422 ESPECIALIDAD_NO_COINCIDE`); y que no supere su carga máxima (`422 CARGA_EXCEDIDA`). La `justificacion` es obligatoria.
Si ya había una asignación activa, se desactiva y se crea la nueva (reasignación). Si la solicitud estaba `aprobada`, pasa a `asignada`. `201` con la asignación creada.

`GET /solicitudes/:id/asignaciones`: historial de asignaciones de la solicitud.

### 5.6 Historial: `GET /solicitudes/:id/historial`
Solo lectura, ordenado por fecha. Mismas reglas de visibilidad que el detalle.
```json
{ "data": [
  { "id": 1, "estadoAnterior": null, "estadoNuevo": "registrada",
    "usuario": "Ana Mora", "comentario": null, "fecha": "2026-11-10T09:00:00Z" },
  { "id": 2, "estadoAnterior": "registrada", "estadoNuevo": "aprobada",
    "usuario": "Carla Ruiz", "comentario": "Aprobada", "fecha": "2026-11-10T09:20:00Z" } ] }
```

### 5.7 Adjuntos
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/solicitudes/:id/adjuntos` | Subir archivo (`multipart/form-data`, campo `archivo`). Validar tipo y tamaño máximo |
| GET | `/solicitudes/:id/adjuntos` | Listar adjuntos |
| GET | `/adjuntos/:id` | Descargar (misma visibilidad que la solicitud) |

---

## 6. Notificaciones

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/notificaciones` | Las del usuario autenticado. Filtro `leida=false` |
| PATCH | `/notificaciones/:id/leida` | Marcar una como leída |
| PATCH | `/notificaciones/leer-todas` | Marcar todas como leídas |
| GET | `/notificaciones/stream` | **Tiempo real** con Server-Sent Events (SSE) |

Eventos que generan notificación: registro, asignación, cambio de estado, solicitud de información y cierre.

**SSE:** el navegador no permite enviar el header `Authorization` con `EventSource`. Opciones a decidir en equipo: enviar el token por query (`/notificaciones/stream?token=...`, con token de vida corta) o usar la librería `@microsoft/fetch-event-source`. Ejemplo de evento:
```
event: notificacion
data: {"id":88,"tipo":"asignacion","mensaje":"Se te asignó SOL-2026-0012","solicitudId":12}
```
(Si prefieren WebSocket con `socket.io`, este endpoint se reemplaza por un canal; el resto del contrato no cambia.)

---

## 7. Dashboard

`GET /dashboard/indicadores` con filtros opcionales: `desde`, `hasta`, `prioridadId`, `categoriaId`, `tecnicoId`.
Los datos se calculan desde la base de datos y se limitan por rol: administrador y coordinador ven todo; el técnico, solo lo suyo; el cliente, solo lo suyo.

```json
{ "data": {
  "porEstado": [ { "estado": "registrada", "total": 5 }, { "estado": "en_proceso", "total": 9 } ],
  "porPrioridad": [ { "prioridad": "alta", "total": 7 } ],
  "cargaPorTecnico": [ { "tecnicoId": 4, "nombre": "Luis Paz", "activas": 3, "cargaMaxima": 5 } ],
  "tiempoPromedioResolucionHoras": 18.4,
  "cumplimientoPlazos": { "enPlazo": 30, "fueraDePlazo": 6, "porcentaje": 83.3 },
  "proximasAVencer": 4,
  "vencidas": 2,
  "evolucionTemporal": [ { "fecha": "2026-11-08", "creadas": 6, "cerradas": 4 } ]
} }
```

---

## 8. Matriz de permisos (resumen)

| Acción | Admin | Coordinador | Técnico | Cliente |
|---|---|---|---|---|
| Login, perfil, recuperar contraseña | ✔ | ✔ | ✔ | ✔ |
| Gestionar usuarios | ✔ | | | |
| CRUD clientes, técnicos, catálogos | ✔ | lectura | | |
| Registrar solicitud | ✔ | ✔ | | ✔ |
| Ver solicitudes | todas | todas | asignadas | propias |
| Aprobar / cerrar / reabrir | ✔ | ✔ | | |
| Cancelar solicitud | ✔ | ✔ | | propias |
| Asignar / reasignar técnico | ✔ | ✔ | | |
| Cambiar estado (en_proceso, pendiente_info, resuelta) | ✔ | ✔ | asignadas | |
| Dashboard | todo | todo | lo suyo | lo suyo |
| Notificaciones | propias | propias | propias | propias |

## 9. Pendientes de decisión del equipo
1. Tabla de transiciones de estado (sección 5.4).
2. Plazos por prioridad (viven en la tabla `prioridades`).
3. SSE o WebSocket, y cómo autenticar el canal.
4. Tipos de archivo y tamaño máximo para adjuntos.
5. Quién crea las cuentas de cliente: solo el administrador (propuesta) o autorregistro.
