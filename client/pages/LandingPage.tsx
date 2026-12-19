import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { formatReadableError, SOLVEX_LOGO } from '../lib/validation';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { signInWithGoogle, signInWithEmail, sendPasswordReset, googleAuthEnabled } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError('Informe seu e-mail e senha para entrar.');
      return;
    }
    setLoading(true);
    try {
      await signInWithEmail(email, password);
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
    if (!email.trim()) {
      setError('Informe seu e-mail acima para receber o link de redefinição de senha.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordReset(email);
      setNotice(
        `Enviamos um link de redefinição de senha para ${email.trim()}. Verifique sua caixa de entrada ou spam.`
      );
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  const isBusy = loading || googleLoading;

  return (
    <section className="sx-hero py-4 py-lg-5">
      <div className="container-xl">
        <div className="row align-items-center g-4 g-lg-5">
          <div className="col-lg-6 sx-hero-reveal">
            <div className="mb-3 mb-sm-4">
              <img
                src={SOLVEX_LOGO}
                alt="Solvex Cybersecurity - Protect Detect Prevent"
                decoding="async"
                fetchPriority="high"
                style={{ maxWidth: 'min(340px, 78vw)', width: '100%', height: 'auto' }}
                referrerPolicy="no-referrer"
              />
            </div>

            <h1 className="sx-hero-headline mb-3">
              Comunidade técnica para hackers éticos, pentesters e programadores.
            </h1>

            <p className="mb-4" style={{ color: '#cbd5e1', maxWidth: '54ch' }}>
              Publique provas de conceito responsáveis, compartilhe trechos de código seguro,
              treine em ambientes práticos com patentes e conecte-se com especialistas em
              cibersegurança em língua portuguesa.
            </p>

            <div className="sx-meta-line mb-4" style={{ color: '#94a3b8' }}>
              <span>Pentest Web & API</span>
              <span aria-hidden="true">·</span>
              <span>AppSec & Código Seguro</span>
              <span aria-hidden="true">·</span>
              <span>Academia & Labs</span>
              <span aria-hidden="true">·</span>
              <span>Comunidades Privadas</span>
            </div>

            <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
              <Link
                to="/register"
                className="btn btn-primary sx-cta-btn flex-grow-1 flex-sm-grow-0"
              >
                <i className="fa fa-user-plus" aria-hidden="true" />
                <span>Criar Conta</span>
              </Link>
              <Link
                to="/login"
                className="btn btn-secondary sx-cta-btn flex-grow-1 flex-sm-grow-0"
              >
                <i className="fa fa-right-to-bracket" aria-hidden="true" />
                <span>Entrar</span>
              </Link>
              <PWAInstallButton variant="hero" />
            </div>
            <div className="d-flex flex-wrap align-items-center gap-3 small">
              <Link to="/site/about" className="sx-inline-link">
                Sobre a Rede
              </Link>
              <span aria-hidden="true" className="text-secondary opacity-50">·</span>
              <Link to="/site/terms" className="sx-inline-link">
                Código de Ética
              </Link>
              <span aria-hidden="true" className="text-secondary opacity-50">·</span>
              <Link to="/site/privacy" className="sx-inline-link">
                Privacidade
              </Link>
            </div>
          </div>

          <div className="col-lg-5 offset-lg-1 sx-hero-reveal-delay">
            <div className="sx-card">
              <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                <span>Acessar Conta · Solvex</span>
                <Link to="/register" className="small text-danger fw-semibold text-decoration-none">
                  Criar conta gratuita
                </Link>
              </div>
              <div className="sx-card-body">
                {error && (
                  <div className="alert alert-danger py-2 small mb-3">
                    <i className="fa fa-triangle-exclamation me-2" />
                    {error}
                  </div>
                )}
                {notice && (
                  <div className="alert alert-success py-2 small mb-3">
                    <i className="fa fa-circle-check me-2" />
                    {notice}
                  </div>
                )}

                <form onSubmit={handleEmailSignIn}>
                  <div className="mb-3">
                    <label htmlFor="landing-email" className="form-label small text-secondary">
                      E-mail
                    </label>
                    <input
                      id="landing-email"
                      type="email"
                      className="form-control"
                      placeholder="seu@email.com"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>

                  <div className="mb-2">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label
                        htmlFor="landing-password"
                        className="form-label small text-secondary mb-0"
                      >
                        Senha
                      </label>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-danger text-decoration-none"
                        onClick={handleForgotPassword}
                        disabled={isBusy}
                      >
                        Esqueci minha senha
                      </button>
                    </div>
                    <div className="input-group">
                      <input
                        id="landing-password"
                        type={showPassword ? 'text' : 'password'}
                        className="form-control"
                        placeholder="Digite sua senha"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        <i className={`fa ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} />
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary w-100 py-2 mt-3 fw-semibold"
                    disabled={isBusy}
                  >
                    <i className="fa fa-right-to-bracket me-2" />
                    {loading ? 'Entrando...' : 'Entrar'}
                  </button>
                </form>

                {googleAuthEnabled && (
                  <>
                    <div className="d-flex align-items-center my-3">
                      <div className="flex-grow-1 border-bottom border-secondary border-opacity-25" />
                      <span className="px-3 small text-secondary">ou</span>
                      <div className="flex-grow-1 border-bottom border-secondary border-opacity-25" />
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary w-100 py-2 mb-3"
                      onClick={handleGoogleSignIn}
                      disabled={isBusy}
                    >
                      <i className="fab fa-google me-2" />
                      {googleLoading ? 'Conectando...' : 'Continuar com Conta Google'}
                    </button>
                  </>
                )}

                <div className="text-center small mt-3 mb-3">
                  <span style={{ color: '#94a3b8' }}>Novo por aqui? </span>
                  <Link to="/register" className="text-danger fw-semibold text-decoration-none">
                    Preencher formulário de cadastro
                  </Link>
                </div>

                <p className="small mb-0 text-center" style={{ color: '#94a3b8', fontSize: 12 }}>
                  Ao acessar, você concorda com o{' '}
                  <Link to="/site/terms" className="text-danger text-decoration-none">
                    Código de Conduta
                  </Link>{' '}
                  e a{' '}
                  <Link to="/site/privacy" className="text-danger text-decoration-none">
                    Privacidade
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
