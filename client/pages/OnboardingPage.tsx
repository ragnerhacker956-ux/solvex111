import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { createInitialProfile } from '../lib/solvexApi';
import { formatReadableError, LIMITS, SOLVEX_LOGO } from '../lib/validation';
import type { Gender } from '../types/solvex';

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const { supabaseUser, refreshProfile, logout } = useAuth();

  const meta = (supabaseUser?.user_metadata || {}) as Record<string, unknown>;
  const fullName = typeof meta.full_name === 'string' ? meta.full_name : '';
  const displayParts = fullName.trim().split(/\s+/).filter(Boolean);
  const defaultFirst =
    (typeof meta.first_name === 'string' && meta.first_name.trim()) || displayParts[0] || '';
  const defaultLast =
    (typeof meta.last_name === 'string' && meta.last_name.trim()) ||
    displayParts.slice(1).join(' ') ||
    '';
  const defaultHandle = (
    (typeof meta.username === 'string' && meta.username.trim()) ||
    supabaseUser?.email?.split('@')[0] ||
    'pesquisador'
  )
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 24);
  const defaultAvatar = typeof meta.avatar_url === 'string' ? meta.avatar_url : undefined;

  const [firstName, setFirstName] = useState(defaultFirst);
  const [lastName, setLastName] = useState(defaultLast);
  const [username, setUsername] = useState(defaultHandle);
  const [specialty, setSpecialty] = useState(
    typeof meta.specialty === 'string' ? meta.specialty : ''
  );
  const [gender, setGender] = useState<Gender>(
    meta.gender === 'male' || meta.gender === 'female' ? meta.gender : 'other'
  );
  const [birthdate, setBirthdate] = useState(
    typeof meta.birthdate === 'string' ? meta.birthdate : ''
  );
  const [bio, setBio] = useState(typeof meta.bio === 'string' ? meta.bio : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!supabaseUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await createInitialProfile({
        username,
        firstName,
        lastName,
        specialty: specialty || 'Pesquisador de Segurança',
        gender,
        birthdate,
        bio,
        avatarUrl: defaultAvatar,
      });
      await refreshProfile();
      navigate('/home');
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="sx-hero py-4 py-sm-5">
      <div className="container">
        <div className="row justify-content-center">
          <div className="col-lg-6 col-md-9">
            <div className="sx-card">
              <div className="sx-card-header d-flex flex-wrap align-items-center justify-content-between gap-2">
                <span>Completar Cadastro Técnico</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => logout()}
                >
                  Trocar Conta
                </button>
              </div>
              <div className="sx-card-body p-3 p-sm-4">
                <div className="text-center mb-4">
                  <img
                    src={SOLVEX_LOGO}
                    alt="Solvex Cybersecurity"
                    decoding="async"
                    style={{ maxWidth: 200, width: '100%', height: 'auto' }}
                    referrerPolicy="no-referrer"
                  />
                  <p className="small text-secondary mt-2 mb-0">
                    Defina seu identificador público (@handle) e sua especialidade na rede.
                  </p>
                </div>

                {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

                <form onSubmit={handleSubmit}>
                  <div className="row g-3 mb-3">
                    <div className="col-sm-6">
                      <label className="form-label small text-secondary">Nome</label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={LIMITS.FIRST_NAME_MAX}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-sm-6">
                      <label className="form-label small text-secondary">Sobrenome</label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={LIMITS.LAST_NAME_MAX}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="row g-3 mb-3">
                    <div className="col-sm-6">
                      <label className="form-label small text-secondary">
                        Usuário (@handle único)
                      </label>
                      <input
                        type="text"
                        className="form-control sx-mono"
                        minLength={3}
                        maxLength={32}
                        pattern="^[a-zA-Z0-9_\-]+$"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-sm-6">
                      <label className="form-label small text-secondary">Especialidade</label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={LIMITS.SPECIALTY_MAX}
                        placeholder="Ex: Pentester Web · AppSec"
                        value={specialty}
                        onChange={(e) => setSpecialty(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="row g-3 mb-3">
                    <div className="col-sm-6">
                      <label className="form-label small text-secondary">Data de Nascimento</label>
                      <input
                        type="date"
                        className="form-control"
                        value={birthdate}
                        onChange={(e) => setBirthdate(e.target.value)}
                      />
                    </div>
                    <div className="col-sm-6">
                      <label className="form-label small text-secondary">Gênero</label>
                      <select
                        className="form-select"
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
                    <label className="form-label small text-secondary">Biografia Técnica</label>
                    <textarea
                      className="form-control"
                      rows={3}
                      maxLength={LIMITS.BIO_MAX}
                      placeholder="Áreas de pesquisa, certificações, linguagens de programação..."
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                    />
                  </div>

                  <p className="small mb-3" style={{ color: '#94a3b8' }}>
                    Ao confirmar, você concorda com o{' '}
                    <Link to="/site/terms" className="text-danger text-decoration-none">
                      Código de Conduta e Ética
                    </Link>
                    .
                  </p>

                  <button type="submit" className="btn btn-primary w-100 py-2" disabled={submitting}>
                    {submitting ? 'Criando perfil...' : 'Concluir Cadastro e Entrar'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
