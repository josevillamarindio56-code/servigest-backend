// Servicio de Archivos Adjuntos con validación de tipo, tamaño y visibilidad por rol
// (I1 - José Villamar - Semana 2)
const fs = require('node:fs');
const path = require('node:path');
const prisma = require('../config/db');
const solicitudService = require('./solicitud.service');
const { crearError } = require('../middlewares/errorHandler');

const { directorioAdjuntos, rutaAdjunto, escribirAdjunto } = require('../utils/archivosAdjuntos');
const TAMANO_MAXIMO_BYTES = 5 * 1024 * 1024; // 5 MB

const TIPOS_MIME_PERMITIDOS = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const EXTENSIONES_PERMITIDAS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.doc',
  '.docx',
]);

function asegurarDirectorioUploads() {
  if (!fs.existsSync(directorioAdjuntos())) {
    fs.mkdirSync(directorioAdjuntos(), { recursive: true });
  }
}

function sanitizarNombreArchivo(nombre) {
  return String(nombre || 'adjunto.txt')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
}

const exigirActor = require('./actorAutenticado');
const adjuntoService = {
  TAMANO_MAXIMO_BYTES,
  TIPOS_MIME_PERMITIDOS,

  // POST /api/solicitudes/:id/adjuntos
  async subirAdjunto(solicitudId, archivoInfo, usuario) {
    const subidoPorId = exigirActor(usuario);
    // 1. Verificar existencia y visibilidad de la solicitud según el rol (404 si es ajena)
    const solicitud = await solicitudService.obtenerPorId(Number(solicitudId), usuario);

    // Restricción para Técnico: no registrar nuevas evidencias si la solicitud está bloqueada por vencimiento SLA
    if (String(usuario?.rol || '').toLowerCase() === 'tecnico' && solicitud.plazo?.bloqueadaPorVencimiento) {
      throw crearError(
        403,
        'No puedes registrar nuevas evidencias en una solicitud vencida y bloqueada por SLA hasta que el Coordinador o Administrador autorice su continuidad.',
        'SOLICITUD_BLOQUEADA_SLA'
      );
    }

    if (!archivoInfo || !archivoInfo.nombreArchivo) {
      throw crearError(400, 'Debe enviar un archivo válido (campo archivo)', 'VALIDACION_FALLIDA');
    }

    const nombreOriginal = String(archivoInfo.nombreArchivo).trim();
    const ext = path.extname(nombreOriginal).toLowerCase();
    const tipoMime = String(archivoInfo.tipoMime || 'application/octet-stream').toLowerCase().trim();
    const buffer = Buffer.isBuffer(archivoInfo.buffer)
      ? archivoInfo.buffer
      : Buffer.from(archivoInfo.buffer || '');

    const tamanoBytes = buffer.length;

    if (tamanoBytes <= 0) {
      throw crearError(400, 'El archivo adjunto está vacío', 'VALIDACION_FALLIDA');
    }

    // 2. Validar tamaño máximo (5 MB)
    if (tamanoBytes > TAMANO_MAXIMO_BYTES) {
      throw crearError(
        422,
        `El archivo supera el tamaño máximo permitido de 5 MB (${tamanoBytes} bytes)`,
        'TAMANO_ARCHIVO_EXCEDIDO'
      );
    }

    // 3. Validar tipo MIME y extensión permitida
    const mimeValido = TIPOS_MIME_PERMITIDOS.has(tipoMime);
    const extValida = !ext || EXTENSIONES_PERMITIDAS.has(ext);
    if (!mimeValido || !extValida) {
      throw crearError(
        422,
        `Tipo de archivo no permitido (${tipoMime}). Formatos aceptados: PDF, PNG, JPG, WEBP, TXT, DOC, DOCX`,
        'TIPO_ARCHIVO_NO_PERMITIDO'
      );
    }

    asegurarDirectorioUploads();
    const nombreSeguro = `${Date.now()}_${solicitud.id}_${sanitizarNombreArchivo(nombreOriginal)}`;
    const rutaFisica = escribirAdjunto(nombreSeguro, buffer);


    let adjunto;
    try {
      adjunto = await prisma.adjunto.create({
        data: {
          solicitudId: solicitud.id,
          nombreArchivo: nombreOriginal,
          ruta: nombreSeguro,
          tipoMime,
          tamanoBytes,
          subidoPorId,
        },
        include: {
          subidoPor: { select: { id: true, nombre: true, correo: true } },
        },
      });
    } catch (err) {
      try {
        fs.unlinkSync(rutaFisica);
      } catch {
        // No ocultar el error original de Prisma si falla la limpieza
      }
      throw err;
    }

    return adjunto;
  },

  // GET /api/solicitudes/:id/adjuntos
  async listarPorSolicitud(solicitudId, usuario) {
    exigirActor(usuario);
    await solicitudService.obtenerPorId(Number(solicitudId), usuario);

    return await prisma.adjunto.findMany({
      where: { solicitudId: Number(solicitudId) },
      orderBy: { subidoEn: 'desc' },
      include: {
        subidoPor: { select: { id: true, nombre: true, correo: true } },
      },
    });
  },

  // GET /api/adjuntos/:id
  async obtenerAdjuntoParaDescarga(adjuntoId, usuario) {
    exigirActor(usuario);
    const adjunto = await prisma.adjunto.findUnique({
      where: { id: Number(adjuntoId) },
      include: {
        subidoPor: { select: { id: true, nombre: true } },
      },
    });

    if (!adjunto) {
      throw crearError(404, 'Archivo adjunto no encontrado', 'NO_ENCONTRADO');
    }

    // Validar visibilidad de la solicitud asociada (lanza 404 si el cliente o técnico no tiene acceso)
    await solicitudService.obtenerPorId(adjunto.solicitudId, usuario);

    const rutaFisica = rutaAdjunto(path.basename(adjunto.ruta));
    return { adjunto, rutaFisica };
  },
};

module.exports = adjuntoService;
