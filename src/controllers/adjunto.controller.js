// Controlador de Archivos Adjuntos con soporte multipart/form-data y JSON/Base64
// (I1 - José Villamar - Semana 2)
const fs = require('node:fs');
const path = require('node:path');
const adjuntoService = require('../services/adjunto.service');
const { crearError } = require('../middlewares/errorHandler');

// Margen de 64 KB para cabeceras y boundaries de multipart/form-data sobre el límite de 5 MB del archivo
const MARGEN_MULTIPART_BYTES = 64 * 1024;
const LIMITE_STREAM_MULTIPART_BYTES = adjuntoService.TAMANO_MAXIMO_BYTES + MARGEN_MULTIPART_BYTES;

// Parser ligero nativo para multipart/form-data con límite estricto durante la lectura del stream
function parsearMultipart(req, limiteBytes = LIMITE_STREAM_MULTIPART_BYTES) {
  return new Promise((resolve, reject) => {
    const contentType = req.headers['content-type'] || '';
    const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!match) return resolve(null);

    const boundary = `--${(match[1] || match[2]).trim()}`;
    const chunks = [];
    let totalBytes = 0;
    let terminado = false;

    const limpiarListeners = () => {
      if (typeof req.off === 'function') {
        req.off('data', onData);
        req.off('end', onEnd);
        req.off('error', onError);
      } else if (typeof req.removeListener === 'function') {
        req.removeListener('data', onData);
        req.removeListener('end', onEnd);
        req.removeListener('error', onError);
      }
    };

    const onError = (err) => {
      if (terminado) return;
      terminado = true;
      chunks.length = 0;
      limpiarListeners();
      reject(err);
    };

    const onData = (chunk) => {
      if (terminado) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;

      if (totalBytes > limiteBytes) {
        terminado = true;
        chunks.length = 0;
        limpiarListeners();
        // Drenar el stream sin acumular en memoria para no dejar el socket bloqueado
        if (typeof req.resume === 'function') {
          req.resume();
        }
        reject(
          crearError(
            413,
            'El archivo enviado supera el límite máximo permitido de 5 MB',
            'ADJUNTO_EXCEDE_TAMANO_MAXIMO'
          )
        );
        return;
      }

      chunks.push(buf);
    };

    const onEnd = () => {
      if (terminado) return;
      terminado = true;
      limpiarListeners();
      try {
        const raw = Buffer.concat(chunks);
        chunks.length = 0;
        const boundaryBuf = Buffer.from(boundary);
        let pos = raw.indexOf(boundaryBuf);
        while (pos !== -1) {
          const start = pos + boundaryBuf.length;
          const nextPos = raw.indexOf(boundaryBuf, start);
          if (nextPos === -1) break;

          const part = raw.subarray(start, nextPos);
          const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
          if (headerEnd !== -1) {
            const headersStr = part.subarray(0, headerEnd).toString('utf8');
            const filenameMatch = headersStr.match(/filename="([^"]+)"/i);
            if (filenameMatch) {
              const mimeMatch = headersStr.match(/Content-Type:\s*([^\r\n]+)/i);
              // Quitar \r\n final antes del siguiente boundary
              let bodyBuf = part.subarray(headerEnd + 4);
              if (bodyBuf.length >= 2 && bodyBuf[bodyBuf.length - 2] === 13 && bodyBuf[bodyBuf.length - 1] === 10) {
                bodyBuf = bodyBuf.subarray(0, bodyBuf.length - 2);
              }
              return resolve({
                nombreArchivo: filenameMatch[1],
                tipoMime: mimeMatch ? mimeMatch[1].trim() : 'application/octet-stream',
                buffer: bodyBuf,
                tamanoBytes: bodyBuf.length,
              });
            }
          }
          pos = nextPos;
        }
        resolve(null);
      } catch (err) {
        reject(err);
      }
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

const adjuntoController = {
  // POST /api/solicitudes/:id/adjuntos
  async subir(req, res, next) {
    try {
      let archivoInfo = null;
      const contentType = String(req.headers['content-type'] || '').toLowerCase();

      if (contentType.includes('multipart/form-data')) {
        archivoInfo = await parsearMultipart(req);
      } else if (req.body && (req.body.nombreArchivo || req.body.archivo)) {
        const nombreArchivo = req.body.nombreArchivo || req.body.archivo?.nombreArchivo;
        const tipoMime = req.body.tipoMime || req.body.archivo?.tipoMime || 'text/plain';
        const base64 = req.body.contenidoBase64 || req.body.archivo?.contenidoBase64;
        const texto = req.body.contenido || req.body.archivo?.contenido || 'Contenido de archivo adjunto';
        const buffer = base64 ? Buffer.from(base64, 'base64') : Buffer.from(String(texto), 'utf8');
        archivoInfo = {
          nombreArchivo,
          tipoMime,
          buffer,
          tamanoBytes: req.body.tamanoBytes !== undefined ? Number(req.body.tamanoBytes) : buffer.length,
        };
      }

      const adjunto = await adjuntoService.subirAdjunto(req.params.id, archivoInfo, req.usuario);
      if (res.headersSent || res.writableEnded) return;
      return res.status(201).json({ data: adjunto, error: null });
    } catch (err) {
      if (res.headersSent || res.writableEnded) return;
      if (err && err.status === 413 && typeof res.setHeader === 'function') {
        res.setHeader('Connection', 'close');
      }
      next(err);
    }
  },

  // GET /api/solicitudes/:id/adjuntos
  async listarPorSolicitud(req, res, next) {
    try {
      const adjuntos = await adjuntoService.listarPorSolicitud(req.params.id, req.usuario);
      return res.json({ data: adjuntos, error: null });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/adjuntos/:id
  async descargar(req, res, next) {
    try {
      const { adjunto, rutaFisica } = await adjuntoService.obtenerAdjuntoParaDescarga(req.params.id, req.usuario);

      if (req.query.meta === 'true') {
        return res.json({ data: adjunto, error: null });
      }

      if (!fs.existsSync(rutaFisica)) {
        return next(
          crearError(404, 'El archivo físico del adjunto no está disponible', 'ADJUNTO_ARCHIVO_NO_DISPONIBLE')
        );
      }

      res.setHeader('Content-Type', adjunto.tipoMime || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(adjunto.nombreArchivo)}"`);
      return res.sendFile(path.basename(rutaFisica), { root: path.dirname(rutaFisica) });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = adjuntoController;
