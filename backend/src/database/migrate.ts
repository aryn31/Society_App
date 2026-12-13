import { requireEnv } from '../config.js';
import { migrate } from './migrations.js';

const applied = await migrate(requireEnv('DATABASE_ADMIN_URL'), requireEnv('APP_DB_PASSWORD'));
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date');
