# Módulo I2 – Gestión de Solicitudes

> **Alcance:** descripción estática del comportamiento encontrado en el backend ServiGest. “Implementado” significa que existe lógica en el código; no implica que haya sido comprobada en una ejecución en vivo. Las pruebas declaradas y los resultados históricos se identifican por separado. Las matrices de este documento describen la implementación de la matriz que el equipo comunicó como aprobada; los asuntos que discrepan de la documentación siguen marcados como pendientes de confirmación.

## 1. Introducción y objetivo

El módulo I2 administra solicitudes de servicio técnico: creación, consulta, filtros, transiciones de estado, cálculo de plazos y consulta del historial. Coordina persistencia mediante repositorios Prisma y genera notificaciones después de confirmar las transacciones de creación y cambio de estado.

La ruta base de sus endpoints es `/api/solicitudes`. El router también registra operaciones de reapertura (I1), asignaciones (I4) y adjuntos (I1); esas operaciones se distinguen de los endpoints propios de I2 en este documento.

## 2. Responsabilidades de I2

- Registrar solicitudes y su estado inicial.
- Consultar solicitudes e historial, respetando la visibilidad por rol.
- Validar parámetros de listado y construir filtros.
- Aplicar transiciones autorizadas y las reglas asociadas.
- Calcular fecha límite e indicadores de SLA a partir del plazo de la prioridad.
- Registrar en historial la creación y los cambios de estado.
- Detectar cambios concurrentes de estado y rechazar transiciones obsoletas.
- Solicitar notificaciones después de las operaciones transaccionales.

La reapertura está implementada en el servicio compartido, pero el código la identifica como responsabilidad de I1. Asignaciones corresponden a I4 y adjuntos a I1.

## 3. Arquitectura por capas

El flujo normal es:

`solicitudes.routes.js → solicitud.controller.js → solicitud.service.js → repositorios → Prisma/PostgreSQL`

- **Routes:** asocian método y URL con el controlador y requieren autenticación.
- **Controller:** obtiene el usuario de la petición, extrae parámetros/cuerpo y forma la respuesta HTTP.
- **Service:** aplica validaciones, permisos, reglas de negocio y coordina transacciones e integraciones.
- **Repositories:** encapsulan consultas y escrituras de Prisma.
- **Prisma/PostgreSQL:** persistencia. El esquema Prisma y las migraciones pertenecen a la capa de datos.

El servicio todavía importa Prisma directamente para el flujo de reapertura de I1; la creación y el cambio ordinario de estado utilizan el repositorio de solicitudes y el de historial.

## 4. Archivos principales

| Archivo | Responsabilidad |
|---|---|
| `src/routes/solicitudes.routes.js` | Define las rutas de solicitudes, reapertura, asignaciones y adjuntos; aplica `verificarToken`. |
| `src/controllers/solicitud.controller.js` | Adapta solicitudes HTTP a llamadas del servicio y devuelve respuestas JSON. |
| `src/services/solicitud.service.js` | Validación de entrada, permisos, filtros, transiciones, SLA, transacciones y notificaciones. |
| `src/repositories/solicitud.repository.js` | Consultas de solicitudes, referencias usadas al crear, paginación y actualización condicional. Acepta cliente transaccional `tx` en las operaciones correspondientes. |
| `src/repositories/historial.repository.js` | Inserta y consulta registros de historial. La creación acepta `tx`. |
| `src/middlewares/auth.js` | Verifica el token y construye el contexto autenticado; contiene además un mecanismo de simulación de usuario para entornos no productivos. |
| `src/middlewares/errorHandler.js` | Convierte errores en respuestas con forma común `{ data, error }`. |
| `src/services/notificacion.service.js` | Crea notificaciones para destinatarios asociados a una solicitud. |
| `tests/unit/solicitud.service.test.js` | Pruebas unitarias del servicio con dependencias simuladas. |
| `tests/integration/solicitudes.test.js` | Pruebas HTTP y de persistencia que usan el backend y PostgreSQL. |
| `prisma/migrations/20261111194307_init/migration.sql` | Incluye el trigger de base de datos que bloquea modificaciones del historial. |

## 5. Integraciones

