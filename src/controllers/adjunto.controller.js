// Controlador de Archivos Adjuntos con soporte multipart/form-data y JSON/Base64
// (I1 - José Villamar - Semana 2)
const fs = require('node:fs');
const adjuntoService = require('../services/adjunto.service');

// Parser ligero nativo para multipart/form-data (sin requerir librerías externas)
function parsearMultipart(req) {
  return new Promise((resolve, reject) => {
    const contentType = req.headers['content-type'] || '';
    const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!match) return resolve(null);

    const boundary = `--${(match[1] || match[2]).trim()}`;
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks);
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
    });
    req.on('error', reject);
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
      return res.status(201).json({ data: adjunto, error: null });
    } catch (err) {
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

      if (req.query.meta === 'true' || !fs.existsSync(rutaFisica)) {
        return res.json({ data: adjunto, error: null });
      }

      res.setHeader('Content-Type', adjunto.tipoMime || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(adjunto.nombreArchivo)}"`);
      return res.sendFile(rutaFisica);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = adjuntoController;
