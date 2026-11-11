require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const prisma = require('../src/config/db');

(async () => {
  try {
    await prisma.$connect();
    console.log('CONEXION_OK');
    const tablas = await prisma.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
    console.log('TABLAS:', tablas.map((t) => t.table_name).join(', ') || '(ninguna)');
  } catch (e) {
    console.log('ERROR:', e.message.split('\n').slice(-3).join(' '));
  } finally {
    await prisma.$disconnect();
  }
})();
