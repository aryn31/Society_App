// Points the app at a throwaway database, using the secrets in .env.
try {
  process.loadEnvFile('.env');
} catch {
  // Variables may come from the environment instead.
}

export const TEST_DB = 'societyhub_test';

export function withDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}
