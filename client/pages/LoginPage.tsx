import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  AuthSecurityCheck,
  type AuthSecurityCheckHandle,
} from '../components/AuthSecurityCheck';
import {
  PasswordStrengthMeter,
  evaluatePasswordStrength,
} from '../components/PasswordStrengthMeter';
import { checkUsernameAvailable } from '../lib/solvexApi';
import { supabase } from '../lib/supabase';
import { formatReadableError, LIMITS, SOLVEX_LOGO, USERNAME_PATTERN } from '../lib/validation';
import type { Gender } from '../types/solvex';

interface LoginPageProps {
  initialMode?: 'login' | 'register';
}

type UsernameCheckState = 'idle' | 'invalid' | 'checking' | 'available' | 'taken';

interface VerifySecurityResponse {
  ok?: boolean;
  error?: string;
  retryAfterSec?: number;
}

export const LoginPage: React.FC<LoginPageProps> = ({ initialMode = 'login' }) => {
  const navigate = useNavigate();
  const {
    signInWithGoogle,
    signInWithEmail,
    verifyMfaCode,
    logout,
    registerWithEmailAccount,
    resendConfirmationEmail,
    sendPasswordReset,
    completePasswordRecovery,
    googleAuthEnabled,
    isPasswordRecovery,
    mfaRequired,
  } = useAuth();

  const securityRef = useRef<AuthSecurityCheckHandle | null>(null);
  const [securityResetKey, setSecurityResetKey] = useState(0);

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  // Silent bot trap (honeypot)
  const [honeypot, setHoneypot] = useState('');

  // Caps Lock detection
  const [capsLockOn, setCapsLockOn] = useState(false);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Password recovery & 2FA state
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');

  // Register form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameState, setUsernameState] = useState<UsernameCheckState>('idle');
  const [specialty, setSpecialty] = useState('');
  const [gender, setGender] = useState<Gender>('other');
  const [birthdate, setBirthdate] = useState('');
  const [bio, setBio] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setRegisterStep(1);
    setError(null);
    setNotice(null);
    setSecurityResetKey((k) => k + 1);
  }, [initialMode]);

  // Countdown timer when rate-limited by server
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  // Debounced username format & availability check during registration
  useEffect(() => {
    if (mode !== 'register') return;
    const clean = username.trim();
    if (!clean) {
      setUsernameState('idle');
      return;
    }
    if (!USERNAME_PATTERN.test(clean)) {
      setUsernameState('invalid');
      return;
    }
    setUsernameState('checking');
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const available = await checkUsernameAvailable(clean);
        if (!cancelled) {
          setUsernameState(available ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) {
          setUsernameState('idle');
        }
      }
    }, 420);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, username]);

  const handlePasswordKeyState = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const verifySecurityOnServer = async (
    action: 'login' | 'register' | 'reset'
  ): Promise<boolean> => {
    if (cooldownSec > 0) {
      setError(`Aguarde ${cooldownSec}s antes de tentar novamente.`);
      return false;
    }

    if (honeypot.trim().length > 0) {
      setError('Solicitação bloqueada pelo filtro anti-bot.');
      return false;
    }

    const clientCheckError = securityRef.current?.validateClientSide();
    if (clientCheckError) {
      setError(clientCheckError);
      return false;
    }

    const payload = securityRef.current?.getPayload();
    if (!payload) {
      setError('Verificação de segurança indisponível. Recarregue a página.');
      return false;
    }

    try {
      const res = await fetch('/api/auth/verify-security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          honeypot,
          challengeToken: payload.challengeToken,
          challengeAnswer: payload.challengeAnswer,
          providerToken: payload.providerToken,
        }),
      });
      const data = (await res.json()) as VerifySecurityResponse;
      if (!res.ok || !data.ok) {
        if (res.status === 429 && data.retryAfterSec && data.retryAfterSec > 0) {
          setCooldownSec(data.retryAfterSec);
        }
        setError(data.error || 'Falha na verificação de segurança. Tente novamente.');
        setSecurityResetKey((k) => k + 1);
        return false;
      }
      return true;
    } catch {
      setError('Não foi possível validar a verificação de segurança.');
      return false;
    }
  };

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setRegisterStep(1);
    setError(null);
    setNotice(null);
    setCapsLockOn(false);
    setSecurityResetKey((k) => k + 1);
    navigate(nextMode === 'register' ? '/register' : '/login', { replace: true });
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!loginEmail.trim() || !loginPassword) {
      setError('Preencha seu e-mail e sua senha para entrar.');
      return;
    }

    setLoading(true);
    try {
      const securityOk = await verifySecurityOnServer('login');
      if (!securityOk) return;

      await signInWithEmail(loginEmail, loginPassword);
      const { data: aalData } = await supabase.auth.mfa
        .getAuthenticatorAssuranceLevel()
        .catch(() => ({ data: null }));
      if (aalData?.nextLevel === 'aal2' && aalData?.currentLevel !== 'aal2') {
        setNotice('Insira o código de 6 dígitos do seu aplicativo autenticador.');
      } else {
        navigate('/home', { replace: true });
      }
    } catch (err) {
      const msg = formatReadableError(err);
      setError(msg);
      setSecurityResetKey((k) => k + 1);
      if (msg.toLowerCase().includes('confirmado')) {
        setPendingConfirmationEmail(loginEmail.trim());
      }
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanCode = mfaCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Digite o código numérico de 6 dígitos gerado pelo seu autenticador.');
      return;
    }
    setLoading(true);
    try {
      await verifyMfaCode(cleanCode);
      setMfaCode('');
      navigate('/home', { replace: true });
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setNotice(null);
    if (!loginEmail.trim()) {
      setError('Digite seu e-mail no campo abaixo para receber o link de redefinição de senha.');
      return;
    }
    setLoading(true);
    try {
      const securityOk = await verifySecurityOnServer('reset');
      if (!securityOk) return;

      await sendPasswordReset(loginEmail);
      setSecurityResetKey((k) => k + 1);
      setNotice(
        `Enviamos um link de redefinição de senha para ${loginEmail.trim()}. Verifique sua caixa de entrada ou spam.`
      );
    } catch (err) {
      setError(formatReadableError(err));
      setSecurityResetKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!pendingConfirmationEmail) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await resendConfirmationEmail(pendingConfirmationEmail);
      setNotice(
        `Reenviamos o e-mail de confirmação para ${pendingConfirmationEmail}. Confirme pelo link para acessar sua conta.`
      );
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const pwCheck = evaluatePasswordStrength(recoveryPassword);
    if (!pwCheck.isAcceptable) {
      setError(
        'Escolha uma senha mais forte (mínimo de 8 caracteres e evite senhas comuns).'
      );
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setError('As senhas digitadas não conferem.');
      return;
    }
    setLoading(true);
    try {
      await completePasswordRecovery(recoveryPassword);
      setRecoveryPassword('');
      setRecoveryConfirm('');
      setNotice('Senha atualizada com sucesso! Você já pode entrar na sua conta.');
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleAdvanceRegisterStep = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!firstName.trim() || !lastName.trim()) {
      setError('Informe seu nome e sobrenome para continuar.');
      return;
    }

    const cleanUsername = username.trim();
    if (!USERNAME_PATTERN.test(cleanUsername)) {
      setError(
        'O usuário (@handle) deve ter entre 3 e 32 caracteres usando apenas letras, números, "_" ou "-".'
      );
      return;
    }
    if (usernameState === 'taken') {
      setError('Este nome de usuário já está em uso. Escolha outro.');
      return;
    }

    if (!regEmail.trim() || !regEmail.includes('@')) {
      setError('Informe um endereço de e-mail válido.');
      return;
    }

    const pwCheck = evaluatePasswordStrength(regPassword);
    if (!pwCheck.isAcceptable) {
      setError(
        'Sua senha precisa ter ao menos 8 caracteres e não pode ser uma senha comum.'
      );
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('As senhas digitadas não conferem.');
      return;
    }

    setRegisterStep(2);
    setSecurityResetKey((k) => k + 1);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!acceptTerms) {
      setError('Você precisa aceitar o Código de Conduta e a Política de Privacidade.');
      return;
    }

    const cleanUsername = username.trim();
    setLoading(true);
    try {
      const securityOk = await verifySecurityOnServer('register');
      if (!securityOk) return;

      const result = await registerWithEmailAccount({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: cleanUsername,
        specialty: specialty.trim(),
        gender,
        birthdate,
        bio: bio.trim(),
        email: regEmail.trim(),
        password: regPassword,
      });

      if (!result.needsEmailConfirmation) {
        navigate('/home', { replace: true });
      } else {
        setPendingConfirmationEmail(result.email);
        setLoginEmail(result.email);
        setMode('login');
        setRegisterStep(1);
        setSecurityResetKey((k) => k + 1);
        setNotice(
          `Conta criada! Enviamos um link de confirmação para ${result.email}. Confirme seu e-mail para liberar o acesso.`
        );
      }
    } catch (err) {
      setError(formatReadableError(err));
      setSecurityResetKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const isBusy = loading || googleLoading;
  const isLocked = cooldownSec > 0;
  const activeViewKey = mfaRequired
    ? 'mfa'
    : isPasswordRecovery
    ? 'recovery'
    : mode === 'login'
    ? 'login'
    : `register-${registerStep}`;

  return (
    <section className="sx-auth-page">
      <div className="sx-auth-ambient" aria-hidden="true">
        <span className="sx-auth-glow sx-auth-glow-a" />
        <span className="sx-auth-glow sx-auth-glow-b" />
      </div>
      <div className="container position-relative sx-auth-container">
        <div className="row justify-content-center">
          <div className="col-xl-10 col-lg-11">
            <div className="sx-auth-frame">
              {/* Left Showcase Panel (Desktop) */}
              <aside className="sx-auth-visual" aria-label="Sobre a Solvex">
                <div className="sx-auth-stagger sx-auth-stagger-1">
                  <img
                    src={SOLVEX_LOGO}
                    alt="Solvex Cybersecurity"
                    className="sx-auth-visual-logo"
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="sx-auth-visual-body">
                  <h1 className="sx-auth-visual-title sx-auth-stagger sx-auth-stagger-2">
                    Ambiente Técnico de Segurança
                  </h1>
                  <p className="sx-auth-visual-sub sx-auth-stagger sx-auth-stagger-3">
                    Plataforma colaborativa para pesquisadores, pentesters e desenvolvedores
                    compartilharem conhecimento, projetos e laboratórios práticos.
                  </p>

                  <ul className="sx-auth-features">
                    <li className="sx-auth-feature sx-auth-stagger sx-auth-stagger-4">
                      <span className="sx-auth-feature-icon" aria-hidden="true">
                        <i className="fa fa-shield-halved" />
                      </span>
                      <div>
                        <strong>Autenticação em 2 Fatores (2FA)</strong>
                        <span>Camada extra com código temporário TOTP no seu perfil.</span>
                      </div>
                    </li>
                    <li className="sx-auth-feature sx-auth-stagger sx-auth-stagger-5">
                      <span className="sx-auth-feature-icon" aria-hidden="true">
                        <i className="fa fa-user-shield" />
                      </span>
                      <div>
                        <strong>Proteção Anti-Bot e Rate Limit</strong>
                        <span>Verificação anti-bot com bloqueio automático de abuso.</span>
                      </div>
                    </li>
                    <li className="sx-auth-feature sx-auth-stagger sx-auth-stagger-6">
                      <span className="sx-auth-feature-icon" aria-hidden="true">
                        <i className="fa fa-code" />
                      </span>
                      <div>
                        <strong>Studio IDE Multi-Linguagem</strong>
                        <span>Edite, teste e exporte projetos com sincronização segura.</span>
                      </div>
                    </li>
                  </ul>
                </div>

                <div className="sx-auth-visual-foot sx-auth-stagger sx-auth-stagger-6">
                  <span>© {new Date().getFullYear()} Solvex</span>
                  <span aria-hidden="true">·</span>
                  <Link to="/site/about">Sobre</Link>
                  <span aria-hidden="true">·</span>
                  <Link to="/site/terms">Termos</Link>
                  <span aria-hidden="true">·</span>
                  <Link to="/site/privacy">Privacidade</Link>
                </div>
              </aside>

              {/* Right Authentication Panel */}
              <div className="sx-auth-panel">
                <div className="sx-auth-mobile-hero">
                  <img
                    src={SOLVEX_LOGO}
                    alt="Solvex Cybersecurity"
                    className="sx-auth-mobile-logo"
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                  />
                  <p className="sx-auth-mobile-tagline">
                    Comunidade técnica · Segurança &amp; Desenvolvimento
                  </p>
                </div>

                <div className="sx-auth-panel-inner">
                  <div className="sx-auth-head" key={`head-${activeViewKey}`}>
                    <h2 className="sx-auth-title">
                      {mfaRequired
                        ? 'Verificação em 2 Fatores'
                        : isPasswordRecovery
                        ? 'Definir Nova Senha'
                        : mode === 'login'
                        ? 'Bem-vindo de volta'
                        : 'Criar Nova Conta'}
                    </h2>
                    <p className="sx-auth-subtitle">
                      {mfaRequired
                        ? 'Confirme o código de 6 dígitos do seu aplicativo autenticador.'
                        : isPasswordRecovery
                        ? 'Escolha uma nova senha forte para recuperar seu acesso.'
                        : mode === 'login'
                        ? 'Entre na sua conta para continuar na Solvex.'
                        : registerStep === 1
                        ? 'Etapa 1 de 2 · Dados de acesso e usuário único.'
                        : 'Etapa 2 de 2 · Perfil opcional e verificação de segurança.'}
                    </p>
                  </div>

                  {!isPasswordRecovery && !mfaRequired && (
                    <div
                      className="sx-auth-tabs"
                      role="tablist"
                      aria-label="Modo de autenticação"
                    >
                      <span
                        className="sx-auth-tab-thumb"
                        data-active={mode}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'login'}
                        className={`sx-auth-tab ${mode === 'login' ? 'active' : ''}`}
                        onClick={() => switchMode('login')}
                        disabled={isBusy}
                      >
                        <i className="fa fa-right-to-bracket" aria-hidden="true" />
                        <span>Entrar</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'register'}
                        className={`sx-auth-tab ${mode === 'register' ? 'active' : ''}`}
                        onClick={() => switchMode('register')}
                        disabled={isBusy}
                      >
                        <i className="fa fa-user-plus" aria-hidden="true" />
                        <span>Criar Conta</span>
                      </button>
                    </div>
                  )}

                  {error && (
                    <div
                      key={error}
                      className="alert alert-danger sx-auth-alert sx-auth-shake mb-3"
                      role="alert"
                    >
                      <i className="fa fa-triangle-exclamation flex-shrink-0" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  {isLocked && (
                    <div className="alert alert-warning sx-auth-alert mb-3" role="status">
                      <i className="fa fa-clock flex-shrink-0" aria-hidden="true" />
                      <span>
                        Acesso temporariamente limitado. Tente novamente em{' '}
                        <strong className="sx-mono">{cooldownSec}s</strong>.
                      </span>
                    </div>
                  )}

                  {notice && (
                    <div className="alert alert-success sx-auth-alert mb-3" role="status">
                      <i className="fa fa-circle-check flex-shrink-0" aria-hidden="true" />
                      <span>{notice}</span>
                    </div>
                  )}

                  {pendingConfirmationEmail && (
                    <div className="sx-auth-confirm-row mb-3">
                      <span>Não recebeu o e-mail?</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleResendConfirmation}
                        disabled={isBusy}
                      >
                        Reenviar confirmação
                      </button>
                    </div>
                  )}

                  {/* Hidden bot trap field shared across auth forms */}
                  <div className="sx-auth-honeypot" aria-hidden="true">
                    <label htmlFor="sx-company-website">Website</label>
                    <input
                      id="sx-company-website"
                      name="website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>

                  {!isPasswordRecovery && !mfaRequired && mode === 'register' && (
                    <div className="sx-auth-steps" aria-label="Progresso do cadastro">
                      <div
                        className={`sx-auth-step ${
                          registerStep === 1 ? 'active' : 'done'
                        }`}
                      >
                        <span className="sx-auth-step-num">
                          {registerStep === 2 ? (
                            <i className="fa fa-check" aria-hidden="true" />
                          ) : (
                            '1'
                          )}
                        </span>
                        <span>Conta e Acesso</span>
                      </div>
                      <div className={`sx-auth-step ${registerStep === 2 ? 'active' : ''}`}>
                        <span className="sx-auth-step-num">2</span>
                        <span>Perfil e Verificação</span>
                      </div>
                    </div>
                  )}

                  <div key={activeViewKey} className="sx-auth-view">
                    {mfaRequired ? (
                      <form onSubmit={handleMfaSubmit} noValidate>
                        <div className="mb-3">
                          <label htmlFor="mfa-totp-code" className="sx-auth-label">
                            Código de Autenticação (6 dígitos)
                          </label>
                      <input
                        id="mfa-totp-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        className="form-control sx-auth-input text-center sx-mono fs-4"
                        placeholder="000000"
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary w-100 sx-auth-btn mb-2"
                      disabled={isBusy}
                    >
                      <i className="fa fa-shield-halved me-2" aria-hidden="true" />
                      {loading ? 'Validando...' : 'Verificar 2FA e Entrar'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary w-100 sx-auth-btn"
                      disabled={isBusy}
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMfaCode('');
                        void logout();
                      }}
                    >
                      Sair e usar outra conta
                    </button>
                  </form>
                ) : isPasswordRecovery ? (
                  <form onSubmit={handleRecoverySubmit} noValidate>
                    <div className="mb-3">
                      <label htmlFor="recovery-pass" className="sx-auth-label">
                        Nova senha (mín. 8 caracteres)
                      </label>
                      <div className="input-group">
                        <input
                          id="recovery-pass"
                          type={showRecoveryPassword ? 'text' : 'password'}
                          className="form-control sx-auth-input"
                          autoComplete="new-password"
                          minLength={8}
                          value={recoveryPassword}
                          onChange={(e) => setRecoveryPassword(e.target.value)}
                          onKeyUp={handlePasswordKeyState}
                          onKeyDown={handlePasswordKeyState}
                          required
                        />
                        <button
                          type="button"
                          className="btn btn-secondary sx-auth-eye-btn"
                          onClick={() => setShowRecoveryPassword((prev) => !prev)}
                          aria-label={showRecoveryPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        >
                          <i
                            className={`fa ${showRecoveryPassword ? 'fa-eye-slash' : 'fa-eye'}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                      {capsLockOn && (
                        <div className="sx-auth-capslock">
                          <i className="fa fa-circle-info" aria-hidden="true" />
                          Caps Lock ativado
                        </div>
                      )}
                      <PasswordStrengthMeter password={recoveryPassword} />
                    </div>

                    <div className="mb-3">
                      <label htmlFor="recovery-confirm" className="sx-auth-label">
                        Confirmar nova senha
                      </label>
                      <input
                        id="recovery-confirm"
                        type={showRecoveryPassword ? 'text' : 'password'}
                        className="form-control sx-auth-input"
                        autoComplete="new-password"
                        minLength={8}
                        value={recoveryConfirm}
                        onChange={(e) => setRecoveryConfirm(e.target.value)}
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary w-100 sx-auth-btn"
                      disabled={isBusy}
                    >
                      {loading ? 'Salvando...' : 'Atualizar Senha'}
                    </button>
                  </form>
                ) : mode === 'login' ? (
                  <form onSubmit={handleEmailLogin} noValidate>
                    <div className="mb-3">
                      <label htmlFor="login-email" className="sx-auth-label">
                        E-mail
                      </label>
                      <div className="sx-auth-field">
                        <i className="fa fa-envelope sx-auth-field-icon" aria-hidden="true" />
                        <input
                          id="login-email"
                          type="email"
                          className="form-control sx-auth-input sx-auth-input-icon"
                          placeholder="seu@email.com"
                          autoComplete="email"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="mb-3">
                      <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                        <label htmlFor="login-password" className="sx-auth-label mb-0">
                          Senha
                        </label>
                        <button
                          type="button"
                          className="sx-auth-link-btn"
                          onClick={handleForgotPassword}
                          disabled={isBusy || isLocked}
                        >
                          Esqueci minha senha
                        </button>
                      </div>
                      <div className="input-group sx-auth-pw-group">
                        <span className="sx-auth-field-icon sx-auth-field-icon-group" aria-hidden="true">
                          <i className="fa fa-lock" />
                        </span>
                        <input
                          id="login-password"
                          type={showLoginPassword ? 'text' : 'password'}
                          className="form-control sx-auth-input sx-auth-input-icon"
                          placeholder="Digite sua senha"
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          onKeyUp={handlePasswordKeyState}
                          onKeyDown={handlePasswordKeyState}
                          required
                        />
                        <button
                          type="button"
                          className="btn btn-secondary sx-auth-eye-btn"
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                          aria-label={showLoginPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        >
                          <i
                            className={`fa ${showLoginPassword ? 'fa-eye-slash' : 'fa-eye'}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                      {capsLockOn && (
                        <div className="sx-auth-capslock">
                          <i className="fa fa-circle-info" aria-hidden="true" />
                          Caps Lock ativado
                        </div>
                      )}
                    </div>

                    <AuthSecurityCheck
                      ref={securityRef}
                      disabled={isBusy || isLocked}
                      resetKey={securityResetKey}
                      inputId="login-security-code"
                    />

                    <button
                      type="submit"
                      className="btn btn-primary w-100 sx-auth-btn sx-auth-btn-submit"
                      disabled={isBusy || isLocked}
                    >
                      {loading ? (
                        <i className="fa fa-circle-notch fa-spin me-2" aria-hidden="true" />
                      ) : (
                        <i className="fa fa-right-to-bracket me-2" aria-hidden="true" />
                      )}
                      {loading
                        ? 'Verificando e entrando...'
                        : isLocked
                        ? `Aguarde ${cooldownSec}s`
                        : 'Entrar na Conta'}
                    </button>
                  </form>
                ) : (
                  <div>
                    {registerStep === 1 ? (
                      <form onSubmit={handleAdvanceRegisterStep} noValidate>
                        <div className="row g-3 mb-3">
                          <div className="col-12 col-sm-6">
                            <label htmlFor="reg-first-name" className="sx-auth-label">
                              Nome *
                            </label>
                            <input
                              id="reg-first-name"
                              type="text"
                              className="form-control sx-auth-input"
                              placeholder="Seu nome"
                              autoComplete="given-name"
                              maxLength={LIMITS.FIRST_NAME_MAX}
                              value={firstName}
                              onChange={(e) => setFirstName(e.target.value)}
                              required
                            />
                          </div>
                          <div className="col-12 col-sm-6">
                            <label htmlFor="reg-last-name" className="sx-auth-label">
                              Sobrenome *
                            </label>
                            <input
                              id="reg-last-name"
                              type="text"
                              className="form-control sx-auth-input"
                              placeholder="Seu sobrenome"
                              autoComplete="family-name"
                              maxLength={LIMITS.LAST_NAME_MAX}
                              value={lastName}
                              onChange={(e) => setLastName(e.target.value)}
                              required
                            />
                          </div>
                        </div>

                        <div className="mb-3">
                          <label htmlFor="reg-username" className="sx-auth-label">
                            Usuário (@handle único) *
                          </label>
                          <div className="sx-auth-field">
                            <i className="fa fa-at sx-auth-field-icon" aria-hidden="true" />
                            <input
                              id="reg-username"
                              type="text"
                              className="form-control sx-auth-input sx-auth-input-icon sx-mono"
                              placeholder="ex: cyber_hunter"
                              autoComplete="username"
                              minLength={3}
                              maxLength={32}
                              value={username}
                              onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                              required
                            />
                          </div>
                          {usernameState === 'invalid' && (
                            <div className="sx-auth-username-status err">
                              Use 3 a 32 caracteres: letras, números, "_" ou "-".
                            </div>
                          )}
                          {usernameState === 'checking' && (
                            <div className="sx-auth-username-status muted">
                              Verificando disponibilidade...
                            </div>
                          )}
                          {usernameState === 'available' && (
                            <div className="sx-auth-username-status ok">
                              <i className="fa fa-check me-1" aria-hidden="true" />
                              @{username.trim()} disponível
                            </div>
                          )}
                          {usernameState === 'taken' && (
                            <div className="sx-auth-username-status err">
                              <i className="fa fa-xmark me-1" aria-hidden="true" />
                              Este usuário já está em uso.
                            </div>
                          )}
                        </div>

                        <div className="mb-3">
                          <label htmlFor="reg-email" className="sx-auth-label">
                            E-mail *
                          </label>
                          <div className="sx-auth-field">
                            <i className="fa fa-envelope sx-auth-field-icon" aria-hidden="true" />
                            <input
                              id="reg-email"
                              type="email"
                              className="form-control sx-auth-input sx-auth-input-icon"
                              placeholder="pesquisador@dominio.com"
                              autoComplete="email"
                              value={regEmail}
                              onChange={(e) => setRegEmail(e.target.value)}
                              required
                            />
                          </div>
                        </div>

                        <div className="row g-3 mb-2">
                          <div className="col-12 col-md-6">
                            <label htmlFor="reg-password" className="sx-auth-label">
                              Senha (mín. 8) *
                            </label>
                            <div className="input-group sx-auth-pw-group">
                              <span className="sx-auth-field-icon sx-auth-field-icon-group" aria-hidden="true">
                                <i className="fa fa-lock" />
                              </span>
                              <input
                                id="reg-password"
                                type={showRegPassword ? 'text' : 'password'}
                                className="form-control sx-auth-input sx-auth-input-icon"
                                placeholder="Crie uma senha forte"
                                autoComplete="new-password"
                                minLength={8}
                                value={regPassword}
                                onChange={(e) => setRegPassword(e.target.value)}
                                onKeyUp={handlePasswordKeyState}
                                onKeyDown={handlePasswordKeyState}
                                required
                              />
                              <button
                                type="button"
                                className="btn btn-secondary sx-auth-eye-btn"
                                onClick={() => setShowRegPassword((prev) => !prev)}
                                aria-label={showRegPassword ? 'Ocultar senha' : 'Mostrar senha'}
                              >
                                <i
                                  className={`fa ${showRegPassword ? 'fa-eye-slash' : 'fa-eye'}`}
                                  aria-hidden="true"
                                />
                              </button>
                            </div>
                          </div>
                          <div className="col-12 col-md-6">
                            <label htmlFor="reg-confirm-password" className="sx-auth-label">
                              Confirmar Senha *
                            </label>
                            <input
                              id="reg-confirm-password"
                              type={showRegPassword ? 'text' : 'password'}
                              className="form-control sx-auth-input"
                              placeholder="Repita a senha"
                              autoComplete="new-password"
                              minLength={8}
                              value={regConfirmPassword}
                              onChange={(e) => setRegConfirmPassword(e.target.value)}
                              required
                            />
                          </div>
                        </div>

                        {capsLockOn && (
                          <div className="sx-auth-capslock mb-2">
                            <i className="fa fa-circle-info" aria-hidden="true" />
                            Caps Lock ativado
                          </div>
                        )}

                        <PasswordStrengthMeter password={regPassword} />

                        <button
                          type="submit"
                          className="btn btn-primary w-100 sx-auth-btn sx-auth-btn-submit mt-3"
                          disabled={isBusy || usernameState === 'checking'}
                        >
                          Continuar para Verificação
                          <i className="fa fa-arrow-right ms-2" aria-hidden="true" />
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleRegisterSubmit} noValidate>
                        <div className="mb-3">
                          <label htmlFor="reg-specialty" className="sx-auth-label">
                            Especialidade (opcional)
                          </label>
                          <input
                            id="reg-specialty"
                            type="text"
                            className="form-control sx-auth-input"
                            placeholder="Ex: Pentester Web · AppSec"
                            maxLength={LIMITS.SPECIALTY_MAX}
                            value={specialty}
                            onChange={(e) => setSpecialty(e.target.value)}
                          />
                        </div>

                        <div className="row g-3 mb-3">
                          <div className="col-sm-6">
                            <label htmlFor="reg-birthdate" className="sx-auth-label">
                              Data de Nascimento
                            </label>
                            <input
                              id="reg-birthdate"
                              type="date"
                              className="form-control sx-auth-input"
                              value={birthdate}
                              onChange={(e) => setBirthdate(e.target.value)}
                            />
                          </div>
                          <div className="col-sm-6">
                            <label htmlFor="reg-gender" className="sx-auth-label">
                              Gênero
                            </label>
                            <select
                              id="reg-gender"
                              className="form-select sx-auth-input"
                              value={gender}
                              onChange={(e) => setGender(e.target.value as Gender)}
                            >
                              <option value="male">Masculino</option>
                              <option value="female">Feminino</option>
                              <option value="other">Outro</option>
                            </select>
                          </div>
                        </div>

                        <div className="mb-3">
                          <label htmlFor="reg-bio" className="sx-auth-label">
                            Biografia Técnica (opcional)
                          </label>
                          <textarea
                            id="reg-bio"
                            className="form-control sx-auth-input"
                            rows={2}
                            maxLength={LIMITS.BIO_MAX}
                            placeholder="Áreas de pesquisa, linguagens ou CTFs..."
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                          />
                        </div>

                        <label className="sx-auth-consent mb-3">
                          <input
                            type="checkbox"
                            checked={acceptTerms}
                            onChange={(e) => setAcceptTerms(e.target.checked)}
                          />
                          <span>
                            Li e concordo com o{' '}
                            <Link to="/site/terms" className="text-danger text-decoration-none fw-medium">
                              Código de Conduta e Ética
                            </Link>{' '}
                            e a{' '}
                            <Link to="/site/privacy" className="text-danger text-decoration-none fw-medium">
                              Política de Privacidade
                            </Link>
                            .
                          </span>
                        </label>

                        <AuthSecurityCheck
                          ref={securityRef}
                          disabled={isBusy || isLocked}
                          resetKey={securityResetKey}
                          inputId="reg-security-code"
                        />

                        <div className="sx-auth-step-actions">
                          <button
                            type="button"
                            className="btn btn-secondary sx-auth-btn px-3"
                            disabled={isBusy}
                            onClick={() => {
                              setError(null);
                              setRegisterStep(1);
                            }}
                          >
                            <i className="fa fa-arrow-left me-1" aria-hidden="true" />
                            Voltar
                          </button>
                          <button
                            type="submit"
                            className="btn btn-primary sx-auth-btn sx-auth-btn-submit"
                            disabled={isBusy || isLocked}
                          >
                            {loading ? (
                              <i className="fa fa-circle-notch fa-spin me-2" aria-hidden="true" />
                            ) : (
                              <i className="fa fa-user-plus me-2" aria-hidden="true" />
                            )}
                            {loading
                              ? 'Criando conta...'
                              : isLocked
                              ? `Aguarde ${cooldownSec}s`
                              : 'Criar Conta'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
                  </div>

                  {googleAuthEnabled && !isPasswordRecovery && !mfaRequired && (
                    <>
                      <div className="sx-auth-divider">ou</div>
                      <button
                        type="button"
                        className="btn btn-secondary w-100 sx-auth-btn sx-auth-btn-google"
                        onClick={handleGoogleSignIn}
                        disabled={isBusy}
                      >
                        <i className="fab fa-google me-2" aria-hidden="true" />
                        {googleLoading
                          ? 'Conectando...'
                          : mode === 'login'
                          ? 'Entrar com Google'
                          : 'Cadastrar com Google'}
                      </button>
                    </>
                  )}

                  <div className="sx-auth-footer">
                    {mode === 'login' ? (
                      <button
                        type="button"
                        className="sx-auth-footer-cta"
                        onClick={() => switchMode('register')}
                      >
                        Não tem conta? <span className="text-danger fw-semibold">Criar agora</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="sx-auth-footer-cta"
                        onClick={() => switchMode('login')}
                      >
                        Já possui conta? <span className="text-danger fw-semibold">Entrar</span>
                      </button>
                    )}
                    <Link to="/" className="sx-auth-footer-home">
                      Página Inicial
                    </Link>
                  </div>

                  <div className="sx-auth-mobile-legal">
                    <Link to="/site/about">Sobre</Link>
                    <span aria-hidden="true">·</span>
                    <Link to="/site/terms">Termos</Link>
                    <span aria-hidden="true">·</span>
                    <Link to="/site/privacy">Privacidade</Link>
                  </div>
                </div>
              </div>
            </div>

            <div className="sx-auth-pwa-row">
              <PWAInstallButton variant="hero" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
