# Modelo de datos - ServiGest Ecuador

Archivos fuente: `prisma/schema.prisma` (fuente de verdad en PostgreSQL + Prisma 6), `docs/modelo.dbml` (formato DBML) y `docs/diagrama-bd.png` (diagrama entidad-relación actualizado a 19 tablas).

## Versión de Prisma y migraciones
Prisma 6 (`prisma@6.19.3` / `@prisma/client@6.19.3`) con **4 migraciones versionadas** en `prisma/migrations/`:

1. `20261111194307_init`: crea el esquema base de 16 tablas, índices, índice único parcial de asignación activa y trigger de inmutabilidad en `historial_estados`.
2. `20261201160000_vencimiento_y_reapertura`: agrega los campos de continuidad autorizada (`continuidad_autorizada_en`, `continuidad_autorizada_por_id`, `continuidad_justificacion`) en `solicitudes` y crea la tabla `solicitudes_reapertura`.
3. `20261201170000_unica_peticion_reapertura_pendiente`: agrega índice único parcial en `solicitudes_reapertura` para impedir dos peticiones pendientes concurrentes sobre la misma solicitud.
4. `20261210191000_chat_ayuda_y_reservas`: crea las tablas `mensajes_ayuda` (chat flotante de soporte en tiempo real vía SSE) y `reservas_servicio` (agendamiento e historial de reservas por rol) con sus claves foráneas e índices.

Para aplicar todas las migraciones y generar el cliente:
```bash
npx prisma migrate deploy
npx prisma generate
npm run seed
```

## Entidades (19 tablas de dominio)
1. `roles`
2. `usuarios`
3. `tokens_recuperacion`
4. `clientes`
5. `sedes`
6. `especialidades`
7. `tecnicos`
8. `tecnico_especialidad`
9. `categorias_servicio`
10. `prioridades`
11. `estados`
12. `solicitudes`
13. `adjuntos`
14. `asignaciones`
15. `historial_estados`
16. `notificaciones`
17. `solicitudes_reapertura`
18. `mensajes_ayuda`
19. `reservas_servicio`

## Decisiones de diseño consolidadas
- **Estados y prioridades en tablas**, no en enums, para permitir consulta, actualización de plazos SLA (`PATCH /api/prioridades/:id`) y reportes ejecutivos.
- **Cliente y técnico vinculados 1:1 con `usuarios`**: una sola tabla de credenciales con control de acceso por rol (RBAC) y registro público de clientes (`POST /api/auth/registro`) que crea `usuarios`, `clientes` y `sedes` en una transacción atómica.
- **Asignaciones con `activa`**: toda reasignación desactiva la asignación previa y crea una nueva con justificación obligatoria, conservando trazabilidad completa.
- **Continuidad autorizada sobre SLA vencido**: cuando `fecha_limite` vence en una solicitud abierta, el técnico queda bloqueado hasta que el Coordinador o Administrador registra autorización con justificación en `continuidad_autorizada_*` (y extensión opcional de `fecha_limite`).
- **Peticiones de reapertura (`solicitudes_reapertura`)**: el cliente puede solicitar reapertura de una solicitud `cerrada` (motivo y descripción); el Coordinador o Administrador evalúa (`aprobada` o `rechazada`) con justificación obligatoria.
- **Chat de ayuda (`mensajes_ayuda`)**: persiste cada conversación por `usuario_id` (propietario del hilo) y `emisor_id`, con transmisión en vivo mediante SSE (`chat_ayuda`) y control de lectura.
- **Historial de reservas (`reservas_servicio`)**: almacena reservas programadas con código consecutivo único `RES-YYYY-XXXX`, fecha y franja horaria, cliente, sede, categoría, técnico opcional y ciclo de estados (`pendiente`, `confirmada`, `en_curso`, `completada`, `cancelada`).
- **Integridad referencial**: relaciones principales con `RESTRICT`; `CASCADE` únicamente en dependientes directos (`adjuntos`, `tokens_recuperacion`, `notificaciones`, `tecnico_especialidad`, `solicitudes_reapertura`, `mensajes_ayuda`).
- **Borrado lógico**: catálogos y personas usan `activo`/`activa`.

## Datos iniciales (seed)
| Tabla | Valores |
| --- | --- |
| `roles` | `administrador`, `coordinador`, `tecnico`, `cliente` |
| `estados` | `registrada`, `aprobada`, `asignada`, `en_proceso`, `pendiente_informacion`, `resuelta`, `cerrada` (final), `cancelada` (final) |
| `prioridades` (plazo SLA oficial) | `critica` (4 h), `alta` (24 h), `media` (72 h), `baja` (168 h) |

## Restricciones SQL personalizadas (en migraciones)

**1. Una sola asignación activa por solicitud**
```sql
CREATE UNIQUE INDEX uq_asignacion_activa
ON asignaciones (solicitud_id) WHERE activa = true;
```

**2. Historial de estados inalterable (solo INSERT)**
```sql
CREATE OR REPLACE FUNCTION bloquear_modificacion_historial()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'historial_estados es inalterable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_historial_inalterable
BEFORE UPDATE OR DELETE ON historial_estados
FOR EACH ROW EXECUTE FUNCTION bloquear_modificacion_historial();
```

**3. Una sola petición de reapertura pendiente por solicitud**
```sql
CREATE UNIQUE INDEX IF NOT EXISTS "solicitudes_reapertura_pendiente_solicitud_id_key"
  ON "solicitudes_reapertura"("solicitud_id")
  WHERE "estado" = 'pendiente';
```

## Reglas de negocio aplicadas en el backend
- Cierre prohibido sin `resolucion` obligatoria.
- Transiciones válidas controladas por máquina de estados y matriz de roles.
- Validación de especialidad, disponibilidad y `carga_maxima` al asignar técnico.
- Cálculo automático de `fecha_limite`, bloqueo operativo por SLA vencido y continuidad autorizada.
- Flujo formal de petición y evaluación de reapertura.
- Registro transaccional de clientes con validación de correo y RUC/cédula únicos.
- Aislamiento estricto por rol en solicitudes, chat de ayuda e historial de reservas.
- Control de concurrencia y autorización RBAC estricta en cada endpoint.
