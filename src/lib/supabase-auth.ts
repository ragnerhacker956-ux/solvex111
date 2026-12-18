import crypto from 'node:crypto';

export interface VerifiedSupabaseUser {
  uid: string;
  email?: string;
  email_verified: boolean;
  user_metadata: Record<string, unknown>;
}

interface CachedTokenEntry {
  user: VerifiedSupabaseUser;
  expiresAtMs: number;
}

const TOKEN_CACHE_MAX = 1000;
const TOKEN_CACHE_TTL_MS = 60 * 1000;
const verifiedTokenCache = new Map<string, CachedTokenEntry>();

function getSupabaseServerConfig(): { url: string; publishableKey: string } {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  return { url, publishableKey };
}

function readJwtExpiryMs(jwt: string): number {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return Date.now() + TOKEN_CACHE_TTL_MS;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      exp?: unknown;
    };
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
  } catch {
    // Fall back to short default TTL
  }
  return Date.now() + TOKEN_CACHE_TTL_MS;
}

export async function verifySupabaseAccessToken(
  accessToken: string
): Promise<VerifiedSupabaseUser | null> {
  const token = accessToken.trim();
  if (!token) return null;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  const cached = verifiedTokenCache.get(tokenHash);
  if (cached && cached.expiresAtMs > now) {
    return cached.user;
  }
  if (cached) {
    verifiedTokenCache.delete(tokenHash);
  }

  const { url, publishableKey } = getSupabaseServerConfig();
  if (!url || !publishableKey) {
    console.error('[Supabase Auth] SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY missing.');
    return null;
  }

  try {
    const response = await fetch(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      id?: unknown;
      email?: unknown;
      email_confirmed_at?: unknown;
      confirmed_at?: unknown;
      user_metadata?: unknown;
    };

    if (typeof data.id !== 'string' || !data.id) {
      return null;
    }

    const user: VerifiedSupabaseUser = {
      uid: data.id,
      email: typeof data.email === 'string' ? data.email : undefined,
      email_verified: Boolean(data.email_confirmed_at || data.confirmed_at),
      user_metadata:
        data.user_metadata && typeof data.user_metadata === 'object'
          ? (data.user_metadata as Record<string, unknown>)
          : {},
    };

    const jwtExpMs = readJwtExpiryMs(token);
    if (jwtExpMs > now) {
      if (verifiedTokenCache.size >= TOKEN_CACHE_MAX) {
        const oldestKey = verifiedTokenCache.keys().next().value;
        if (oldestKey) verifiedTokenCache.delete(oldestKey);
      }
      verifiedTokenCache.set(tokenHash, {
        user,
        expiresAtMs: Math.min(jwtExpMs, now + TOKEN_CACHE_TTL_MS),
      });
    }

    return user;
  } catch (error) {
    console.error('[Supabase Auth] Error verifying access token:', error);
    return null;
  }
}
