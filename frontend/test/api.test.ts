import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k),
});

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

/** A server that rotates refresh tokens and accepts only the latest access token. */
function fakeServer(refreshStatus = 200) {
  const state = { version: 1, refreshes: 0, expired: false };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url === '/v1/auth/refresh') {
      state.refreshes++;
      if (refreshStatus !== 200) return reply(refreshStatus, { error: { message: 'no' } });
      state.version++;
      state.expired = false;
      return reply(200, { accessToken: `a${state.version}`, refreshToken: `r${state.version}` });
    }
    const token = (init.headers as Record<string, string>).Authorization;
    return !state.expired && token === `Bearer a${state.version}`
      ? reply(200, { ok: true })
      : reply(401, { error: { message: 'expired' } });
  }));
  return state;
}

let client: typeof import('../src/api');

beforeEach(async () => {
  vi.resetModules();
  storage.clear();
  storage.set('sh.refresh', 'r1');
  client = await import('../src/api');
});

describe('session refresh', () => {
  it('refreshes once for many simultaneous requests', async () => {
    const server = fakeServer();
    await Promise.all([client.api('/me'), client.api('/me'), client.api('/me')]);
    expect(server.refreshes).toBe(1);
    server.expired = true;
    await Promise.all([client.api('/me'), client.api('/me')]);
    expect(server.refreshes).toBe(2);
    expect(storage.get('sh.refresh')).toBe('r3');
  });

  it('signs out only when the refresh token is rejected', async () => {
    const signedOut = vi.fn();
    fakeServer(500);
    client.setSignedOutHandler(signedOut);
    await expect(client.api('/me')).rejects.toMatchObject({ status: 500 });
    expect(client.hasSession()).toBe(true);
    fakeServer(401);
    await expect(client.api('/me')).rejects.toMatchObject({ status: 401 });
    expect(client.hasSession()).toBe(false);
    expect(signedOut).toHaveBeenCalledOnce();
  });
});