- **Autenticación:** todas las rutas del router usan `verificarToken`. La autorización específica se aplica principalmente en el servicio. El middleware admite Bearer token y, fuera de producción, contempla cabeceras de simulación.
- **Asignaciones (I4):** el técnico solo lista, consulta o cambia estado de solicitudes con asignación activa; para el cambio de estado se comprueba la asignación del técnico autenticado. El router también conecta endpoints de asignación al controlador de I4.
- **Notificaciones:** la creación y el cambio de estado notifican después de terminar la transacción. Un fallo de notificación, por tanto, ocurre después de que la operación principal ya se haya confirmado.
- **Historial:** la creación inicial y las transiciones ordinarias insertan el historial con el mismo `tx` que la modificación de solicitud. La consulta verifica primero el acceso a la solicitud.
- **Adjuntos (I1):** el router conecta endpoints de adjuntos; su procesamiento corresponde al controlador/servicio de I1.

## 6. Endpoints propios de I2

Todos requieren autenticación por `verificarToken`. Las restricciones por rol indicadas son las comprobadas en los servicios.

| Método | Ruta | Descripción | Roles y restricciones implementadas | Éxito |
|---|---|---|---|---:|
| `POST` | `/api/solicitudes` | Registrar una solicitud y su estado inicial. | Administrador y coordinador pueden indicar cualquier cliente. Cliente solo puede crear para su cliente asociado. Técnico y roles no autorizados reciben rechazo. | `201` |
| `GET` | `/api/solicitudes` | Listar con paginación y filtros. | Cliente queda limitado a su `clienteId`; técnico, a sus asignaciones activas. Administrador/coordinador consultan sin esos filtros de propiedad. | `200` |
| `GET` | `/api/solicitudes/:id` | Consultar detalle y plazo calculado. | Cliente solo consulta solicitud propia; técnico requiere asignación activa. | `200` |
| `GET` | `/api/solicitudes/:id/historial` | Consultar historial cronológico. | Primero aplica la visibilidad de la solicitud. | `200` |
| `PATCH` | `/api/solicitudes/:id/estado` | Cambiar estado según transición y rol. | Administrador/coordinador: transiciones generales válidas. Técnico: solo las cinco transiciones de la matriz técnica y con asignación activa. Cliente no cambia estados. | `200` |

Las rutas no declaran middleware de rol por separado; la matriz anterior se aplica en los servicios. Las rutas que siguen están en el mismo router, pero **no son endpoints propios de I2**:

| Método | Ruta | Responsabilidad indicada por el código |
|---|---|---|
| `POST` | `/api/solicitudes/:id/reabrir` | Reapertura, I1 |
| `POST` | `/api/solicitudes/:id/asignaciones` | Asignar/reasignar técnico, I4 |
| `GET` | `/api/solicitudes/:id/asignaciones` | Consultar asignaciones, I4 |
| `POST` | `/api/solicitudes/:id/adjuntos` | Subir adjunto, I1 |
| `GET` | `/api/solicitudes/:id/adjuntos` | Listar adjuntos, I1 |

Existe además una ruta de descarga `GET /api/adjuntos/:id` fuera del router de solicitudes, perteneciente al flujo de adjuntos.

## 7. Reglas de autorización por rol

| Acción | Administrador | Coordinador | Técnico | Cliente |
|---|---|---|---|---|
| Crear solicitud | Sí; cualquier cliente indicado | Sí; cualquier cliente indicado | No | Sí; solo cliente asociado al usuario autenticado |
| Listar | General | General | Solo solicitudes con asignación activa propia | Solo solicitudes del cliente autenticado |
| Ver detalle/historial | Sí | Sí | Solo solicitud con asignación activa propia | Solo solicitud propia |
| Cambiar estado | Transiciones generales válidas | Transiciones generales válidas | Solo transiciones técnicas autorizadas y con asignación activa | No |
| Reabrir por endpoint separado | Sí, con solicitud cerrada y comentario/motivo obligatorio | Sí, con solicitud cerrada y comentario/motivo obligatorio | No | No |

La matriz no describe permisos de asignación ni adjuntos, que están a cargo de I4 e I1. El servicio de consulta no contiene una lista de denegación explícita para cualquier rol desconocido; se recomienda revisar la política de roles válidos en coordinación con autenticación antes de ampliar roles.

