// Utilidades de seguridad: hash de contraseñas (bcrypt) y tokens JWT (I1 - José Villamar)
const crypto = require('node:crypto');

let bcryptLib = null;
try {
  bcryptLib = require('bcrypt');
} catch {
  try {
    bcryptLib = require('bcryptjs');
  } catch {
    bcryptLib = null;
  }
}

let jwtLib = null;
try {
  jwtLib = require('jsonwebtoken');
} catch {
  jwtLib = null;
}

const MIN_LONGITUD_JWT_SECRET = 32;
const SECRETOS_EJEMPLO_PROHIBIDOS = new Set([
  'servigest_secreto_desarrollo_2026',
  'cambia_por_un_secreto_largo_y_aleatorio',
  'reemplazar_en_produccion_por_secreto_aleatorio_minimo_32_caracteres',
  'changeme',
  'secret',
  'jwt_secret',
]);

// Secreto efímero por proceso exclusivo para desarrollo/pruebas cuando no se define JWT_SECRET
let secretoEfimeroDesarrollo = null;

function validarConfiguracionJwt({ entorno = process.env.NODE_ENV, secreto = process.env.JWT_SECRET } = {}) {
  const esProduccion = String(entorno || '').trim().toLowerCase() === 'production';
  const valor = typeof secreto === 'string' ? secreto.trim() : '';

  if (esProduccion) {
    if (!valor) {
      throw new Error('Configuración inválida: JWT_SECRET es obligatorio en producción.');
    }
    if (valor.length < MIN_LONGITUD_JWT_SECRET) {
      throw new Error(`Configuración inválida: JWT_SECRET debe tener al menos ${MIN_LONGITUD_JWT_SECRET} caracteres en producción.`);
    }
    if (SECRETOS_EJEMPLO_PROHIBIDOS.has(valor.toLowerCase())) {
      throw new Error('Configuración inválida: JWT_SECRET no puede usar un valor de ejemplo conocido en producción.');
    }
    return valor;
  }

  if (valor) {
    return valor;
  }

  if (!secretoEfimeroDesarrollo) {
    secretoEfimeroDesarrollo = crypto.randomBytes(32).toString('hex');
  }
  return secretoEfimeroDesarrollo;
}

const JWT_SECRET = () => validarConfiguracionJwt();
const JWT_EXPIRES_IN = () => process.env.JWT_EXPIRES_IN || '8h';
const BCRYPT_ROUNDS = () => Number(process.env.BCRYPT_ROUNDS) || 10;

// ─── Hash y verificación de contraseñas ─────────────────────────────────────
async function hashPassword(password) {
  const texto = String(password);
  if (bcryptLib) {
    return await bcryptLib.hash(texto, BCRYPT_ROUNDS());
  }
  // Fallback determinístico compatible con formato $2b$ si aún no se instaló bcrypt en entorno offline
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(texto, salt, 32).toString('hex');
  return `$scrypt$${salt}$${derived}`;
}

async function verificarPassword(password, hashGuardado) {
  if (!password || !hashGuardado) return false;
  const texto = String(password);

  if (hashGuardado.startsWith('$scrypt$')) {
    const [, , salt, key] = hashGuardado.split('$');
    const derived = crypto.scryptSync(texto, salt, 32).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
  }

  if (bcryptLib && (hashGuardado.startsWith('$2a$') || hashGuardado.startsWith('$2b$') || hashGuardado.startsWith('$2y$'))) {
    return await bcryptLib.compare(texto, hashGuardado);
  }

  return false;
}

// ─── Generación y verificación de JWT (HS256) ───────────────────────────────
function parsearDuracionSegundos(duracion) {
  if (typeof duracion === 'number') return duracion;
  const match = /^(\d+)([smhd])$/i.exec(String(duracion).trim());
  if (!match) return 8 * 3600;
  const valor = Number(match[1]);
  const unidad = match[2].toLowerCase();
  const factor = { s: 1, m: 60, h: 3600, d: 86400 }[unidad] || 3600;
  return valor * factor;
}

function generarToken(payload, expiresIn = JWT_EXPIRES_IN()) {
  const segundos = parsearDuracionSegundos(expiresIn);
  const expiraEnDate = new Date(Date.now() + segundos * 1000);

  if (jwtLib) {
    const token = jwtLib.sign(payload, JWT_SECRET(), { expiresIn });
    return { token, expiraEn: expiraEnDate.toISOString() };
  }

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + segundos;
  const body = Buffer.from(JSON.stringify({ ...payload, iat, exp })).toString('base64url');
  const firma = crypto
    .createHmac('sha256', JWT_SECRET())
    .update(`${header}.${body}`)
    .digest('base64url');

  return {
    token: `${header}.${body}.${firma}`,
    expiraEn: expiraEnDate.toISOString(),
  };
}

function decodificarToken(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Token inválido');
  }

  if (jwtLib) {
    return jwtLib.verify(token, JWT_SECRET());
  }

  const partes = token.split('.');
  if (partes.length !== 3) throw new Error('Formato de token inválido');
  const [header, body, firma] = partes;
  const firmaEsperada = crypto
    .createHmac('sha256', JWT_SECRET())
    .update(`${header}.${body}`)
    .digest('base64url');

  if (firma !== firmaEsperada) {
    throw new Error('Firma de token inválida');
  }

  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  const ahora = Math.floor(Date.now() / 1000);
  if (payload.exp && ahora >= payload.exp) {
    throw new Error('El token ha expirado');
  }
  return payload;
}

function hashTokenRecuperacion(tokenPlano) {
  return crypto.createHash('sha256').update(String(tokenPlano)).digest('hex');
}

function generarTokenRecuperacionPlano() {
  return crypto.randomBytes(24).toString('hex');
}

module.exports = {
  hashPassword,
  verificarPassword,
  generarToken,
  decodificarToken,
  hashTokenRecuperacion,
  generarTokenRecuperacionPlano,
  validarConfiguracionJwt,
};
