import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';

export type SecurityCheckMode = 'recaptcha' | 'turnstile' | 'solvex-shield';

export interface AuthSecurityPayload {
  mode: SecurityCheckMode;
  challengeToken: string;
  challengeAnswer: string;
  providerToken: string;
}

export interface AuthSecurityCheckHandle {
  reset: () => void;
  getPayload: () => AuthSecurityPayload;
  validateClientSide: () => string | null;
}

interface AuthSecurityCheckProps {
  disabled?: boolean;
  resetKey?: number;
  inputId?: string;
}

interface SecurityConfigResponse {
  mode?: SecurityCheckMode;
  siteKey?: string;
}

interface ChallengeResponse {
  ok?: boolean;
  token?: string;
  code?: string;
  expiresAt?: number;
  error?: string;
}

declare global {
  interface Window {
    grecaptcha?: {
      ready: (cb: () => void) => void;
      render: (
        container: HTMLElement,
        params: {
          sitekey: string;
          theme?: 'dark' | 'light';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => number;
      reset: (widgetId?: number) => void;
    };
    turnstile?: {
      render: (
        container: HTMLElement,
        params: {
          sitekey: string;
          theme?: 'dark' | 'light' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

function loadExternalScript(src: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('script_load_failed')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.addEventListener(
      'load',
      () => {
        script.dataset.loaded = 'true';
        resolve();
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        script.remove();
        reject(new Error('script_load_failed'));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface ShieldSvgProps {
  code: string;
  nonceKey: string;
}

const ShieldChallengeSvg: React.FC<ShieldSvgProps> = ({ code, nonceKey }) => {
  const visual = useMemo(() => {
    const baseSeed = hashSeed(`${nonceKey}:${code}`);
    const pseudo = (idx: number) => {
      const val = Math.sin(baseSeed * 0.001 + idx * 12.9898) * 43758.5453;
      return val - Math.floor(val);
    };

    const lines = Array.from({ length: 6 }, (_, i) => ({
      id: `l-${i}`,
      x1: Math.round(pseudo(i * 4 + 1) * 20),
      y1: Math.round(8 + pseudo(i * 4 + 2) * 40),
      x2: Math.round(200 + pseudo(i * 4 + 3) * 20),
      y2: Math.round(8 + pseudo(i * 4 + 4) * 40),
      stroke: i % 2 === 0 ? 'rgba(220, 38, 38, 0.36)' : 'rgba(148, 163, 184, 0.28)',
      width: (0.8 + pseudo(i * 5 + 9) * 0.9).toFixed(2),
    }));

    const dots = Array.from({ length: 24 }, (_, i) => ({
      id: `d-${i}`,
      cx: Math.round(10 + pseudo(i * 3 + 30) * 200),
      cy: Math.round(6 + pseudo(i * 3 + 31) * 44),
      r: (0.7 + pseudo(i * 3 + 32) * 1.1).toFixed(2),
    }));

    const chars = code.split('').map((ch, idx) => {
      const x = 28 + idx * 32 + Math.round((pseudo(idx * 7 + 80) - 0.5) * 6);
      const y = 35 + Math.round((pseudo(idx * 7 + 81) - 0.5) * 8);
      const rot = Math.round((pseudo(idx * 7 + 82) - 0.5) * 26);
      const fill = idx % 2 === 0 ? '#f8fafc' : '#e2e8f0';
      return { id: `c-${idx}`, ch, x, y, rot, fill };
    });

    return { lines, dots, chars };
  }, [code, nonceKey]);

  return (
    <svg
      viewBox="0 0 220 56"
      className="sx-captcha-svg"
      role="img"
      aria-label="Código de verificação anti-bot"
    >
      <defs>
        <linearGradient id="sxShieldBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0d1118" />
          <stop offset="50%" stopColor="#151b26" />
          <stop offset="100%" stopColor="#1a1218" />
        </linearGradient>
      </defs>
      <rect width="220" height="56" rx="8" fill="url(#sxShieldBg)" />
      {visual.lines.map((line) => (
        <line
          key={line.id}
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          stroke={line.stroke}
          strokeWidth={line.width}
        />
      ))}
      {visual.dots.map((dot) => (
        <circle
          key={dot.id}
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
          fill="rgba(226, 232, 240, 0.22)"
        />
      ))}
      {visual.chars.map((item) => (
        <text
          key={item.id}
          x={item.x}
          y={item.y}
          fill={item.fill}
          fontSize="24"
          fontWeight="700"
          fontFamily="'JetBrains Mono', monospace"
          textAnchor="middle"
          transform={`rotate(${item.rot} ${item.x} ${item.y})`}
        >
          {item.ch}
        </text>
      ))}
    </svg>
  );
};

export const AuthSecurityCheck = forwardRef<AuthSecurityCheckHandle, AuthSecurityCheckProps>(
  ({ disabled = false, resetKey = 0, inputId = 'auth-security-code' }, ref) => {
    const [mode, setMode] = useState<SecurityCheckMode>('solvex-shield');
    const [siteKey, setSiteKey] = useState('');
    const [configLoaded, setConfigLoaded] = useState(false);

    const [challengeToken, setChallengeToken] = useState('');
    const [challengeCode, setChallengeCode] = useState('');
    const [challengeAnswer, setChallengeAnswer] = useState('');
    const [challengeLoading, setChallengeLoading] = useState(false);
    const [widgetError, setWidgetError] = useState<string | null>(null);

    const [providerToken, setProviderToken] = useState('');
    const widgetContainerRef = useRef<HTMLDivElement | null>(null);
    const recaptchaWidgetIdRef = useRef<number | null>(null);
    const turnstileWidgetIdRef = useRef<string | null>(null);

    const fetchShieldChallenge = useCallback(async () => {
      setChallengeLoading(true);
      setWidgetError(null);
      setChallengeAnswer('');
      try {
        const res = await fetch('/api/auth/challenge', {
          method: 'GET',
          cache: 'no-store',
        });
        const data = (await res.json()) as ChallengeResponse;
        if (!res.ok || !data.ok || !data.token || !data.code) {
          setWidgetError(data.error || 'Não foi possível gerar o desafio de segurança.');
          setChallengeToken('');
          setChallengeCode('');
          return;
        }
        setChallengeToken(data.token);
        setChallengeCode(data.code);
      } catch {
        setWidgetError('Falha ao conectar com a verificação de segurança.');
        setChallengeToken('');
        setChallengeCode('');
      } finally {
        setChallengeLoading(false);
      }
    }, []);

    const resetChallenge = useCallback(() => {
      setWidgetError(null);
      if (mode === 'recaptcha') {
        setProviderToken('');
        if (window.grecaptcha && recaptchaWidgetIdRef.current !== null) {
          try {
            window.grecaptcha.reset(recaptchaWidgetIdRef.current);
          } catch {
            // noop
          }
        }
        return;
      }
      if (mode === 'turnstile') {
        setProviderToken('');
        if (window.turnstile && turnstileWidgetIdRef.current !== null) {
          try {
            window.turnstile.reset(turnstileWidgetIdRef.current);
          } catch {
            // noop
          }
        }
        return;
      }
      void fetchShieldChallenge();
    }, [fetchShieldChallenge, mode]);

    useImperativeHandle(
      ref,
      () => ({
        reset: resetChallenge,
        getPayload: () => ({
          mode,
          challengeToken,
          challengeAnswer: challengeAnswer.trim().toUpperCase(),
          providerToken,
        }),
        validateClientSide: () => {
          if (mode === 'recaptcha') {
            return providerToken ? null : 'Confirme o reCAPTCHA antes de continuar.';
          }
          if (mode === 'turnstile') {
            return providerToken ? null : 'Confirme a verificação anti-bot antes de continuar.';
          }
          if (!challengeToken || !challengeCode) {
            return 'Aguarde o código de verificação carregar ou clique em atualizar.';
          }
          const clean = challengeAnswer.trim().toUpperCase().replace(/\s+/g, '');
          if (clean.length !== 6) {
            return 'Digite os 6 caracteres exibidos no desafio de verificação.';
          }
          return null;
        },
      }),
      [challengeAnswer, challengeCode, challengeToken, mode, providerToken, resetChallenge]
    );

    // Load security provider config once on mount
    useEffect(() => {
      let active = true;
      (async () => {
        try {
          const res = await fetch('/api/auth/security-config', { cache: 'no-store' });
          const data = (await res.json()) as SecurityConfigResponse;
          if (!active) return;
          if (data.mode === 'recaptcha' && data.siteKey) {
            setMode('recaptcha');
            setSiteKey(data.siteKey);
          } else if (data.mode === 'turnstile' && data.siteKey) {
            setMode('turnstile');
            setSiteKey(data.siteKey);
          } else {
            setMode('solvex-shield');
            setSiteKey('');
          }
        } catch {
          if (active) {
            setMode('solvex-shield');
            setSiteKey('');
          }
        } finally {
          if (active) setConfigLoaded(true);
        }
      })();
      return () => {
        active = false;
      };
    }, []);

    // Render external captcha widget or fetch built-in shield challenge
    useEffect(() => {
      if (!configLoaded) return;
      let cancelled = false;

      if (mode === 'solvex-shield') {
        void fetchShieldChallenge();
        return;
      }

      if (mode === 'recaptcha' && siteKey) {
        loadExternalScript(
          'https://www.google.com/recaptcha/api.js?render=explicit',
          'solvex-recaptcha-js'
        )
          .then(() => {
            if (cancelled || !widgetContainerRef.current || !window.grecaptcha) return;
            window.grecaptcha.ready(() => {
              if (cancelled || !widgetContainerRef.current || !window.grecaptcha) return;
              if (recaptchaWidgetIdRef.current !== null) {
                setProviderToken('');
                window.grecaptcha.reset(recaptchaWidgetIdRef.current);
                return;
              }
              recaptchaWidgetIdRef.current = window.grecaptcha.render(
                widgetContainerRef.current,
                {
                  sitekey: siteKey,
                  theme: 'dark',
                  callback: (token: string) => setProviderToken(token),
                  'expired-callback': () => setProviderToken(''),
                  'error-callback': () => {
                    setProviderToken('');
                    setWidgetError('Erro ao carregar reCAPTCHA. Recarregue a página.');
                  },
                }
              );
            });
          })
          .catch(() => {
            if (!cancelled) {
              setWidgetError('Não foi possível carregar o reCAPTCHA. Usando proteção local.');
              setMode('solvex-shield');
            }
          });
      }

      if (mode === 'turnstile' && siteKey) {
        loadExternalScript(
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
          'solvex-turnstile-js'
        )
          .then(() => {
            if (cancelled || !widgetContainerRef.current || !window.turnstile) return;
            if (turnstileWidgetIdRef.current !== null) {
              setProviderToken('');
              window.turnstile.reset(turnstileWidgetIdRef.current);
              return;
            }
            turnstileWidgetIdRef.current = window.turnstile.render(widgetContainerRef.current, {
              sitekey: siteKey,
              theme: 'dark',
              callback: (token: string) => setProviderToken(token),
              'expired-callback': () => setProviderToken(''),
              'error-callback': () => {
                setProviderToken('');
                setWidgetError('Erro na verificação Turnstile. Tente novamente.');
              },
            });
          })
          .catch(() => {
            if (!cancelled) {
              setWidgetError('Não foi possível carregar o Turnstile. Usando proteção local.');
              setMode('solvex-shield');
            }
          });
      }

      return () => {
        cancelled = true;
      };
    }, [configLoaded, fetchShieldChallenge, mode, siteKey]);

    // Clean up Turnstile widget on unmount
    useEffect(() => {
      return () => {
        if (window.turnstile && turnstileWidgetIdRef.current !== null) {
          try {
            window.turnstile.remove(turnstileWidgetIdRef.current);
          } catch {
            // noop
          }
          turnstileWidgetIdRef.current = null;
        }
      };
    }, []);

    // Trigger reset when parent bumps resetKey
    const initialResetKeyRef = useRef(resetKey);
    useEffect(() => {
      if (resetKey === initialResetKeyRef.current) return;
      initialResetKeyRef.current = resetKey;
      resetChallenge();
    }, [resetKey, resetChallenge]);

    return (
      <div className="sx-captcha-box">
        <div className="sx-captcha-header">
          <span className="sx-captcha-title">
            <i className="fa fa-shield-halved me-2 text-danger" aria-hidden="true" />
            {mode === 'recaptcha'
              ? 'Verificação reCAPTCHA'
              : mode === 'turnstile'
              ? 'Verificação Anti-Bot'
              : 'Verificação de Segurança'}
          </span>
          <span className="sx-captcha-provider">
            {mode === 'recaptcha'
              ? 'Google'
              : mode === 'turnstile'
              ? 'Turnstile'
              : 'Solvex Shield'}
          </span>
        </div>

        {mode === 'recaptcha' || mode === 'turnstile' ? (
          <div className="sx-captcha-widget-wrap">
            <div ref={widgetContainerRef} />
          </div>
        ) : (
          <div className="sx-captcha-shield-body">
            <div className="sx-captcha-svg-row">
              {challengeCode ? (
                <div key={challengeToken || challengeCode} className="sx-captcha-svg-enter">
                  <ShieldChallengeSvg code={challengeCode} nonceKey={challengeToken} />
                </div>
              ) : (
                <div className="sx-captcha-placeholder" aria-busy="true">
                  {challengeLoading ? 'Gerando código...' : 'Código indisponível'}
                </div>
              )}
              <button
                type="button"
                className="btn btn-secondary sx-captcha-refresh"
                onClick={() => void fetchShieldChallenge()}
                disabled={disabled || challengeLoading}
                aria-label="Gerar novo código de verificação"
                title="Gerar novo código"
              >
                <i
                  className={`fa fa-rotate-right ${challengeLoading ? 'fa-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
            <div className="sx-captcha-input-row">
              <label htmlFor={inputId} className="visually-hidden">
                Digite os 6 caracteres do código de verificação
              </label>
              <input
                id={inputId}
                type="text"
                className="form-control sx-auth-input sx-mono sx-captcha-input"
                placeholder="DIGITE OS 6 CARACTERES"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={6}
                disabled={disabled || challengeLoading || !challengeToken}
                value={challengeAnswer}
                onChange={(e) =>
                  setChallengeAnswer(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 6)
                  )
                }
              />
            </div>
          </div>
        )}

        {widgetError && (
          <div className="sx-captcha-error" role="alert">
            <i className="fa fa-circle-exclamation me-1" aria-hidden="true" />
            {widgetError}
          </div>
        )}
      </div>
    );
  }
);

AuthSecurityCheck.displayName = 'AuthSecurityCheck';
