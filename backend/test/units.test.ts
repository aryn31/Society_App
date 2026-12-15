import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { base32Encode, decrypt, encrypt, matchTotp, totpAt } from '../src/common/crypto.js';

describe('crypto', () => {
  it('matches the RFC 6238 test vectors', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(totpAt(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(matchTotp(secret, '287082', 59_000)).toBe(1);
    expect(matchTotp(secret, '287082', 200_000)).toBeNull();
  });

  it('detects tampering with encrypted values', () => {
    const key = Buffer.alloc(32, 7);
    const sealed = Buffer.from(encrypt('secret', key), 'base64');
    expect(decrypt(sealed.toString('base64'), key)).toBe('secret');
    sealed[sealed.length - 1]! ^= 1;
    expect(() => decrypt(sealed.toString('base64'), key)).toThrow();
  });
});

// A module may use another only through its index.ts.
describe('module boundaries', () => {
  it('has no imports of another module’s internals', () => {
    const src = resolve('src');
    const modules = ['access', 'audit', 'auth', 'billing', 'database', 'joining', 'mail', 'plans', 'property', 'societies'];
    const exempt = new Set(['database/migrate.js', 'database/migrations.js']);
    const broken: string[] = [];
    for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.ts')) continue;
      for (const [, path] of readFileSync(join(src, file), 'utf8').matchAll(/from '(\.[^']+)'/g)) {
        const target = relative(src, resolve(src, dirname(file), path!));
        const module = target.split('/')[0]!;
        if (!modules.includes(module) || file.startsWith(`${module}/`) || exempt.has(target)) continue;
        if (target !== `${module}/index.js`) broken.push(`${file} -> ${target}`);
      }
    }
    expect(broken).toEqual([]);
  });
});
