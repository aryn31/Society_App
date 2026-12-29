import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import * as client from './api';
import { resetMenu } from './menuState';
import type { Me } from './types';

interface Session {
  me: Me | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string, code?: string) => Promise<void>;
  signOut: () => Promise<void>;
  forget: () => void;
  reload: () => Promise<void>;
}

const Context = createContext<Session | null>(null);

export const useSession = () => {
  const session = useContext(Context);
  if (!session) throw new Error('SessionProvider is missing');
  return session;
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(client.hasSession);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      setMe(await client.api<Me>('/me'));
    } catch (cause) {
      if (!(cause instanceof client.ApiError) || cause.status !== 401) {
        setError((cause as Error).message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    client.setSignedOutHandler(() => setMe(null));
    if (client.hasSession()) void reload();
    const onStorage = (event: StorageEvent) => {
      if (event.key === client.LOGIN_KEY) window.location.reload();
      if (event.key === client.REFRESH_KEY && event.newValue === null) {
        client.clearSession();
        setMe(null);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [reload]);

  const signIn = async (email: string, password: string, code?: string) => {
    await client.signIn(email, password, code);
    resetMenu();
    await reload();
  };
  const signOut = async () => {
    await client.signOut().catch(() => {});
    resetMenu();
    setMe(null);
  };
  const forget = useCallback(() => {
    client.clearSession();
    resetMenu();
    setMe(null);
  }, []);

  return (
    <Context.Provider value={{ me, loading, error, signIn, signOut, forget, reload }}>
      {children}
    </Context.Provider>
  );
}
