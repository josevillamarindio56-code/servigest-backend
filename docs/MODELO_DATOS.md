# Modelo de datos - ServiGest Ecuador

Archivos: `prisma/schema.prisma` (fuente de verdad) y `docs/modelo.dbml` (diagrama en dbdiagram.io).

## Versión de Prisma
Fijar la versión 6 para evitar diferencias de configuración con versiones más nuevas:
```bash
npm install prisma@6 @prisma/client@6
npx prisma validate
npx prisma migrate dev --name init
```
(Verificar en la documentación oficial si el equipo prefiere usar una versión más reciente.)

## Entidades (16)
roles, usuarios, tokens_recuperacion, clientes, sedes, especialidades, tecnicos, tecnico_especialidad, categorias_servicio, prioridades, estados, solicitudes, adjuntos, asignaciones, historial_estados, notificaciones.

## Decisiones de diseño (propuestas para confirmar en equipo)
- **Estados y prioridades en tablas**, no en enums, porque el documento pide `estados` como entidad y así se pueden consultar y reportar.
- **Cliente y técnico cuelgan de `usuarios`** (1:1): una sola tabla de credenciales, y el rol decide el perfil.
- **Asignaciones con `activa`**: una reasignación desactiva la anterior y crea otra con justificación. Se conserva todo el historial.
- **Integridad referencial**: las relaciones obligatorias usan el comportamiento por defecto (RESTRICT), así no se puede borrar un registro que tenga datos relacionados. Solo se usa CASCADE en tablas dependientes (adjuntos, tokens, notificaciones, especialidades del técnico).
- **Borrado lógico**: catálogos y personas usan `activo/activa` en vez de borrarse.
- **Plazos**: `prioridades.plazo_horas` es la base; el backend calcula `solicitudes.fecha_limite` al registrar (regla de negocio 6).

## Datos iniciales (seed) propuestos
| Tabla | Valores |
|---|---|
| roles | administrador, coordinador, tecnico, cliente |
| estados | registrada, aprobada, asignada, en_proceso, pendiente_informacion, resuelta, cerrada (final), cancelada (final) |
| prioridades (plazo en horas) | critica 4, alta 8, media 24, baja 72 |

Los plazos son un punto de partida: el equipo debe ajustarlos y documentarlos como regla explícita.

## SQL adicional (agregar a la migración, Prisma no lo expresa)
Prisma no puede declarar estas dos reglas; se añaden editando el archivo `.sql` de la migración (`npx prisma migrate dev --create-only`) antes de aplicarla.

**1. Una sola asignación activa por solicitud**
```sql
CREATE UNIQUE INDEX uq_asignacion_activa
ON asignaciones (solicitud_id) WHERE activa = true;
```

**2. Historial inalterable (solo INSERT)**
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

## Reglas que NO resuelve la BD (van en el backend)
- No cerrar sin `resolucion`.
- Transiciones de estado válidas y reapertura autorizada.
- Validar especialidad, disponibilidad y `carga_maxima` al asignar.
- Cálculo de `fecha_limite` y cumplimiento.
- Autorización por rol en cada endpoint.
