import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use('/api', express.json({ limit: '16kb' }));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

// Ephemeral HMAC key fallback in memory (never hardcoded, never written to disk)
const CHALLENGE_HMAC_SECRET =
  (process.env.AUTH_CHALLENGE_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const usedChallengeNonces = new Map<string, number>();
const rateLimitBuckets = new Map<string, number[]>();

const CHALLENGE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MIN_HUMAN_FILL_MS = 1200;

function cleanupSecurityMaps() {
  const now = Date.now();
  for (const [nonce, exp] of usedChallengeNonces.entries()) {
    if (exp <= now) usedChallengeNonces.delete(nonce);
  }
  for (const [key, timestamps] of rateLimitBuckets.entries()) {
    const fresh = timestamps.filter((t) => now - t < 15 * 60 * 1000);
    if (fresh.length === 0) rateLimitBuckets.delete(key);
    else rateLimitBuckets.set(key, fresh);
  }
}

setInterval(cleanupSecurityMaps, 60 * 1000).unref();

function getClientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return raw.slice(0, 64);
}

function checkRateLimit(
  ip: string,
  action: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const now = Date.now();
  const key = `${ip}:${action}`;
  const existing = (rateLimitBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (existing.length >= maxAttempts) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  existing.push(now);
  rateLimitBuckets.set(key, existing);
  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxAttempts - existing.length) };
}

function getCaptchaConfig() {
  const recaptchaSiteKey = (process.env.RECAPTCHA_SITE_KEY || '').trim();
  const recaptchaSecretKey = (process.env.RECAPTCHA_SECRET_KEY || '').trim();
  const turnstileSiteKey = (process.env.TURNSTILE_SITE_KEY || '').trim();
  const turnstileSecretKey = (process.env.TURNSTILE_SECRET_KEY || '').trim();

  if (recaptchaSiteKey && recaptchaSecretKey) {
    return { mode: 'recaptcha' as const, siteKey: recaptchaSiteKey, secretKey: recaptchaSecretKey };
  }
  if (turnstileSiteKey && turnstileSecretKey) {
    return { mode: 'turnstile' as const, siteKey: turnstileSiteKey, secretKey: turnstileSecretKey };
  }
  return { mode: 'solvex-shield' as const, siteKey: '', secretKey: '' };
}

function signChallengePayload(payloadB64: string): string {
  return crypto.createHmac('sha256', CHALLENGE_HMAC_SECRET).update(payloadB64).digest('hex');
}

function generateShieldChallenge() {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CHALLENGE_ALPHABET[crypto.randomInt(0, CHALLENGE_ALPHABET.length)];
  }
  const nonce = crypto.randomBytes(12).toString('hex');
  const issuedAt = Date.now();
  const expiresAt = issuedAt + CHALLENGE_TTL_MS;
  const codeHash = crypto
    .createHmac('sha256', CHALLENGE_HMAC_SECRET)
    .update(`${nonce}:${code}`)
    .digest('hex');
  const payloadB64 = Buffer.from(JSON.stringify({ nonce, issuedAt, expiresAt, codeHash })).toString(
    'base64url'
  );
  const signature = signChallengePayload(payloadB64);
  return {
    token: `${payloadB64}.${signature}`,
    code,
    expiresAt,
  };
}

