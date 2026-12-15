const BASE = import.meta.env.VITE_API_URL ?? '/v1';
export const REFRESH_KEY = 'sh.refresh';
/** Changes on every sign-in, so other tabs can reload as the new user. */
export const LOGIN_KEY = 'sh.login';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: string[] = [],
  ) {
    super(message);
  }
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

let accessToken: string | null = null;
let refreshing: Promise<void> | null = null;
let onSignedOut = () => {};

export const setSignedOutHandler = (handler: () => void) => {
  onSignedOut = handler;
};

export const hasSession = () => localStorage.getItem(REFRESH_KEY) !== null;

export function clearSession() {
  accessToken = null;
  localStorage.removeItem(REFRESH_KEY);
}

async function send(path: string, method: string, body: unknown, token: string | null) {
  // Files go as form data; the browser sets that content type itself.
  const form = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      headers: {
        ...(body !== undefined && !form && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.');
  }
  const text = await response.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error?.message ?? 'The server is not responding. Try again.',
      data?.error?.details,
    );
  }
  return data;
}

/**
 * The server ends a session if a refresh token is used twice. So only one
 * refresh runs at a time: one promise per tab, and a browser lock across tabs.
 */
function refresh(): Promise<void> {
  refreshing ??= withLock(async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) throw new ApiError(401, 'Sign in required');
    try {
      store(await send('/auth/refresh', 'POST', { refreshToken }, null));
    } catch (error) {
      // Keep the session through outages; drop it only if it was rejected.
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
        onSignedOut();
      }
      throw error;
    }
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function withLock(work: () => Promise<void>): Promise<void> {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('sh.refresh', work) : work();
}

function store(tokens: Tokens) {
  accessToken = tokens.accessToken;
  localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

/** For signed-in calls: renews the access token when needed, then retries once. */
export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!accessToken) await refresh();
  const used = accessToken;
  try {
    return await send(path, method, body, used);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    // Another request may already have renewed the token.
    if (accessToken === used) await refresh();
    return send(path, method, body, accessToken);
  }
}

/** For calls that need no session. A 401 here is an answer, not an expiry. */
export const publicApi = (path: string, body: unknown): Promise<void> =>
  send(path, 'POST', body, null);

export async function signIn(email: string, password: string, code?: string) {
  store(await send('/auth/login', 'POST', { email, password, ...(code && { code }) }, null));
  localStorage.setItem(LOGIN_KEY, String(Date.now()));
}

export async function signOut() {
  try {
    await api('/auth/logout', 'POST');
  } finally {
    clearSession();
  }
}

/** Downloads a file the server generates (PDF, CSV) using the signed-in session. */
export async function download(path: string, filename: string): Promise<void> {
  if (!accessToken) await refresh();
  let response = await fetch(BASE + path, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (response.status === 401) {
    await refresh();
    response = await fetch(BASE + path, { headers: { Authorization: `Bearer ${accessToken}` } });
  }
  if (!response.ok) {
    let message = 'The file could not be downloaded.';
    try {
      message = (await response.json()).error?.message ?? message;
    } catch { /* keep the default */ }
    throw new ApiError(response.status, message);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
