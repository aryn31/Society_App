import pg from 'pg';
import { migrate } from '../src/database/migrations.js';
import { TEST_DB, withDatabase } from './env.js';

export default async function setup() {
  const adminUrl = process.env.DATABASE_ADMIN_URL!;
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await client.query(`CREATE DATABASE ${TEST_DB}`);
  await client.end();
  await migrate(withDatabase(adminUrl, TEST_DB), process.env.APP_DB_PASSWORD!);
}