function verifyShieldChallenge(
  token: string,
  answer: string
): { ok: boolean; error?: string } {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return { ok: false, error: 'Desafio de segurança inválido.' };
  const [payloadB64, sigHex] = parts;
  const expectedSig = signChallengePayload(payloadB64);
  if (
    sigHex.length !== expectedSig.length ||
    !crypto.timingSafeEqual(Buffer.from(sigHex, 'utf8'), Buffer.from(expectedSig, 'utf8'))
  ) {
    return { ok: false, error: 'Assinatura do desafio de segurança inválida.' };
  }

  let payload: { nonce?: string; issuedAt?: number; expiresAt?: number; codeHash?: string };
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Falha ao ler desafio de segurança.' };
  }

  const now = Date.now();
  if (!payload.nonce || !payload.expiresAt || !payload.issuedAt || !payload.codeHash) {
    return { ok: false, error: 'Desafio de segurança incompleto.' };
  }
  if (now > payload.expiresAt) {
    return { ok: false, error: 'Código de verificação expirado. Clique em atualizar.' };
  }
  if (usedChallengeNonces.has(payload.nonce)) {
    return { ok: false, error: 'Este código já foi utilizado. Gere um novo desafio.' };
  }
  if (now - payload.issuedAt < MIN_HUMAN_FILL_MS) {
    return { ok: false, error: 'Aguarde um instante antes de enviar novamente.' };
  }

  const cleanAnswer = String(answer || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!cleanAnswer || cleanAnswer.length !== 6) {
    return { ok: false, error: 'Digite os 6 caracteres do código de verificação.' };
  }

  const answerHash = crypto
    .createHmac('sha256', CHALLENGE_HMAC_SECRET)
    .update(`${payload.nonce}:${cleanAnswer}`)
    .digest('hex');

  const match =
    answerHash.length === payload.codeHash.length &&
    crypto.timingSafeEqual(Buffer.from(answerHash, 'utf8'), Buffer.from(payload.codeHash, 'utf8'));

  if (!match) {
    return { ok: false, error: 'Código de verificação incorreto. Tente novamente.' };
  }

  usedChallengeNonces.set(payload.nonce, payload.expiresAt);
  return { ok: true };
}

function getRuntimeSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  return { url, key };
}

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), geolocation=(), microphone=(self), display-capture=(self)'
  );
  if (isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const uploadsDir = path.join(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

app.use(
  express.static(path.join(process.cwd(), 'public'), {
    maxAge: '7d',
    etag: true,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.css') || filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
    },
  })
);
app.use(
  '/uploads',
  express.static(uploadsDir, {
    maxAge: '30d',
    immutable: true,
    etag: true,
  })
);

app.get('/api/health', (_req: Request, res: Response) => {
  const { url, key } = getRuntimeSupabaseConfig();
  res.json({
    ok: true,
    siteName: (process.env.SITE_NAME || '').trim() || 'Solvex Cybersecurity',
    version: '1.0',
    supabaseConfigured: Boolean(url && key),
  });
});

app.get('/api/auth/security-config', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const captcha = getCaptchaConfig();
  res.json({
    mode: captcha.mode,
    siteKey: captcha.siteKey,
  });
});

app.get('/api/auth/challenge', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const ip = getClientIp(req);
  const limit = checkRateLimit(ip, 'challenge_issue', 40, 5 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      ok: false,
      error: `Muitas solicitações. Aguarde ${limit.retryAfterSec}s para gerar novo código.`,
      retryAfterSec: limit.retryAfterSec,
    });
    return;
  }
  const challenge = generateShieldChallenge();
  res.json({
    ok: true,
    mode: 'solvex-shield',
    token: challenge.token,
    code: challenge.code,
    expiresAt: challenge.expiresAt,
  });
});

