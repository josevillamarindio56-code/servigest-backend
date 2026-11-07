# Borrador de entidades (Día 1: base para el diagrama del Día 2)

| Entidad | Campos clave (borrador) | Relaciones |
|---|---|---|
| roles | id, nombre (administrador, coordinador, tecnico, cliente) | 1 rol : N usuarios |
| usuarios | id, nombre, correo (único), password_hash, rol_id, activo, creado_en | 1:1 con cliente o técnico según rol |
| clientes | id, usuario_id, razon_social, identificación (único), telefono, activo | 1 cliente : N sedes, N solicitudes |
| sedes | id, cliente_id, nombre, direccion, ciudad | N solicitudes |
| especialidades | id, nombre (único), activa | N:M con técnicos |
| tecnicos | id, usuario_id, disponible, carga_maxima, activo | N:M especialidades, N asignaciones |
| tecnico_especialidad | tecnico_id, especialidad_id | tabla puente |
| categorias_servicio | id, nombre, especialidad_id, activa | N solicitudes |
| prioridades | id, nombre (baja, media, alta, critica), plazo_horas | N solicitudes |
| estados | id, nombre (registrada, aprobada, asignada, en_proceso, pendiente_informacion, resuelta, cerrada, cancelada) | N solicitudes |
| solicitudes | id, codigo único, cliente_id, sede_id, categoria_id, prioridad_id, estado_id, descripcion, equipo_afectado, resolucion, fecha_limite, creada_en, cerrada_en | 1 : N asignaciones, historial, adjuntos |
| adjuntos | id, solicitud_id, nombre_archivo, ruta, tipo, subido_por, subido_en | N:1 solicitud |
| asignaciones | id, solicitud_id, tecnico_id, asignado_por, justificacion, activa, fecha | N:1 solicitud y técnico |
| historial_estados | id, solicitud_id, estado_anterior_id, estado_nuevo_id, usuario_id, comentario, fecha (inalterable) | N:1 solicitud |
| notificaciones | id, usuario_id, tipo, mensaje, leida, solicitud_id, creada_en | N:1 usuario |
| tokens_recuperacion | id, usuario_id, token_hash, expira_en, usado | N:1 usuario |

Reglas a recordar al modelar: claves foráneas, restricciones únicas, índices en `solicitudes(estado_id, prioridad_id, fecha_limite)`, y bloqueo de borrado cuando hay entidades relacionadas.