## 8. Matriz completa de transiciones implementadas

En la tabla, “técnico” significa técnico con asignación activa a esa solicitud. La matriz de abajo corresponde al cambio ordinario de estado; la reapertura es un flujo separado.

| Estado actual | Estado destino | Administrador | Coordinador | Técnico asignado |
|---|---|---:|---:|---:|
| `registrada` | `aprobada` | Sí | Sí | No |
| `registrada` | `asignada` | Sí | Sí | No |
| `registrada` | `cancelada` | Sí | Sí | No |
| `aprobada` | `asignada` | Sí | Sí | No |
| `aprobada` | `cancelada` | Sí | Sí | No |
| `asignada` | `en_proceso` | Sí | Sí | Sí |
| `asignada` | `pendiente_informacion` | Sí | Sí | Sí |
| `asignada` | `cancelada` | Sí | Sí | No |
| `en_proceso` | `pendiente_informacion` | Sí | Sí | Sí |
| `en_proceso` | `resuelta` | Sí | Sí | Sí |
| `en_proceso` | `cancelada` | Sí | Sí | No |
| `pendiente_informacion` | `en_proceso` | Sí | Sí | Sí |
| `pendiente_informacion` | `cancelada` | Sí | Sí | No |
| `resuelta` | `cerrada` | Sí | Sí | No |
| `resuelta` | `en_proceso` | Sí | Sí | No |
| `cerrada` | Transición ordinaria | No | No | No |
| `cancelada` | Transición ordinaria | No | No | No |

**Reapertura separada:** el endpoint de I1 permite a administrador/coordinador reabrir solo una solicitud cerrada, exige comentario o motivo no vacío y la devuelve a `en_proceso`. El camino genérico PATCH puede derivar a ese método cuando recibe `reabrir` verdadero y destino `en_proceso`.

## 9. Reglas de creación y consulta

### Creación

- El servicio valida el rol antes de iniciar la transacción.
- Solicitud del cliente: el `clienteId` se deriva del usuario autenticado; si el cuerpo envía uno distinto, se rechaza.
- Administrador/coordinador deben proporcionar `clienteId`.
- Se requieren `categoriaId`, `sedeId`, descripción no vacía y prioridad por `prioridadId` o nombre `prioridad`.
- Categoría y sede deben existir y estar activas; la sede debe pertenecer al cliente.
- El estado inicial se resuelve como `registrada`.
- El código se genera con prefijo anual `SOL-AAAA-` y se comprueba colisión.
- La fecha límite se calcula sumando `plazoHoras` de la prioridad a la fecha actual.

### Consulta

- Detalle de solicitud inexistente: `404`.
- Cliente que consulta una solicitud ajena: `404`, evitando revelar su existencia.
- Técnico sin asignación activa: la consulta de detalle responde como no encontrado; el cambio de estado rechaza con `403`.
- El detalle se enriquece con los indicadores calculados de SLA (`plazo`).

## 10. Paginación, filtros y búsqueda

Parámetros implementados en `GET /api/solicitudes`:

| Parámetro | Comportamiento |
|---|---|
| `page` / `pagina` | Página; predeterminado 1. |
| `limit` / `limite` | Registros por página; predeterminado 20, máximo 100. |
| `estadoId` / `estado` | Filtra por identificador o nombre; si se envían ambos, prevalece `estadoId`. |
| `prioridadId` / `prioridad` | Filtra por identificador o nombre; si se envían ambos, prevalece `prioridadId`. |
| `categoriaId`, `clienteId`, `tecnicoId` | Filtros numéricos positivos. Para técnico, el filtro considera asignación activa. |
| `fechaDesde` / `desde` | Fecha mínima de creación, inclusiva (`gte`). |
| `fechaHasta` / `hasta` | Fecha máxima de creación, inclusiva según el instante interpretado (`lte`). Una fecha sin hora representa medianoche al comienzo de ese día, no el final del día. |
| `q` | Búsqueda insensible a mayúsculas en código, descripción y equipo afectado. |
| `vencidas=true` | Fecha límite anterior a ahora y estado no final. |
| `porVencer=true` | Fecha límite posterior a ahora y hasta cuatro horas desde ahora; estado no final. Si ambos flags son `true`, el rango de `porVencer` reemplaza el rango de fecha límite de `vencidas`. |

