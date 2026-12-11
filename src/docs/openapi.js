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
        description:
          'Token JWT vigente obtenido en POST /api/auth/login. ' +
          'El servidor verifica en BD que el usuario y su perfil continúen activos y con el mismo rol. ' +
          'Únicamente GET /api/notificaciones/stream (SSE) admite ?token= por limitación de EventSource.',
      },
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
          correo: { type: 'string', example: 'usuario@empresa.ec' },
          password: { type: 'string', format: 'password', example: '********' },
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
          tiempoRestanteHHMM: { type: 'string', nullable: true, example: '12:30' },
          bloqueadaPorVencimiento: { type: 'boolean' },
          continuidadAutorizada: { type: 'boolean' },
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
          continuidadAutorizadaEn: { type: 'string', format: 'date-time', nullable: true },
          continuidadAutorizadaPorId: { type: 'integer', nullable: true },
          continuidadJustificacion: { type: 'string', nullable: true },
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
      AutorizarContinuidad: {
        type: 'object',
        required: ['justificacion'],
        properties: {
          justificacion: { type: 'string', minLength: 1, pattern: '\\S', example: 'Repuesto recibido; se autoriza continuar la reparación' },
          horasExtension: { type: 'number', minimum: 0, exclusiveMinimum: true, example: 8 },
        },
      },
      NuevaPeticionReapertura: {
        type: 'object',
        required: ['motivo', 'descripcion'],
        properties: {
          motivo: { type: 'string', minLength: 1, pattern: '\\S', example: 'Falla recurrente' },
          descripcion: { type: 'string', minLength: 1, pattern: '\\S', example: 'El equipo volvió a presentar la misma falla después de la reparación.' },
        },
      },
      EvaluarPeticionReapertura: {
        type: 'object',
        required: ['decision', 'justificacion'],
        properties: {
          decision: { type: 'string', enum: ['aprobar', 'rechazar'], example: 'aprobar' },
          justificacion: { type: 'string', minLength: 1, pattern: '\\S', example: 'Se valida la cobertura y se autoriza el reingreso.' },
        },
      },
      PeticionReapertura: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          solicitudId: { type: 'integer' },
          solicitadaPorId: { type: 'integer' },
          motivo: { type: 'string' },
          descripcion: { type: 'string' },
          estado: { type: 'string', enum: ['pendiente', 'aprobada', 'rechazada'] },
          evaluadaPorId: { type: 'integer', nullable: true },
          justificacionEvaluacion: { type: 'string', nullable: true },
          creadaEn: { type: 'string', format: 'date-time' },
          evaluadaEn: { type: 'string', format: 'date-time', nullable: true },
          solicitadaPor: {
            type: 'object',
            properties: { id: { type: 'integer' }, nombre: { type: 'string' }, correo: { type: 'string' } },
          },
          evaluadaPor: {
            type: 'object',
            properties: { id: { type: 'integer' }, nombre: { type: 'string' } },
          },
          solicitud: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              codigo: { type: 'string' },
              estado: { type: 'object', properties: { id: { type: 'integer' }, nombre: { type: 'string' } } },
              cliente: { type: 'object', properties: { id: { type: 'integer' }, razonSocial: { type: 'string' } } },
              categoria: { type: 'object', properties: { id: { type: 'integer' }, nombre: { type: 'string' } } },
            },
          },
        },
      },
      RespuestaSolicitud: {
        type: 'object',
        properties: {
          data: { $ref: '#/components/schemas/Solicitud' },
          error: { type: 'object', nullable: true, example: null },
        },
      },
      RespuestaPeticionReapertura: {
        type: 'object',
        properties: {
          data: { $ref: '#/components/schemas/PeticionReapertura' },
          error: { type: 'object', nullable: true, example: null },
        },
      },
      RespuestaListaPeticionesReapertura: {
        type: 'object',
        properties: {
          data: { type: 'array', items: { $ref: '#/components/schemas/PeticionReapertura' } },
          error: { type: 'object', nullable: true, example: null },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/api/salud': {
      get: {
        tags: ['Salud'],
        summary: 'Verifica que el servidor está activo',
        security: [],
        responses: { 200: { description: 'Servidor activo' } },
      },
    },

    '/api/auth/registro': {
      post: {
        tags: ['Autenticación y Perfil'],
        summary: 'Registrar nueva cuenta de cliente con empresa y sede principal (devuelve JWT)',
        responses: { 201: { description: 'Cuenta creada e inicio de sesión automático' }, 409: { description: 'Correo o identificación duplicada' }, 422: { description: 'Datos inválidos' } },
      },
    },
    '/api/ayuda/faq': {
      get: {
        tags: ['Chat de Ayuda'],
        summary: 'Obtener preguntas frecuentes rápidas del asistente de ayuda',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Lista de preguntas frecuentes' } },
      },
    },
    '/api/ayuda/conversaciones': {
      get: {
        tags: ['Chat de Ayuda'],
        summary: 'Listar hilos de soporte (solo Coordinador y Administrador)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Conversaciones de ayuda' }, 403: { description: 'Sin permiso' } },
      },
    },
    '/api/ayuda/mensajes': {
      get: {
        tags: ['Chat de Ayuda'],
        summary: 'Listar mensajes del hilo de ayuda del usuario o hilo seleccionado por soporte',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Mensajes del hilo' } },
      },
      post: {
        tags: ['Chat de Ayuda'],
        summary: 'Enviar mensaje de ayuda en tiempo real (persistido en PostgreSQL y emitido por SSE)',
        security: [{ bearerAuth: [] }],
        responses: { 201: { description: 'Mensaje enviado' }, 422: { description: 'Mensaje vacío o inválido' } },
      },
    },
    '/api/reservas': {
      get: {
        tags: ['Reservas e Historial'],
        summary: 'Consultar historial de reservas filtrado por rol, estado, fechas y búsqueda',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Historial paginado y resumen de reservas' } },
      },
      post: {
        tags: ['Reservas e Historial'],
        summary: 'Agendar nueva reserva de servicio técnico (Cliente, Coordinador o Administrador)',
        security: [{ bearerAuth: [] }],
        responses: { 201: { description: 'Reserva registrada con código RES-YYYY-XXXX' }, 422: { description: 'Datos inválidos' } },
      },
    },
    '/api/reservas/{id}/estado': {
      patch: {
        tags: ['Reservas e Historial'],
        summary: 'Actualizar estado de una reserva (confirmar/asignar, en_curso, completada o cancelada)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Estado actualizado' }, 403: { description: 'Sin permiso' }, 409: { description: 'Reserva en estado final' } },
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
      get: { tags: ['Catálogos'], summary: 'Listar prioridades y plazos SLA oficiales (4 / 24 / 72 / 168 h)', responses: { 200: { description: 'Lista de prioridades' } } },
    },
    '/api/prioridades/{id}': {
      patch: {
        tags: ['Catálogos'],
        summary: 'Actualizar plazo SLA en horas de una prioridad (solo administrador)',
        parameters: [idParam],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['plazoHoras'], properties: { plazoHoras: { type: 'integer', minimum: 1, example: 24 } } } } },
        },
        responses: { 200: { description: 'Prioridad actualizada' }, 403: respuestaError('Sin permiso', 'Rol requerido: administrador') },
      },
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
    '/api/sedes/{id}': {
      patch: { tags: ['Clientes y Sedes'], summary: 'Editar o activar/desactivar sede (administrador o cliente propietario)', parameters: [idParam], responses: { 200: { description: 'Sede actualizada' }, 404: respuestaError('Sede no encontrada', 'Sede no encontrada') } },
      delete: { tags: ['Clientes y Sedes'], summary: 'Eliminar sede sin solicitudes (409 si tiene solicitudes)', parameters: [idParam], responses: { 200: { description: 'Sede eliminada' }, 409: respuestaError('Conflicto de integridad', 'Tiene solicitudes asociadas') } },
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
          409: respuestaError('No se pudo reservar un código único tras varios intentos', 'No se pudo asignar un código único después de varios intentos. Vuelve a registrar la solicitud.'),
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
        description: 'Exclusivo de `administrador` o `coordinador`. Solo autoriza solicitudes vencidas y bloqueadas por SLA. La extensión es opcional; si se envía debe ser un número finito mayor que cero y se calcula desde el momento de autorización.',
        parameters: [idParam],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AutorizarContinuidad' } } },
        },
        responses: {
          200: {
            description: 'Continuidad autorizada; devuelve la solicitud con indicadores de plazo',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaSolicitud' }, example: { data: { ...solicitudEjemplo, continuidadAutorizadaEn: '2026-12-01T12:00:00.000Z', continuidadAutorizadaPorId: 1, continuidadJustificacion: 'Repuesto recibido', plazo: { vencida: true, proximaAVencer: false, cumplimientoPlazo: false, horasRestantes: -1, tiempoRestanteHHMM: '00:00', bloqueadaPorVencimiento: false, continuidadAutorizada: true } }, error: null } } },
          },
          401: respuestaError('No autenticado', 'Token de autenticación requerido o inválido'),
          403: respuestaError('Rol sin permiso', 'Solo Administrador o Coordinador puede autorizar continuidad'),
          404: respuestaError('Solicitud no encontrada', 'Solicitud no encontrada'),
          409: respuestaError('Estado incompatible o solicitud no vencida/bloqueada', 'Solo se puede autorizar continuidad cuando la solicitud está vencida y bloqueada por SLA'),
          422: respuestaError('Justificación o extensión inválida', 'La justificación es obligatoria y la extensión debe ser positiva, finita y producir una fecha válida'),
        },
      },
    },
    '/api/solicitudes/{id}/peticiones-reapertura': {
      post: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Enviar petición formal de reapertura (Cliente)',
        description: 'Solo el cliente propietario de la solicitud puede enviar una petición cuando está resuelta, cerrada o vencida. Motivo y descripción deben contener texto después de quitar espacios. El estado de la solicitud no cambia hasta la evaluación.',
        parameters: [idParam],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/NuevaPeticionReapertura' } } },
        },
        responses: {
          201: {
            description: 'Petición creada en estado pendiente',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaPeticionReapertura' }, example: { data: { id: 1, solicitudId: 10, solicitadaPorId: 2, motivo: 'Falla recurrente', descripcion: 'La falla volvió a aparecer.', estado: 'pendiente', evaluadaPorId: null, justificacionEvaluacion: null, creadaEn: '2026-12-01T12:00:00.000Z', evaluadaEn: null, solicitadaPor: { id: 2, nombre: 'Cliente Demo', correo: 'cliente@servigest.test' }, solicitud: { id: 10, codigo: 'SOL-2026-0010' } }, error: null } } },
          },
          401: respuestaError('No autenticado', 'Token de autenticación requerido o inválido'),
          403: respuestaError('Rol sin permiso', 'Exclusivo del rol Cliente'),
          404: respuestaError('Solicitud no encontrada o no visible', 'Solicitud no encontrada'),
          409: respuestaError('Estado incompatible o petición ya pendiente', 'La solicitud no es elegible para reapertura o ya tiene una petición pendiente'),
          422: respuestaError('Datos faltantes', 'Motivo y descripción son obligatorios'),
        },
      },
      get: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Listar peticiones de reapertura de una solicitud',
        description: 'Devuelve las peticiones asociadas a una solicitud que el usuario puede consultar según las reglas de visibilidad del módulo.',
        parameters: [idParam],
        responses: {
          200: { description: 'Listado de peticiones', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaListaPeticionesReapertura' }, example: { data: [], error: null } } } },
          401: respuestaError('No autenticado', 'Token de autenticación requerido o inválido'),
          404: respuestaError('Solicitud no encontrada o no visible', 'Solicitud no encontrada'),
        },
      },
    },
    '/api/reaperturas/peticiones': {
      get: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Bandeja general de peticiones de reapertura (Admin / Coordinador)',
        description: 'Solo administrador y coordinador. Permite filtrar por el estado textual de la petición.',
        parameters: [{ name: 'estado', in: 'query', required: false, schema: { type: 'string' }, description: 'Filtra por el valor del campo estado de la petición.' }],
        responses: {
          200: { description: 'Listado de peticiones', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaListaPeticionesReapertura' }, example: { data: [], error: null } } } },
          401: respuestaError('No autenticado', 'Token de autenticación requerido o inválido'),
          403: respuestaError('Rol sin permiso', 'Solo Administrador o Coordinador puede consultar la bandeja general de reaperturas'),
        },
      },
    },
    '/api/reaperturas/peticiones/{peticionId}/evaluar': {
      patch: {
        tags: ['Asignaciones y Reapertura'],
        summary: 'Aprobar o rechazar petición de reapertura con justificación obligatoria',
        description: 'Solo administrador o coordinador. La petición debe seguir pendiente; aprobar cambia la solicitud a `en_proceso` y rechazar conserva su estado.',
        parameters: [{ ...idParam, name: 'peticionId', description: 'ID de la petición de reapertura' }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/EvaluarPeticionReapertura' } } },
        },
        responses: {
          200: {
            description: 'Petición evaluada; devuelve su estado y datos de evaluación',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaPeticionReapertura' }, example: { data: { id: 1, solicitudId: 10, solicitadaPorId: 2, motivo: 'Falla recurrente', descripcion: 'La falla volvió a aparecer.', estado: 'aprobada', evaluadaPorId: 1, justificacionEvaluacion: 'Se valida cobertura.', creadaEn: '2026-12-01T12:00:00.000Z', evaluadaEn: '2026-12-01T13:00:00.000Z', solicitadaPor: { id: 2, nombre: 'Cliente Demo', correo: 'cliente@servigest.test' }, evaluadaPor: { id: 1, nombre: 'Admin Demo' } }, error: null } } },
          },
          401: respuestaError('No autenticado', 'Token de autenticación requerido o inválido'),
          403: respuestaError('Rol sin permiso', 'Solo Administrador o Coordinador'),
          404: respuestaError('Petición no encontrada', 'Petición de reapertura no encontrada'),
          409: respuestaError('Petición evaluada o solicitud modificada concurrentemente', 'La petición ya fue evaluada o la solicitud cambió durante la evaluación'),
          422: respuestaError('Decisión o justificación inválida', 'El campo decision debe ser "aprobar" o "rechazar" y la justificación es obligatoria'),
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
