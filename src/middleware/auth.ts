import type { NextFunction, Request, Response } from 'express';
import { getUserRowByUid } from '../db/users.ts';
import {
  passesCookieCsrfCheck,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../lib/session.ts';
import { verifySupabaseAccessToken } from '../lib/supabase-auth.ts';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
  user_metadata?: Record<string, unknown>;
  authType: 'supabase' | 'password';
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';

  if (bearerToken) {
    if (bearerToken.startsWith('slx.')) {
      const payload = verifySessionToken(bearerToken);
      if (!payload) {
        res.status(401).json({ error: 'Não autorizado: sessão inválida ou expirada.' });
        return;
      }
      const userRow = await getUserRowByUid(payload.uid);
      if (!userRow) {
        res.status(401).json({ error: 'Não autorizado: conta não encontrada.' });
        return;
      }
      req.user = {
        uid: userRow.uid,
        email: userRow.email,
        email_verified: false,
        authType: 'password',
      };
      next();
      return;
    }

    const sbUser = await verifySupabaseAccessToken(bearerToken);
    if (!sbUser) {
      res.status(401).json({ error: 'Não autorizado: sessão inválida ou expirada.' });
      return;
    }

    req.user = {
      uid: sbUser.uid,
      email: sbUser.email,
      email_verified: sbUser.email_verified,
      user_metadata: sbUser.user_metadata,
      authType: 'supabase',
    };
    next();
    return;
  }

  const cookieToken =
    typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
      ? req.cookies[SESSION_COOKIE_NAME].trim()
      : '';

  if (cookieToken) {
    if (!passesCookieCsrfCheck(req)) {
      res.status(403).json({ error: 'Solicitação bloqueada por verificação de origem.' });
      return;
    }
    const payload = verifySessionToken(cookieToken);
    if (!payload) {
      res.status(401).json({ error: 'Não autorizado: sessão inválida ou expirada.' });
      return;
    }
    const userRow = await getUserRowByUid(payload.uid);
    if (!userRow) {
      res.status(401).json({ error: 'Não autorizado: conta não encontrada.' });
      return;
    }
    req.user = {
      uid: userRow.uid,
      email: userRow.email,
      email_verified: false,
      authType: 'password',
    };
    next();
    return;
  }

  res.status(401).json({ error: 'Não autorizado: token ausente.' });
};
