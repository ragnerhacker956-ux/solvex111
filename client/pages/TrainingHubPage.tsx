import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RankBadge, UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import {
  createTrainingEnvironment,
  fetchUsersMap,
  listTrainingOverview,
  uploadImageFile,
} from '../lib/solvexApi';
import {
  formatReadableError,
  LIMITS,
  TRAINING_CATEGORIES,
  TRAINING_DIFFICULTIES,
} from '../lib/validation';
import type {
  TrainingCategory,
  TrainingDifficulty,
  TrainingEnrollment,
  TrainingEnvironment,
  UserProfile,
} from '../types/solvex';

export const TrainingHubPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile, refreshProfile } = useAuth();

  const [environments, setEnvironments] = useState<TrainingEnvironment[]>([]);
  const [instructorsMap, setInstructorsMap] = useState<Map<string, UserProfile>>(new Map());
  const [enrollmentsMap, setEnrollmentsMap] = useState<Map<string, TrainingEnrollment>>(new Map());
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine' | 'enrolled'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('Todas');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('Todas');
  const [searchText, setSearchText] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState<TrainingCategory>('Pentest Web');
  const [difficulty, setDifficulty] = useState<TrainingDifficulty>('Iniciante');
  const [estimatedMinutes, setEstimatedMinutes] = useState(90);
  const [visibility, setVisibility] = useState<'published' | 'draft'>('published');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const { environments: list, enrollments } = await listTrainingOverview();
      const instructorUids = Array.from(new Set(list.map((e) => e.instructorUid)));
      const uMap = await fetchUsersMap(instructorUids);

      const eMap = new Map<string, TrainingEnrollment>();
      for (const [envId, en] of Object.entries(enrollments)) {
        if (en) eMap.set(envId, en);
      }

      setEnvironments(list);
      setInstructorsMap(uMap);
      setEnrollmentsMap(eMap);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredEnvs = useMemo(() => {
    if (!profile) return [];
    const term = searchText.trim().toLowerCase();
    return environments.filter((env) => {
      if (scopeFilter === 'mine' && env.instructorUid !== profile.uid) return false;
      if (scopeFilter === 'enrolled' && !enrollmentsMap.has(env.id)) return false;
      if (categoryFilter !== 'Todas' && env.category !== categoryFilter) return false;
      if (difficultyFilter !== 'Todas' && env.difficulty !== difficultyFilter) return false;
      if (
        term &&
        !env.title.toLowerCase().includes(term) &&
        !env.summary.toLowerCase().includes(term) &&
        !env.category.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [environments, scopeFilter, categoryFilter, difficultyFilter, searchText, profile, enrollmentsMap]);

  if (!profile) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      let coverUrl = '';
      if (coverFile) {
        coverUrl = await uploadImageFile(coverFile);
      }
      const envId = await createTrainingEnvironment({
        title,
        summary,
        category,
        difficulty,
        coverUrl,
        estimatedMinutes,
        visibility,
      });
      await refreshProfile();
      navigate(`/training/${envId}`);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-3 mb-4">
        <div className="min-w-0">
          <h1 className="h4 mb-1">Academia</h1>
          <p className="small mb-0" style={{ color: '#94a3b8' }}>
            Cursos, aulas práticas e desafios criados pela comunidade para subir de patente.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm w-100 w-sm-auto flex-shrink-0"
          onClick={() => setShowCreate((v) => !v)}
        >
          <i className={`fa ${showCreate ? 'fa-xmark' : 'fa-plus'} me-1`} />
          {showCreate ? 'Fechar' : 'Criar Treinamento'}
        </button>
      </div>

      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

      {showCreate && (
        <div className="sx-card mb-4">
          <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span>Novo Ambiente de Ensino (+25 XP ao criar)</span>
            <span className="small fw-normal text-secondary">
              Após criar, você poderá adicionar módulos, aulas, códigos e desafios CTF
            </span>
          </div>
          <div className="sx-card-body">
            <form onSubmit={handleCreate}>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label small text-secondary">Título do Treinamento</label>
                  <input
                    type="text"
                    className="form-control"
                    minLength={LIMITS.TRAINING_TITLE_MIN}
                    maxLength={LIMITS.TRAINING_TITLE_MAX}
                    placeholder="Ex: Fundamentos de Pentest em APIs REST"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small text-secondary">Trilha / Categoria</label>
                  <select
                    className="form-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TrainingCategory)}
                  >
                    {TRAINING_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label small text-secondary">Nível</label>
                  <select
                    className="form-select"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as TrainingDifficulty)}
                  >
                    {TRAINING_DIFFICULTIES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-12">
                  <label className="form-label small text-secondary">Resumo e Objetivos</label>
                  <textarea
                    className="form-control"
                    rows={3}
                    maxLength={LIMITS.TRAINING_SUMMARY_MAX}
                    placeholder="Explique o que os alunos aprenderão, pré-requisitos e ferramentas abordadas..."
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small text-secondary">Carga Estimada (min)</label>
                  <input
                    type="number"
                    min={5}
                    max={10000}
                    className="form-control"
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small text-secondary">Visibilidade</label>
                  <select
                    className="form-select"
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(e.target.value === 'draft' ? 'draft' : 'published')
                    }
                  >
                    <option value="published">Publicado (visível na Academia)</option>
                    <option value="draft">Rascunho (visível apenas para você)</option>
                  </select>
                </div>
                <div className="col-md-5">
                  <label className="form-label small text-secondary">
                    Capa do Ambiente (opcional)
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="form-control"
                    onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                  />
                </div>
              </div>

              <div className="d-flex justify-content-end gap-2 mt-4">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowCreate(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm px-4" disabled={submitting}>
                  {submitting ? 'Criando ambiente...' : 'Criar e Adicionar Aulas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="sx-card mb-4">
        <div className="sx-card-body">
          <div className="row g-2 align-items-center">
            <div className="col-lg-5">
              <div className="sx-segmented">
                <button
                  type="button"
                  className={`sx-seg-btn border-0 ${scopeFilter === 'all' ? 'active' : ''}`}
                  style={{ backgroundColor: scopeFilter === 'all' ? undefined : 'transparent' }}
                  onClick={() => setScopeFilter('all')}
                >
                  Todos ({environments.length})
                </button>
                <button
                  type="button"
                  className={`sx-seg-btn border-0 ${scopeFilter === 'enrolled' ? 'active' : ''}`}
                  style={{
                    backgroundColor: scopeFilter === 'enrolled' ? undefined : 'transparent',
                  }}
                  onClick={() => setScopeFilter('enrolled')}
                >
                  Matriculados ({enrollmentsMap.size})
                </button>
                <button
                  type="button"
                  className={`sx-seg-btn border-0 ${scopeFilter === 'mine' ? 'active' : ''}`}
                  style={{ backgroundColor: scopeFilter === 'mine' ? undefined : 'transparent' }}
                  onClick={() => setScopeFilter('mine')}
                >
                  Criados por Mim
                </button>
              </div>
            </div>
            <div className="col-md-4 col-lg-3">
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Buscar treinamento..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <div className="col-6 col-md-4 col-lg-2">
              <select
                className="form-select form-select-sm"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="Todas">Todas Trilhas</option>
                {TRAINING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-md-4 col-lg-2">
              <select
                className="form-select form-select-sm"
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value)}
              >
                <option value="Todas">Todos Níveis</option>
                {TRAINING_DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="sx-card">
          <div className="sx-card-body text-center py-5 text-secondary">
            Carregando ambientes de treinamento...
          </div>
        </div>
      ) : filteredEnvs.length === 0 ? (
        <div className="sx-card">
          <div className="sx-card-body text-center py-5">
            <p className="text-secondary mb-3">
              Nenhum ambiente de ensino encontrado com esses filtros.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowCreate(true)}
            >
              Criar Primeiro Ambiente de Ensino
            </button>
          </div>
        </div>
      ) : (
        <div className="row g-4">
          {filteredEnvs.map((env) => {
            const instructor = instructorsMap.get(env.instructorUid);
            const enrollment = enrollmentsMap.get(env.id);
            const isMine = env.instructorUid === profile.uid;
            return (
              <div key={env.id} className="col-12 col-md-6 col-lg-4">
                <div className="sx-card h-100 d-flex flex-column justify-content-between overflow-hidden">
                  <div>
                    <div className="position-relative" style={{ height: 150, background: '#0d1118' }}>
                      <img
                        src={env.coverUrl}
                        alt={env.title}
                        loading="lazy"
                        decoding="async"
                        className="w-100 h-100 object-fit-cover"
                      />
                      <div className="sx-cover-scrim" />
                      <div
                        className="position-absolute bottom-0 start-0 end-0 px-3 pb-2 d-flex justify-content-between align-items-center small"
                        style={{ zIndex: 2 }}
                      >
                        <span className="fw-semibold text-danger">{env.category}</span>
                        <span className="text-light">{env.difficulty}</span>
                      </div>
                    </div>

                    <div className="sx-card-body">
                      <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                        <Link to={`/training/${env.id}`} className="h6 mb-0 text-light">
                          {env.title}
                        </Link>
                        {env.visibility === 'draft' && (
                          <span className="small text-secondary flex-shrink-0">Rascunho</span>
                        )}
                      </div>

                      <p
                        className="small text-secondary mb-3"
                        style={{
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {env.summary || 'Sem resumo cadastrado.'}
                      </p>

                      <div className="sx-meta-line mb-3">
                        <span className="tabular-nums">
                          {env.lessonsCount} aula{env.lessonsCount === 1 ? '' : 's'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{env.estimatedMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {env.studentsCount} aluno{env.studentsCount === 1 ? '' : 's'}
                        </span>
                      </div>

                      {enrollment && (
                        <div className="mb-3">
                          <div className="d-flex justify-content-between small mb-1">
                            <span className="text-secondary">Progresso</span>
                            <span className="tabular-nums text-light fw-semibold">
                              {enrollment.progressPct}%
                            </span>
                          </div>
                          <div
                            className="rounded-pill overflow-hidden"
                            style={{ height: 5, background: 'rgba(226,232,240,0.08)' }}
                          >
                            <div
                              style={{
                                width: `${enrollment.progressPct}%`,
                                height: '100%',
                                background: enrollment.isCompleted ? '#22c55e' : '#dc2626',
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className="px-3 px-sm-4 py-3 border-top d-flex align-items-center justify-content-between gap-2"
                    style={{ borderColor: 'rgba(226,232,240,0.08)' }}
                  >
                    {instructor ? (
                      <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                        <UserAvatar user={instructor} size={28} />
                        <div className="overflow-hidden min-w-0">
                          <div className="small text-truncate text-light">
                            {instructor.fullname}
                          </div>
                          <RankBadge xp={instructor.xp} compact />
                        </div>
                      </div>
                    ) : (
                      <span className="small text-secondary">Instrutor Solvex</span>
                    )}

                    <Link to={`/training/${env.id}`} className="btn btn-primary btn-sm flex-shrink-0">
                      {isMine ? 'Gerenciar' : enrollment ? 'Continuar' : 'Acessar'}
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
