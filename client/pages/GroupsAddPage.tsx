import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { createGroup } from '../lib/solvexApi';
import { formatReadableError, LIMITS } from '../lib/validation';
import type { PrivacyLevel } from '../types/solvex';

export const GroupsAddPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile, refreshSidebarData } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState<PrivacyLevel>(3);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!profile) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const groupId = await createGroup({
        title,
        description,
        privacy,
      });
      await refreshSidebarData();
      navigate(`/group/${groupId}`);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container-xl py-4">
      <div className="sx-card mx-auto" style={{ maxWidth: 640 }}>
        <div className="sx-card-header">Criar Comunidade</div>
        <div className="sx-card-body">
          {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}
          <form onSubmit={handleSubmit}>
            <div className="mb-3">
              <label className="form-label small text-secondary">Nome da Comunidade</label>
              <input
                type="text"
                className="form-control"
                minLength={LIMITS.GROUP_TITLE_MIN}
                maxLength={LIMITS.GROUP_TITLE_MAX}
                placeholder="Ex: Equipe Red Team Alpha"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label small text-secondary">Descrição</label>
              <textarea
                className="form-control"
                rows={4}
                maxLength={LIMITS.GROUP_DESC_MAX}
                placeholder="Descreva os tópicos técnicos e regras internas da comunidade..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="mb-3">
              <label className="form-label small text-secondary">Visibilidade Inicial</label>
              <select
                className="form-select"
                value={privacy}
                onChange={(e) => setPrivacy(Number(e.target.value) === 2 ? 2 : 3)}
              >
                <option value={3}>Privada (Oculta — apenas convidados)</option>
                <option value={2}>Pública (Visível para membros da rede)</option>
              </select>
            </div>

            <div
              className="p-3 rounded-3 mb-4 small"
              style={{
                background: 'rgba(220, 38, 38, 0.06)',
                border: '1px solid rgba(220, 38, 38, 0.25)',
                color: '#cbd5e1',
              }}
            >
              <i className={`fa ${privacy === 3 ? 'fa-lock' : 'fa-globe'} text-danger me-2`} />
              {privacy === 3 ? (
                <>
                  <strong>Comunidade Privada:</strong> Apenas você, administradores designados e os
                  pesquisadores convidados terão visibilidade e acesso ao grupo.
                </>
              ) : (
                <>
                  <strong>Comunidade Pública:</strong> Membros autenticados da rede poderão
                  encontrar e participar da comunidade. Você poderá alterá-la para privada a qualquer
                  momento.
                </>
              )}
            </div>

            <div className="d-flex justify-content-end gap-2">
              <Link to="/groups/all" className="btn btn-secondary">
                Cancelar
              </Link>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Criando...' : 'Criar Comunidade'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