Los IDs, páginas y límites deben ser enteros positivos; las fechas admiten fecha ISO o timestamp ISO con zona horaria. Se rechazan fechas calendario inválidas y `desde > hasta`. Los límites numéricos se validan en el servicio.

## 11. Validaciones y reglas de negocio

- Estado de destino debe existir; admite nombre o identificador numérico.
- Solo se permite una transición presente en la matriz y permitida para el rol.
- La solicitud cerrada no puede retroceder por el camino ordinario.
- La resolución se exige al pasar a `cerrada`; el código no la exige al pasar a `resuelta`. Para cerrar, acepta la resolución recibida o una ya guardada.
- Al cerrar se establece `cerradaEn`.
- El comentario de transición se guarda en el historial; si no se envía, se genera un comentario descriptivo.
- La reapertura requiere una justificación; ese método pertenece a I1.

### Observación pendiente: conversión de `reabrir`

El controlador utiliza `Boolean(reabrir)`. En JavaScript, `Boolean("false")` es `true`; por eso el string `"false"` puede activar la derivación de reapertura. Debe revisarse el formato esperado y corregirse solo tras acordar el contrato; este documento no lo trata como comportamiento deseado.

## 12. Manejo de errores y códigos HTTP

El middleware central responde con:

```json
{
  "data": null,
  "error": {
    "codigo": "CODIGO",
    "message": "Mensaje",
    "mensaje": "Mensaje"
  }
}
```

Puede añadir `detalles`; en desarrollo incluye `stack`. El controlador de cambio de estado devuelve directamente un caso especial de estado faltante con `{ "data": null, "error": { "message": "..." } }`, sin todos los campos del middleware.

| HTTP | Casos identificados |
|---:|---|
| `200` | Consultas y cambios de estado correctos. |
| `201` | Creación correcta. |
| `400` | Parámetros de listado inválidos: paginación, IDs o fechas. |
| `401` | Falta token o no es válido, según middleware de autenticación. |
| `403` | Rol no autorizado, cliente intentando cambiar estado, técnico sin asignación para modificar o intentar crear. |
| `404` | Solicitud inexistente; también se oculta solicitud ajena a cliente. |
| `409` | Transición inválida, retroceso de cerrada o conflicto por cambio concurrente. |
| `422` | Campos de creación requeridos, referencias/estado inválidos, datos de negocio inválidos o cierre sin resolución. |
| `500` | Error no clasificado por la aplicación. |

Los códigos de validación para referencias de creación y la estructura del error especial deben compararse con el contrato API antes de modificarse.

## 13. Transacciones, concurrencia e historial

### Creación

La generación de código, las consultas de validación necesarias, la inserción de solicitud y el primer registro de historial ocurren dentro de una transacción Prisma. Si falla la inserción del historial, la operación transaccional debe revertir la creación. La notificación de registro se solicita después de confirmar la transacción.

### Cambio de estado

El servicio lee y valida estado/permisos antes de iniciar la transacción. Dentro de la transacción, el repositorio ejecuta una actualización condicional con `id` y `estadoId` previamente leídos. Si la cantidad actualizada no es uno, se lanza `404` si el registro desapareció o `409` si otro cambio lo dejó obsoleto. El historial se inserta solo después de una actualización exitosa y con el mismo `tx`; por tanto, una transición rechazada no agrega historial mediante este flujo. La notificación se produce tras confirmar.

### Historial

El repositorio de historial ofrece inserción y lectura cronológica; no ofrece métodos de actualización o borrado. La migración inicial declara un trigger de PostgreSQL que bloquea modificación y eliminación. La prueba de integración correspondiente está declarada, pero esta documentación no confirma que el trigger esté instalado en una base concreta ni que la prueba se haya ejecutado recientemente.

La reapertura también escribe solicitud e historial dentro de una transacción, pero su código utiliza Prisma directamente y es una responsabilidad de I1.

## 14. Notificaciones

