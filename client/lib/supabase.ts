import { createClient, type AuthChangeEvent, type Session, type User } from '@supabase/supabase-js';

const runtimeConfig = (
  globalThis as {
    __SOLVEX_CONFIG__?: {
      SUPABASE_URL?: string;
      SUPABASE_PUBLISHABLE_KEY?: string;
    };
  }
).__SOLVEX_CONFIG__;

export const supabaseUrl = (
  runtimeConfig?.SUPABASE_URL ||
  (typeof process !== 'undefined' ? process.env?.SUPABASE_URL : '') ||
  ''
).trim();
export const supabasePublishableKey = (
  runtimeConfig?.SUPABASE_PUBLISHABLE_KEY ||
  (typeof process !== 'undefined' ? process.env?.SUPABASE_PUBLISHABLE_KEY : '') ||
  ''
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

if (!isSupabaseConfigured) {
  console.warn(
    'Supabase não configurado: defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no ambiente de hospedagem.'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabasePublishableKey || 'placeholder-key',
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  }
);

export type SupabaseUser = User;
export type SupabaseSession = Session;
export type SupabaseAuthEvent = AuthChangeEvent;

export interface SupabaseAuthProviderSettings {
  email: boolean;
  google: boolean;
  mailerAutoconfirm: boolean;
}

export async function fetchSupabaseAuthProviders(): Promise<SupabaseAuthProviderSettings> {
  if (!supabaseUrl || !supabasePublishableKey) {
    return { email: true, google: false, mailerAutoconfirm: false };
  }
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: {
        apikey: supabasePublishableKey,
      },
    });
    if (!res.ok) {
      return { email: true, google: false, mailerAutoconfirm: false };
    }
    const data = (await res.json()) as {
      external?: { email?: boolean; google?: boolean };
      mailer_autoconfirm?: boolean;
    };
    return {
      email: data.external?.email !== false,
      google: Boolean(data.external?.google),
      mailerAutoconfirm: Boolean(data.mailer_autoconfirm),
    };
  } catch {
    return { email: true, google: false, mailerAutoconfirm: false };
  }
}

export const SESSION_EXPIRED_EVENT = 'solvex:session-expired';

export function isRetryableAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: string; status?: number; message?: string };
  const name = String(e.name || '');
  const msg = String(e.message || '').toLowerCase();
  const status = typeof e.status === 'number' ? e.status : -1;
  if (name === 'AuthRetryableFetchError') return true;
  if (status === 0 || status >= 500 || status === 429) return true;
  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network error') ||
    msg.includes('timeout') ||
    msg.includes('abort')
  ) {
    return true;
  }
  return false;
}

let lastSessionExpiredDispatch = 0;

export function notifySessionExpired(): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastSessionExpiredDispatch < 3000) return;
  lastSessionExpiredDispatch = now;
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}

let inFlightSessionRefresh: Promise<{ session: Session | null; error: unknown | null }> | null =
  null;

async function refreshSupabaseSessionDedup(): Promise<{
  session: Session | null;
  error: unknown | null;
}> {
  if (inFlightSessionRefresh) {
    return inFlightSessionRefresh;
  }
  const task = (async () => {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error || !data.session?.access_token) {
        return { session: null, error: error || null };
      }
      return { session: data.session, error: null };
    } catch (err) {
      return { session: null, error: err };
    } finally {
      inFlightSessionRefresh = null;
    }
  })();
  inFlightSessionRefresh = task;
  return task;
}

export async function ensureSupabaseSession(options?: {
  forceRefresh?: boolean;
}): Promise<Session> {
  const forceRefresh = Boolean(options?.forceRefresh);

  if (!forceRefresh) {
    const { data, error } = await supabase.auth.getSession();
    if (data.session?.access_token && data.session?.user) {
      return data.session;
    }
    if (error && isRetryableAuthError(error)) {
      throw new Error('Falha temporária de conexão com o servidor. Tente novamente em instantes.');
    }
  }

  const { session: refreshed, error: refreshError } = await refreshSupabaseSessionDedup();
  if (refreshed?.access_token && refreshed.user) {
    return refreshed;
  }

  if (refreshError && isRetryableAuthError(refreshError)) {
    throw new Error('Falha temporária de conexão com o servidor. Tente novamente em instantes.');
  }

  if (forceRefresh) {
    const { data: current } = await supabase.auth.getSession();
    if (current.session?.access_token && current.session?.user) {
      return current.session;
    }
  }

  notifySessionExpired();
  throw new Error('Sua sessão expirou. Faça login novamente para continuar.');
}

export async function getActiveAuthHeaderValue(): Promise<string> {
  const session = await ensureSupabaseSession();
  return `Bearer ${session.access_token}`;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const authorization = await getActiveAuthHeaderValue();
  const headers = new Headers(init.headers);
  headers.set('Authorization', authorization);
  headers.set('X-Requested-With', 'SolvexSPA');
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers, credentials: 'include' });
}

export async function signInWithSupabaseGoogle(): Promise<void> {
  const redirectTo = `${window.location.origin}/home`;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) {
    throw error;
  }
}

export async function signOutSupabase(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw error;
  }
}