app.post('/api/auth/verify-security', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const ip = getClientIp(req);
  const body = (req.body || {}) as {
    action?: string;
    honeypot?: string;
    challengeToken?: string;
    challengeAnswer?: string;
    providerToken?: string;
  };

  const action =
    body.action === 'register' || body.action === 'reset' ? body.action : 'login';

  // 1. Silent honeypot rejection
  if (typeof body.honeypot === 'string' && body.honeypot.trim().length > 0) {
    res.status(400).json({ ok: false, error: 'Solicitação bloqueada pelo filtro anti-bot.' });
    return;
  }

  // 2. Server-side sliding-window rate limit per IP & action
  const maxByAction = action === 'login' ? 12 : action === 'register' ? 8 : 6;
  const limit = checkRateLimit(ip, `auth_${action}`, maxByAction, 10 * 60 * 1000);
  if (!limit.allowed) {
    res.status(429).json({
      ok: false,
      error: `Limite de tentativas atingido. Aguarde ${limit.retryAfterSec}s e tente novamente.`,
      retryAfterSec: limit.retryAfterSec,
    });
    return;
  }

  const captcha = getCaptchaConfig();

  // 3a. External Google reCAPTCHA v2 verification
  if (captcha.mode === 'recaptcha') {
    const token = String(body.providerToken || '').trim();
    if (!token) {
      res.status(400).json({ ok: false, error: 'Confirme o reCAPTCHA para continuar.' });
      return;
    }
    try {
      const form = new URLSearchParams({
        secret: captcha.secretKey,
        response: token,
        remoteip: ip,
      });
      const verifyRes = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const verifyData = (await verifyRes.json()) as { success?: boolean };
      if (!verifyData.success) {
        res.status(400).json({ ok: false, error: 'Falha ao validar reCAPTCHA. Tente novamente.' });
        return;
      }
      res.json({ ok: true, mode: 'recaptcha', remaining: limit.remaining });
      return;
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Serviço reCAPTCHA temporariamente indisponível. Tente novamente.',
      });
      return;
    }
  }

  // 3b. External Cloudflare Turnstile verification
  if (captcha.mode === 'turnstile') {
    const token = String(body.providerToken || '').trim();
    if (!token) {
      res.status(400).json({ ok: false, error: 'Confirme a verificação de segurança para continuar.' });
      return;
    }
    try {
      const form = new URLSearchParams({
        secret: captcha.secretKey,
        response: token,
        remoteip: ip,
      });
      const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const verifyData = (await verifyRes.json()) as { success?: boolean };
      if (!verifyData.success) {
        res.status(400).json({ ok: false, error: 'Falha na verificação Turnstile. Tente novamente.' });
        return;
      }
      res.json({ ok: true, mode: 'turnstile', remaining: limit.remaining });
      return;
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Serviço Turnstile temporariamente indisponível. Tente novamente.',
      });
      return;
    }
  }

  // 3c. Built-in Solvex Shield HMAC-signed single-use challenge
  const check = verifyShieldChallenge(
    String(body.challengeToken || ''),
    String(body.challengeAnswer || '')
  );
  if (!check.ok) {
    res.status(400).json({ ok: false, error: check.error || 'Código de verificação inválido.' });
    return;
  }

  res.json({ ok: true, mode: 'solvex-shield', remaining: limit.remaining });
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ ok: false, error: 'Endpoint não encontrado.' });
});

async function startServer() {
  if (!isProd) {
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    accept() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
    data: {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
    });
    app.use((req, res, next) => {
      const reqPath = req.path;
      if (reqPath === '/manifest.webmanifest') {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      } else if (reqPath === '/dev-sw.js' || reqPath === '/sw.js') {
        res.setHeader('Service-Worker-Allowed', '/');
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distClientDir = path.join(process.cwd(), 'dist', 'client');
    const distIndexPath = path.join(distClientDir, 'index.html');
    const renderProdHtml = () => {
      let html = fs.readFileSync(distIndexPath, 'utf-8');
      const { url, key } = getRuntimeSupabaseConfig();
      if (url && key) {
        const serializedConfig = JSON.stringify({
          SUPABASE_URL: url,
          SUPABASE_PUBLISHABLE_KEY: key,
        }).replace(/</g, '\\u003c');
        const runtimePayload = `window.__SOLVEX_CONFIG__=${serializedConfig};`;
        if (/window\.__SOLVEX_CONFIG__=\{[^;]*\};/.test(html)) {
          html = html.replace(/window\.__SOLVEX_CONFIG__=\{[^;]*\};/, runtimePayload);
        } else {
          html = html.replace('<head>', `<head><script type="text/javascript">${runtimePayload}</script>`);
        }
      }
      return html;
    };

    app.get('/index.html', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.type('text/html').send(renderProdHtml());
    });
    app.use(
      '/assets',
      express.static(path.join(distClientDir, 'assets'), {
        maxAge: '365d',
        immutable: true,
      })
    );
    app.use(
      express.static(distClientDir, {
        index: false,
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (filePath.endsWith('sw.js')) {
            res.setHeader('Service-Worker-Allowed', '/');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (filePath.endsWith('registerSW.js') || filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.type('text/html').send(renderProdHtml());
    });
  }

  const server = app.listen(PORT, HOST, () => {
    const { url, key } = getRuntimeSupabaseConfig();
    console.log(
      `Solvex Cybersecurity server listening on http://${HOST}:${PORT} (supabaseConfigured=${Boolean(url && key)})`
    );
    if (!url || !key) {
      console.warn(
        'AVISO: SUPABASE_URL e/ou SUPABASE_PUBLISHABLE_KEY não estão definidas neste ambiente.'
      );
    }
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start Solvex server:', err);
  process.exit(1);
});