El servicio llama a `notificarCambioSolicitud` tras creación y cambio de estado. En los cambios, el tipo se determina en función del destino: cierre, solicitud de información o cambio de estado. La lista de destinatarios incluye usuarios relacionados con la solicitud y el usuario que realizó la acción. Las notificaciones no comparten la transacción de solicitud/historial; se solicitan después del commit.

## 15. Pruebas existentes

### Unitarias declaradas

`tests/unit/solicitud.service.test.js` contiene 39 declaraciones de prueba. Sus escenarios incluyen:

- Código de solicitud y creación de solicitud/historial dentro de transacción.
- Autorización de creación para cliente, administrador, coordinador y rechazo del técnico.
- Paginación, aliases, IDs, fechas, filtros y búsqueda.
- Restricciones de consulta por cliente/técnico.
- Filtros de vencimiento, SLA y cumplimiento de plazo.
- Cierre con resolución, transiciones permitidas/denegadas y roles.
- Ausencia de historial ante rechazo o conflicto de concurrencia.
- Reapertura y sus validaciones.

### Integración declarada

`tests/integration/solicitudes.test.js` contiene 24 declaraciones. Incluye endpoints HTTP, persistencia, historial, flujo de estados, filtros, permisos, concurrencia y el trigger de inmutabilidad. Estas pruebas usan Prisma/PostgreSQL y algunas crean datos que no se borran por la inmutabilidad del historial.

### Ejecución conocida

En una ejecución anterior registrada en la conversación se informó que la suite unitaria completa aprobó **45 pruebas** y que el archivo del servicio aprobó **39 pruebas**. No se ejecutaron durante la preparación de este documento. No hay resultado de ejecución de integración que se certifique aquí. La existencia de una prueba no demuestra que el comportamiento se haya verificado en la base de datos actual.

## 16. Limitaciones y decisiones pendientes

1. **Resolución:** el contrato API dice que se exige al pasar a `resuelta` y `cerrada`; el código solo lo exige al pasar a `cerrada`. Confirmar y sincronizar contrato/código.
2. **Permisos de cancelación:** el contrato contempla cancelación por cliente en ciertos casos, mientras que el servicio deniega todo cambio de estado a clientes. Confirmar que el contrato anterior quede reemplazado por la matriz aprobada que el equipo comunicó.
3. **Respuestas API:** la forma real de paginación y algunos detalles del error especial difieren de los ejemplos del contrato. Acordar cuál es el contrato que debe publicarse.
4. **Filtros:** acordar y documentar el límite máximo 100 y el significado de fecha sin hora en `hasta`; no se consideran por sí solos reglas oficiales del profesor.
5. **Conversión de `reabrir`:** decidir y documentar si se acepta booleano JSON solamente; revisar el caso string `"false"`.
6. **Códigos de error:** el contrato asigna algunos `404` a referencias inexistentes, mientras que el servicio de creación rechaza categoría/sede inválida o inactiva con `422`.
7. **Notificaciones:** la documentación debe describir que se ejecutan después de la transacción, no como parte de ella.
8. **Roles desconocidos:** listados/detalles tienen filtros específicos para cliente y técnico, pero no una denegación explícita general para cualquier otro rol autenticado. Confirmar en coordinación con autenticación si el conjunto de roles puede ampliarse.
9. **Integración real:** no se ha verificado aquí el despliegue de trigger ni las pruebas contra una base PostgreSQL de pruebas.

## 17. Referencias de código fuente

- Rutas: `src/routes/solicitudes.routes.js`
- Registro del router: `src/index.js`
- Controlador: `src/controllers/solicitud.controller.js`
- Reglas, filtros, SLA y transacciones: `src/services/solicitud.service.js`
- Persistencia de solicitudes: `src/repositories/solicitud.repository.js`
- Persistencia del historial: `src/repositories/historial.repository.js`
- Autenticación: `src/middlewares/auth.js`
- Errores HTTP: `src/middlewares/errorHandler.js`
- Notificaciones: `src/services/notificacion.service.js`
- Pruebas unitarias: `tests/unit/solicitud.service.test.js`
- Pruebas de integración: `tests/integration/solicitudes.test.js`
- Trigger de historial: `prisma/migrations/20261111194307_init/migration.sql`
- Contrato documental a reconciliar: `docs/CONTRATO_API.md`
