// Writes a local .env with random secrets. Never overwrites an existing one.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const secret = () => randomBytes(24).toString('hex');
const owner = secret();
const app = secret();

const env = `NODE_ENV=development
PORT=3100
APP_URL=http://localhost:5173
POSTGRES_PASSWORD=${owner}
APP_DB_PASSWORD=${app}
DATABASE_ADMIN_URL=postgres://societyhub_owner:${owner}@127.0.0.1:5440/societyhub
DATABASE_URL=postgres://societyhub_app:${app}@127.0.0.1:5440/societyhub
JWT_SECRET=${secret()}
ENCRYPTION_KEY=${randomBytes(32).toString('base64')}
`;

try {
  writeFileSync('.env', env, { flag: 'wx', mode: 0o600 });
  console.log('Created .env');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env already exists, left unchanged');
}
