// Especificación OpenAPI 3.0 - ServiGest Ecuador (Semana 1 completa: I1 Auth/Usuarios, I2 Solicitudes, I4 Catálogos/Clientes/Técnicos)
// Se sirve en /api/docs (Swagger UI) y en /api/docs.json
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer', example: 1 }, description: 'ID del recurso' };

const respuestaError = (descripcion, mensaje) => ({
  description: descripcion,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
      example: { data: null, error: { message: mensaje } },
    },
  },
});

const solicitudEjemplo = {
  id: 1,
  codigo: 'SOL-2026-0001',
  clienteId: 1,
  sedeId: 1,
  categoriaId: 1,
  prioridadId: 3,
  estadoId: 1,
  descripcion: 'El aire acondicionado no enfría',
  equipoAfectado: 'AC-01',
  resolucion: null,
  fechaLimite: '2026-11-12T20:46:17.485Z',
  creadaEn: '2026-11-11T20:46:17.485Z',
  estado: { id: 1, nombre: 'registrada', esFinal: false },
  prioridad: { id: 3, nombre: 'alta', plazoHoras: 24 },
  plazo: { vencida: false, proximaAVencer: false, cumplimientoPlazo: true, horasRestantes: 23.9 },
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'ServiGest Ecuador API',
    version: '1.0.0',
    description:
      'API REST de gestión de solicitudes de servicios técnicos.\n\n' +
      '- **I1 (José Villamar):** Seguridad, Autenticación JWT, Recuperación de contraseña, Perfiles, Usuarios, Adjuntos y Reapertura Autorizada.\n' +
      '- **I2 (Joseph Chicaiza):** Solicitudes, Estados, Historial inalterable, Reglas de negocio y Plazos.\n' +
      '- **I3 (Rubén García):** Integración Frontend React, Rutas Protegidas, Vistas por Rol, Campana SSE y Gráficos.\n' +
      '- **I4 (Jonathan Vergara):** Catálogos, Clientes, Sedes, Técnicos, Asignaciones Justificadas, Notificaciones SSE y Dashboard Gerencial.',
  },
  servers: [{ url: 'http://localhost:3000', description: 'Local' }],
  tags: [
    { name: 'Salud' },
    { name: 'Autenticación y Perfil' },
    { name: 'Usuarios' },
    { name: 'Catálogos' },
    { name: 'Clientes y Sedes' },
    { name: 'Técnicos' },
    { name: 'Solicitudes' },
    { name: 'Asignaciones y Reapertura' },
    { name: 'Adjuntos' },
    { name: 'Notificaciones y SSE' },
    { name: 'Dashboard Gerencial' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Token JWT obtenido en POST /api/auth/login',
      },
      usuarioId: { type: 'apiKey', in: 'header', name: 'x-usuario-id', description: 'ID del usuario (simulación en desarrollo)' },
      rol: { type: 'apiKey', in: 'header', name: 'x-rol', description: 'administrador | coordinador | tecnico | cliente' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          data: { nullable: true, example: null },
          error: {
            type: 'object',
            properties: {
              codigo: { type: 'string' },
              message: { type: 'string' },
              mensaje: { type: 'string' },
            },
          },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['correo', 'password'],
        properties: {
          correo: { type: 'string', example: 'admin@servigest.test' },
          password: { type: 'string', example: '123456' },
        },
      },
      Plazo: {
        type: 'object',
        description: 'Indicadores de plazo calculados en el backend.',
        properties: {
          vencida: { type: 'boolean' },
          proximaAVencer: { type: 'boolean' },
          cumplimientoPlazo: { type: 'boolean', nullable: true },
          horasRestantes: { type: 'number', nullable: true },
        },
      },
      Solicitud: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          codigo: { type: 'string', example: 'SOL-2026-0001' },
          clienteId: { type: 'integer' },
          sedeId: { type: 'integer' },
          categoriaId: { type: 'integer' },
          prioridadId: { type: 'integer' },
          estadoId: { type: 'integer' },
          descripcion: { type: 'string' },
          equipoAfectado: { type: 'string', nullable: true },
          resolucion: { type: 'string', nullable: true },
          fechaLimite: { type: 'string', format: 'date-time' },
          creadaEn: { type: 'string', format: 'date-time' },
          plazo: { $ref: '#/components/schemas/Plazo' },
        },
      },
      NuevaSolicitud: {
        type: 'object',
        required: ['categoriaId', 'sedeId', 'descripcion'],
        properties: {
          categoriaId: { type: 'integer', example: 1 },
          sedeId: { type: 'integer', example: 1 },
          prioridad: { type: 'string', enum: ['baja', 'media', 'alta', 'critica'], example: 'alta' },
          prioridadId: { type: 'integer' },
          descripcion: { type: 'string', example: 'El aire acondicionado no enfría' },
          equipoAfectado: { type: 'string', example: 'AC-01' },
        },
      },
      CambioEstado: {
        type: 'object',
        required: ['estadoNuevo'],
        properties: {
          estadoNuevo: {
            type: 'string',
            enum: ['registrada', 'aprobada', 'asignada', 'en_proceso', 'pendiente_informacion', 'resuelta', 'cerrada', 'cancelada'],
            example: 'aprobada',
          },
          resolucion: { type: 'string', example: 'Se recargó el gas refrigerante' },
          comentario: { type: 'string', example: 'Aprobada por coordinación' },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }, { usuarioId: [], rol: [] }],
  paths: {
    '/api/salud': {
      get: {
        tags: ['Salud'],
        summary: 'Verifica que el servidor está activo',
        security: [],
        responses: { 200: { description: 'Servidor activo' } },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Autenticación y Perfil'],
        summary: 'Iniciar sesión con correo y contraseña (JWT)',
        security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } } },
        responses: {
          200: { description: 'Token JWT y perfil del usuario' },
          401: respuestaError('Credenciales inválidas', 'Credenciales inválidas'),
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Autenticación y Perfil'],
        summary: 'Cerrar sesión',
        responses: { 200: { description: 'Sesión cerrada' } },
      },
    },
    '/api/auth/perfil': {
      get: {
        tags: ['Autenticación y Perfil'],
        summary: 'Consultar perfil del usuario autenticado',
        responses: { 200: { description: 'Perfil actual' } },
      },
      patch: {
        tags: ['Autenticación y Perfil'],
        summary: 'Actualizar nombre o contraseña del usuario autenticado',
        responses: { 200: { description: 'Perfil actualizado' } },
      },
    },
    '/api/auth/recuperar': {
      post: {
        tags: ['Autenticación y Perfil'],
        summary: 'Solicitar token de restablecimiento de contraseña',
        security: [],
        responses: { 202: { description: 'Solicitud aceptada' } },
      },
    },
    '/api/auth/restablecer': {
      post: {
        tags: ['Autenticación y Perfil'],
        summary: 'Restablecer contraseña con token válido',
        security: [],
        responses: { 200: { description: 'Contraseña actualizada' } },
      },
    },
    '/api/usuarios': {
      get: { tags: ['Usuarios'], summary: 'Listar usuarios (solo administrador)', responses: { 200: { description: 'Lista paginada' } } },
      post: { tags: ['Usuarios'], summary: 'Crear usuario (solo administrador)', responses: { 201: { description: 'Usuario creado' } } },
    },
    '/api/usuarios/{id}': {
      get: { tags: ['Usuarios'], summary: 'Detalle de usuario', parameters: [idParam], responses: { 200: { description: 'Detalle' } } },
      patch: { tags: ['Usuarios'], summary: 'Editar usuario', parameters: [idParam], responses: { 200: { description: 'Actualizado' } } },
      delete: { tags: ['Usuarios'], summary: 'Desactivar usuario (borrado lógico)', parameters: [idParam], responses: { 200: { description: 'Desactivado' } } },
    },
    '/api/especialidades': {
      get: { tags: ['Catálogos'], summary: 'Listar especialidades técnicas', responses: { 200: { description: 'Lista de especialidades' } } },
      post: { tags: ['Catálogos'], summary: 'Crear especialidad (admin)', responses: { 201: { description: 'Especialidad creada' } } },
    },
    '/api/especialidades/{id}': {
      patch: { tags: ['Catálogos'], summary: 'Editar o activar/desactivar especialidad', parameters: [idParam], responses: { 200: { description: 'Actualizada' } } },
      delete: { tags: ['Catálogos'], summary: 'Eliminar especialidad sin relaciones (409 si tiene relaciones)', parameters: [idParam], responses: { 200: { description: 'Eliminada' }, 409: respuestaError('Conflicto de integridad', 'Tiene registros relacionados') } },
    },
    '/api/categorias-servicio': {
      get: { tags: ['Catálogos'], summary: 'Listar categorías de servicio', responses: { 200: { description: 'Lista de categorías' } } },
      post: { tags: ['Catálogos'], summary: 'Crear categoría de servicio (admin)', responses: { 201: { description: 'Categoría creada' } } },
    },
    '/api/categorias-servicio/{id}': {
      patch: { tags: ['Catálogos'], summary: 'Editar o activar/desactivar categoría', parameters: [idParam], responses: { 200: { description: 'Actualizada' } } },
      delete: { tags: ['Catálogos'], summary: 'Eliminar categoría sin solicitudes (409 si tiene solicitudes)', parameters: [idParam], responses: { 200: { description: 'Eliminada' }, 409: respuestaError('Conflicto de integridad', 'Tiene solicitudes asociadas') } },
    },
    '/api/prioridades': {
      get: { tags: ['Catálogos'], summary: 'Listar prioridades y plazos en horas', responses: { 200: { description: 'Lista de prioridades' } } },
    },
    '/api/estados': {
      get: { tags: ['Catálogos'], summary: 'Listar estados del ciclo de vida', responses: { 200: { description: 'Lista de estados' } } },
    },
    '/api/clientes': {
      get: { tags: ['Clientes y Sedes'], summary: 'Listar clientes', responses: { 200: { description: 'Lista de clientes' } } },
      post: { tags: ['Clientes y Sedes'], summary: 'Registrar cliente con validación de RUC/cédula único', responses: { 201: { description: 'Cliente creado' }, 409: respuestaError('Duplicado', 'Identificación duplicada') } },
    },
    '/api/clientes/{id}': {
      get: { tags: ['Clientes y Sedes'], summary: 'Detalle de cliente y sus sedes', parameters: [idParam], responses: { 200: { description: 'Detalle' } } },
      patch: { tags: ['Clientes y Sedes'], summary: 'Actualizar cliente', parameters: [idParam], responses: { 200: { description: 'Actualizado' } } },
      delete: { tags: ['Clientes y Sedes'], summary: 'Eliminar cliente sin relaciones (409 si tiene sedes/solicitudes)', parameters: [idParam], responses: { 200: { description: 'Eliminado' } } },
    },
    '/api/clientes/{id}/sedes': {
      get: { tags: ['Clientes y Sedes'], summary: 'Listar sedes de un cliente', parameters: [idParam], responses: { 200: { description: 'Lista de sedes' } } },
      post: { tags: ['Clientes y Sedes'], summary: 'Crear sede para un cliente', parameters: [idParam], responses: { 201: { description: 'Sede creada' } } },
    },
    '/api/tecnicos': {
      get: { tags: ['Técnicos'], summary: 'Listar técnicos con especialidades y carga actual', responses: { 200: { description: 'Lista de técnicos' } } },
      post: { tags: ['Técnicos'], summary: 'Registrar técnico y sus especialidades', responses: { 201: { description: 'Técnico creado' } } },
    },
    '/api/tecnicos/disponibles': {
      get: { tags: ['Técnicos'], summary: 'Listar técnicos disponibles con capacidad de carga', responses: { 200: { description: 'Técnicos aptos' } } },
    },
    '/api/tecnicos/{id}': {
      get: { tags: ['Técnicos'], summary: 'Detalle de técnico', parameters: [idParam], responses: { 200: { description: 'Detalle' } } },
      patch: { tags: ['Técnicos'], summary: 'Actualizar disponibilidad, carga máxima o especialidades', parameters: [idParam], responses: { 200: { description: 'Actualizado' } } },
      delete: { tags: ['Técnicos'], summary: 'Eliminar técnico sin asignaciones (409 si tiene asignaciones)', parameters: [idParam], responses: { 200: { description: 'Eliminado' } } },
    },
    '/api/solicitudes': {
      post: {
        tags: ['Solicitudes'],
        summary: 'Registrar solicitud',
        description: 'Genera el código único, calcula `fechaLimite` según la prioridad y crea el primer registro del historial en la misma transacción.',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/NuevaSolicitud' } } } },
        responses: {
          201: { description: 'Solicitud creada', content: { 'application/json': { example: { data: solicitudEjemplo, error: null } } } },
          422: respuestaError('Datos inválidos o faltantes', 'descripcion es obligatoria'),
        },
      },
      get: {
        tags: ['Solicitudes'],
        summary: 'Listado paginado y filtrado',
        description: 'El cliente solo ve las suyas y el técnico solo las asignadas a él.',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          { name: 'estado', in: 'query', schema: { type: 'string' } },
          { name: 'prioridad', in: 'query', schema: { type: 'string' } },
          { name: 'categoriaId', in: 'query', schema: { type: 'integer' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'vencidas', in: 'query', schema: { type: 'boolean' } },
          { name: 'porVencer', in: 'query', schema: { type: 'boolean' } },
        ],
        responses: {
          200: {
            description: 'Listado',
            content: {
              'application/json': {
                example: { data: { solicitudes: [solicitudEjemplo], total: 1, page: 1, limit: 20, totalPaginas: 1 }, error: null },
              },
            },
          },
        },
      },
    },
    '/api/solicitudes/{id}': {
      get: {
        tags: ['Solicitudes'],
        summary: 'Consultar detalle',
        parameters: [idParam],
        responses: {
          200: { description: 'Detalle con relaciones, historial y plazo', content: { 'application/json': { example: { data: solicitudEjemplo, error: null } } } },
          404: respuestaError('No existe o no es visible para el usuario', 'Solicitud no encontrada'),
        },
      },
    },
    '/api/solicitudes/{id}/historial': {
      get: {
        tags: ['Solicitudes'],
        summary: 'Consultar auditoría (historial inalterable)',
        parameters: [idParam],
        responses: {
          200: { description: 'Historial en orden cronológico' },
          404: respuestaError('No existe o no es visible para el usuario', 'Solicitud no encontrada'),
        },
      },
    },
    '/api/solicitudes/{id}/estado': {
      patch: {
        tags: ['Solicitudes'],
        summary: 'Cambiar estado con reglas de negocio',
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CambioEstado' } } } },
        responses: {
          200: { description: 'Estado actualizado' },
          403: respuestaError('Rol sin permiso o técnico no asignado', 'No tienes permiso para modificar una solicitud que no está asignada a tu cargo'),
          404: respuestaError('Solicitud no encontrada', 'Solicitud no encontrada'),
          409: respuestaError('Transición inválida o solicitud cerrada', 'Transición de estado inválida'),
          422: respuestaError('Falta resolución al cerrar o estado inexistente', 'No se puede cerrar la solicitud sin una resolución documentada'),
        },
      },
    },
    '/api/solicitudes/{id}/reabrir': {
      post: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Reapertura autorizada de solicitud cerrada (I1)',
        description: 'Permite pasar una solicitud de `cerrada` a `en_proceso` exclusivamente por `coordinador` o `administrador`, con comentario obligatorio y auditoría.',
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: { comentario: 'El cliente reporta que la falla persistió tras 24 horas de prueba' },
            },
          },
        },
        responses: {
          200: { description: 'Solicitud reabierta en estado en_proceso' },
          403: respuestaError('Rol sin permiso', 'Solo el coordinador o administrador está autorizado para reabrir una solicitud cerrada'),
          409: respuestaError('La solicitud no está cerrada', 'Solo se pueden reabrir solicitudes en estado "cerrada"'),
          422: respuestaError('Comentario faltante', 'El comentario de justificación es obligatorio para la reapertura autorizada'),
        },
      },
    },
    '/api/solicitudes/{id}/autorizar-continuidad': {
      post: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Autorizar continuidad operativa de una solicitud vencida por SLA',
        description: 'Exclusivo de `administrador` o `coordinador`. Desbloquea acciones operativas tras incumplimiento SLA registrando justificación obligatoria en auditoría.',
        parameters: [idParam],
        responses: {
          200: { description: 'Continuidad autorizada y auditada' },
          403: respuestaError('Rol sin permiso', 'Solo Administrador o Coordinador puede autorizar continuidad'),
          422: respuestaError('Justificación faltante', 'La justificación es obligatoria'),
        },
      },
    },
    '/api/solicitudes/{id}/peticiones-reapertura': {
      post: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Enviar petición formal de reapertura (Cliente)',
        description: 'El Cliente registra motivo y descripción obligatorios sin modificar directamente el estado de la solicitud.',
        parameters: [idParam],
        responses: {
          201: { description: 'Petición creada en estado pendiente' },
          403: respuestaError('Rol sin permiso', 'Exclusivo del rol Cliente'),
          422: respuestaError('Datos faltantes', 'Motivo y descripción son obligatorios'),
        },
      },
      get: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Listar peticiones de reapertura de una solicitud',
        parameters: [idParam],
        responses: { 200: { description: 'Listado de peticiones' } },
      },
    },
    '/api/reaperturas/peticiones': {
      get: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Bandeja general de peticiones de reapertura (Admin / Coordinador)',
        responses: { 200: { description: 'Listado de peticiones' } },
      },
    },
    '/api/reaperturas/peticiones/{peticionId}/evaluar': {
      patch: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Aprobar o rechazar petición de reapertura con justificación obligatoria',
        responses: {
          200: { description: 'Petición evaluada y auditada' },
          403: respuestaError('Rol sin permiso', 'Solo Administrador o Coordinador'),
          422: respuestaError('Justificación faltante', 'La justificación es obligatoria'),
        },
      },
    },
    '/api/solicitudes/{id}/asignaciones': {
      post: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Asignar o reasignar técnico con justificación (I4)',
        description: 'Valida especialidad de la categoría, disponibilidad y carga máxima. Si ya tenía asignación activa, la desactiva y registra la reasignación.',
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: { tecnicoId: 1, justificacion: 'Técnico especialista disponible con capacidad de carga' },
            },
          },
        },
        responses: {
          201: { description: 'Asignación creada y solicitud actualizada a asignada' },
          403: respuestaError('Rol sin permiso', 'Solo el coordinador o administrador puede asignar técnicos'),
          422: respuestaError('Regla de negocio incumplida', 'El técnico no posee la especialidad requerida / carga máxima alcanzada'),
        },
      },
      get: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Historial de asignaciones de una solicitud (I4)',
        parameters: [idParam],
        responses: { 200: { description: 'Lista de asignaciones' } },
      },
    },
    '/api/solicitudes/{id}/adjuntos': {
      post: {
        tags: ['Adjuntos'],
        summary: 'Subir archivo adjunto a la solicitud (I1)',
        description: 'Soporta `multipart/form-data` (campo `archivo`) o JSON Base64. Valida tipos permitidos y tamaño máximo de 5 MB.',
        parameters: [idParam],
        responses: {
          201: { description: 'Adjunto registrado' },
          422: respuestaError('Tipo o tamaño inválido', 'Tipo de archivo no permitido / supera 5 MB'),
        },
      },
      get: {
        tags: ['Adjuntos'],
        summary: 'Listar archivos adjuntos de una solicitud (I1)',
        parameters: [idParam],
        responses: { 200: { description: 'Lista de adjuntos' } },
      },
    },
    '/api/adjuntos/{id}': {
      get: {
        tags: ['Adjuntos'],
        summary: 'Descargar archivo adjunto respetando visibilidad por rol (I1)',
        parameters: [idParam],
        responses: {
          200: { description: 'Archivo descargado' },
          404: respuestaError('No encontrado o sin visibilidad sobre la solicitud', 'Solicitud no encontrada'),
        },
      },
    },
    '/api/notificaciones': {
      get: {
        tags: ['Notificaciones y SSE'],
        summary: 'Listar notificaciones del usuario autenticado (I4)',
        parameters: [{ name: 'leida', in: 'query', schema: { type: 'boolean' } }],
        responses: { 200: { description: 'Listado de notificaciones y contador de no leídas' } },
      },
    },
    '/api/notificaciones/stream': {
      get: {
        tags: ['Notificaciones y SSE'],
        summary: 'Canal en tiempo real mediante Server-Sent Events (SSE) (I4)',
        description: 'Mantiene conexión abierta `text/event-stream` y emite eventos `notificacion` en vivo.',
        responses: { 200: { description: 'Stream SSE activo' } },
      },
    },
    '/api/notificaciones/{id}/leida': {
      patch: {
        tags: ['Notificaciones y SSE'],
        summary: 'Marcar notificación como leída (I4)',
        parameters: [idParam],
        responses: { 200: { description: 'Notificación actualizada' } },
      },
    },
    '/api/notificaciones/leer-todas': {
      patch: {
        tags: ['Notificaciones y SSE'],
        summary: 'Marcar todas las notificaciones del usuario como leídas (I4)',
        responses: { 200: { description: 'Notificaciones marcadas como leídas' } },
      },
    },
    '/api/dashboard/indicadores': {
      get: {
        tags: ['Dashboard Gerencial'],
        summary: 'Obtener métricas gerenciales, SLA, carga por técnico y evolución temporal (I4)',
        parameters: [
          { name: 'desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'hasta', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'prioridadId', in: 'query', schema: { type: 'integer' } },
          { name: 'categoriaId', in: 'query', schema: { type: 'integer' } },
          { name: 'tecnicoId', in: 'query', schema: { type: 'integer' } },
        ],
        responses: { 200: { description: 'Indicadores calculados desde PostgreSQL' } },
      },
    },
  },
};
