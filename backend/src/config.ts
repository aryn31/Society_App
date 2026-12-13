export const CONFIG = Symbol('CONFIG');

export interface Config {
  production: boolean;
  port: number;
  appUrl: string;
  databaseUrl: string;
  jwtSecret: string;
  encryptionKey: Buffer;
  /** Local development only: a fixed sign-in code for the sample platform owner. */
  devOwnerCode?: string;
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function loadConfig(): Config {
  const encryptionKey = Buffer.from(requireEnv('ENCRYPTION_KEY'), 'base64');
  if (encryptionKey.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes, base64');
  const jwtSecret = requireEnv('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  return {
    production: process.env.NODE_ENV === 'production',
    port: Number(process.env.PORT ?? 3100),
    appUrl: requireEnv('APP_URL'),
    databaseUrl: requireEnv('DATABASE_URL'),
    jwtSecret,
    encryptionKey,
    // Ignored unless NODE_ENV is exactly "development".
    devOwnerCode: process.env.NODE_ENV === 'development' ? process.env.DEV_OWNER_CODE : undefined,
  };
}
