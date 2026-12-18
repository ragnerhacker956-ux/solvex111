import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RankBadge, UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import {
  completeTrainingLesson,
  createTrainingLesson,
  deleteTrainingEnvironment,
  deleteTrainingLesson,
  enrollInTraining,
  fetchTrainingWorkspace,
  fetchUsersMap,
  updateTrainingEnvironment,
  updateTrainingLesson,
  uploadImageFile,
} from '../lib/solvexApi';
import {
  formatReadableError,
  LESSON_TYPE_META,
  LIMITS,
  TRAINING_CATEGORIES,
  TRAINING_DIFFICULTIES,
} from '../lib/validation';
import type {
  LessonType,
  TrainingCategory,
  TrainingDifficulty,
  TrainingEnrollment,
  TrainingEnvironment,
  TrainingLesson,
  UserProfile,
} from '../types/solvex';

export const TrainingWorkspacePage: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { profile, isAdmin, refreshProfile } = useAuth();

  const [env, setEnv] = useState<TrainingEnvironment | null>(null);
  const [instructor, setInstructor] = useState<UserProfile | null>(null);
  const [lessons, setLessons] = useState<TrainingLesson[]>([]);
  const [enrollment, setEnrollment] = useState<TrainingEnrollment | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);

  const [challengeInput, setChallengeInput] = useState('');
  const [unlockedLessonIds, setUnlockedLessonIds] = useState<Set<string>>(new Set());
  const [challengeFeedback, setChallengeFeedback] = useState<string | null>(null);
  const [completionNotice, setCompletionNotice] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Instructor management states
  const [mode, setMode] = useState<'learn' | 'lessonForm' | 'editEnv'>('learn');
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonModule, setLessonModule] = useState('Módulo 1 · Fundamentos');
  const [lessonOrder, setLessonOrder] = useState(1);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonType, setLessonType] = useState<LessonType>('theory');
  const [lessonXp, setLessonXp] = useState(15);
  const [lessonContent, setLessonContent] = useState('');
  const [lessonCodeLab, setLessonCodeLab] = useState('');
  const [lessonResourceUrl, setLessonResourceUrl] = useState('');
  const [lessonImageUrl, setLessonImageUrl] = useState('');
  const [lessonImageFile, setLessonImageFile] = useState<File | null>(null);
  const [lessonChallengePrompt, setLessonChallengePrompt] = useState('');
  const [lessonChallengeAnswer, setLessonChallengeAnswer] = useState('');

  // Edit Environment state
  const [envTitle, setEnvTitle] = useState('');
  const [envSummary, setEnvSummary] = useState('');
  const [envCategory, setEnvCategory] = useState<TrainingCategory>('Pentest Web');
  const [envDifficulty, setEnvDifficulty] = useState<TrainingDifficulty>('Iniciante');
  const [envMinutes, setEnvMinutes] = useState(60);
  const [envVisibility, setEnvVisibility] = useState<'published' | 'draft'>('published');
  const [envCoverFile, setEnvCoverFile] = useState<File | null>(null);

  const [busyAction, setBusyAction] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!profile || !id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTrainingWorkspace(id);
      if (!data) {
        setEnv(null);
        setLoading(false);
        return;
      }
      const { env: foundEnv, lessons: lessonList, enrollment: enrollDoc } = data;
      setEnv(foundEnv);
      setEnvTitle(foundEnv.title);
      setEnvSummary(foundEnv.summary);
      setEnvCategory(foundEnv.category);
      setEnvDifficulty(foundEnv.difficulty);
      setEnvMinutes(foundEnv.estimatedMinutes);
      setEnvVisibility(foundEnv.visibility);

      const usersMap = await fetchUsersMap([foundEnv.instructorUid]);

      setLessons(lessonList);
      setInstructor(usersMap.get(foundEnv.instructorUid) || null);
      setEnrollment(enrollDoc);
      setActiveLessonId((prev) => {
        if (prev && lessonList.some((l) => l.id === prev)) return prev;
        if (enrollDoc) {
          const nextIncomplete = lessonList.find(
            (l) => !enrollDoc.completedLessonIds.includes(l.id)
          );
          if (nextIncomplete) return nextIncomplete.id;
        }
        return lessonList[0]?.id || null;
      });
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, [id, profile]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) || lessons[0] || null,
    [lessons, activeLessonId]
  );

  const activeIndex = useMemo(
    () => (activeLesson ? lessons.findIndex((l) => l.id === activeLesson.id) : -1),
    [lessons, activeLesson]
  );

  useEffect(() => {
    setChallengeInput('');
    setChallengeFeedback(null);
    setCopiedCode(false);
  }, [activeLesson?.id]);

  if (!profile) return null;

  if (loading) {
    return (
      <div className="container-xl py-5 text-center text-secondary">
        Carregando ambiente de ensino...
      </div>
    );
  }

  if (!env) {
    return (
      <div className="container-xl py-5">
        <div className="sx-card mx-auto text-center" style={{ maxWidth: 520 }}>
          <div className="sx-card-body py-5">
            <h1 className="h2 text-danger mb-2">404</h1>
            <h2 className="h5 mb-2">Ambiente não encontrado</h2>
            <p className="text-secondary small mb-4">
              Este treinamento não existe ou está indisponível.
            </p>
            <Link to="/training" className="btn btn-primary btn-sm">
              Voltar à Academia
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isInstructor = env.instructorUid === profile.uid || isAdmin;
  const completedIds = new Set(enrollment?.completedLessonIds || []);
  const isActiveLessonCompleted = Boolean(activeLesson && completedIds.has(activeLesson.id));
  const requiresValidation = Boolean(
    activeLesson?.challengePrompt.trim() && activeLesson?.challengeAnswer.trim()
  );
  const isChallengeUnlocked = Boolean(
    !requiresValidation ||
      isActiveLessonCompleted ||
      (activeLesson && unlockedLessonIds.has(activeLesson.id))
  );

  const openCreateLesson = () => {
    setEditingLessonId(null);
    setLessonModule(lessons[lessons.length - 1]?.moduleName || 'Módulo 1 · Fundamentos');
    setLessonOrder(lessons.length + 1);
    setLessonTitle('');
    setLessonType('theory');
    setLessonXp(15);
    setLessonContent('');
    setLessonCodeLab('');
    setLessonResourceUrl('');
    setLessonImageUrl('');
    setLessonImageFile(null);
    setLessonChallengePrompt('');
    setLessonChallengeAnswer('');
    setMode('lessonForm');
  };

  const openEditLesson = (lesson: TrainingLesson) => {
    setEditingLessonId(lesson.id);
    setLessonModule(lesson.moduleName);
    setLessonOrder(lesson.orderIndex);
    setLessonTitle(lesson.title);
    setLessonType(lesson.lessonType);
    setLessonXp(lesson.xpReward);
    setLessonContent(lesson.content);
    setLessonCodeLab(lesson.codeLab);
    setLessonResourceUrl(lesson.resourceUrl);
    setLessonImageUrl(lesson.imageUrl);
    setLessonImageFile(null);
    setLessonChallengePrompt(lesson.challengePrompt);
    setLessonChallengeAnswer(lesson.challengeAnswer);
    setMode('lessonForm');
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    setBusyAction(true);
    setError(null);
    try {
      let finalImageUrl = lessonImageUrl;
      if (lessonImageFile) {
        finalImageUrl = await uploadImageFile(lessonImageFile);
      }
      if (editingLessonId) {
        await updateTrainingLesson(env.id, editingLessonId, {
          orderIndex: lessonOrder,
          moduleName: lessonModule,
          title: lessonTitle,
          lessonType,
          content: lessonContent,
          codeLab: lessonCodeLab,
          resourceUrl: lessonResourceUrl,
          imageUrl: finalImageUrl,
          challengePrompt: lessonChallengePrompt,
          challengeAnswer: lessonChallengeAnswer,
          xpReward: lessonXp,
        });
        setActiveLessonId(editingLessonId);
      } else {
        const newLessonId = await createTrainingLesson(env.id, {
          orderIndex: lessonOrder,
          moduleName: lessonModule,
          title: lessonTitle,
          lessonType,
          content: lessonContent,
          codeLab: lessonCodeLab,
          resourceUrl: lessonResourceUrl,
          imageUrl: finalImageUrl,
          challengePrompt: lessonChallengePrompt,
          challengeAnswer: lessonChallengeAnswer,
          xpReward: lessonXp,
        });
        await refreshProfile();
        setActiveLessonId(newLessonId);
      }
      setMode('learn');
      await loadWorkspace();
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    setBusyAction(true);
    setError(null);
    try {
      let nextCover = env.coverUrl;
      if (envCoverFile) {
        nextCover = await uploadImageFile(envCoverFile);
      }
      await updateTrainingEnvironment(env.id, {
        title: envTitle,
        summary: envSummary,
        category: envCategory,
        difficulty: envDifficulty,
        coverUrl: nextCover,
        estimatedMinutes: envMinutes,
        visibility: envVisibility,
      });
      setMode('learn');
      await loadWorkspace();
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleEnroll = async () => {
    if (busyAction) return;
    setBusyAction(true);
    setError(null);
    try {
      await enrollInTraining(env.id);
      await loadWorkspace();
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyChallenge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson) return;
    const expected = activeLesson.challengeAnswer.trim().toLowerCase();
    const given = challengeInput.trim().toLowerCase();
    if (given && given === expected) {
      setUnlockedLessonIds((prev) => new Set(prev).add(activeLesson.id));
      setChallengeFeedback('Resposta / Flag validada com sucesso! Agora você pode concluir esta aula.');
    } else {
      setChallengeFeedback('Resposta incorreta. Revise o laboratório e tente novamente.');
    }
  };

  const handleCompleteLesson = async () => {
    if (!activeLesson || busyAction) return;
    setBusyAction(true);
    setError(null);
    setCompletionNotice(null);
    try {
      if (!enrollment) {
        await enrollInTraining(env.id);
      }
      const res = await completeTrainingLesson(env.id, activeLesson.id);
      if (res.earnedXp > 0) {
        setCompletionNotice(
          res.completedCourseNow
            ? `Treinamento 100% concluído! Você ganhou +${res.earnedXp} XP (incluindo +40 XP de bônus de conclusão).`
            : `Aula concluída! Você recebeu +${res.earnedXp} XP na sua patente.`
        );
      }
      await Promise.all([loadWorkspace(), refreshProfile()]);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <Link to="/training" className="small text-secondary">
          <i className="fa fa-arrow-left me-1" />
          Voltar para Academia & Treinos
        </Link>

        {isInstructor && (
          <div className="d-flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateLesson}>
              <i className="fa fa-plus me-1" />
              Nova Aula
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setMode(mode === 'editEnv' ? 'learn' : 'editEnv')}
            >
              <i className="fa fa-sliders me-1" />
              Configurar Ambiente
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm text-danger"
              disabled={busyAction}
              onClick={async () => {
                setBusyAction(true);
                setError(null);
                try {
                  await deleteTrainingEnvironment(env.id);
                  navigate('/training');
                } catch (err) {
                  setError(formatReadableError(err));
                } finally {
                  setBusyAction(false);
                }
              }}
            >
              Excluir Ambiente
            </button>
          </div>
        )}
      </div>

      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}
      {completionNotice && (
        <div className="alert alert-success py-2 small mb-3">{completionNotice}</div>
      )}

      <div className="sx-card overflow-hidden mb-4">
        <div className="p-3 p-sm-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="min-w-0">
            <div className="sx-meta-line mb-1">
              <span className="text-danger fw-semibold">{env.category}</span>
              <span aria-hidden="true">·</span>
              <span>{env.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{env.estimatedMinutes} min</span>
              {env.visibility === 'draft' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Rascunho</span>
                </>
              )}
            </div>
            <h1 className="h4 h3-sm mb-1">{env.title}</h1>
            <p className="small mb-0" style={{ color: '#cbd5e1', maxWidth: 740 }}>
              {env.summary}
            </p>
          </div>
          {!enrollment ? (
            <button
              type="button"
              className="btn btn-primary px-4 text-nowrap w-100 w-md-auto"
              disabled={busyAction}
              onClick={handleEnroll}
            >
              {busyAction ? 'Matriculando...' : 'Matricular-se Gratuitamente'}
            </button>
          ) : (
            <div className="text-start text-md-end">
              <div className="small text-secondary">Seu Progresso</div>
              <div className="h5 mb-0 tabular-nums text-light">
                {enrollment.completedCount}/{lessons.length} aulas ({enrollment.progressPct}%)
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="row g-4">
        {/* Left/Main Learning & Instructor Zone (65%) */}
        <div className="col-lg-8">
          {mode === 'learn' && lessons.length > 1 && (
            <div className="d-lg-none mb-3">
              <label htmlFor="mobile-lesson-select" className="form-label small text-secondary mb-1">
                Navegar entre aulas ({lessons.length})
              </label>
              <select
                id="mobile-lesson-select"
                className="form-select form-select-sm"
                value={activeLesson?.id || ''}
                onChange={(e) => setActiveLessonId(e.target.value)}
              >
                {lessons.map((lesson) => {
                  const done = completedIds.has(lesson.id);
                  return (
                    <option key={lesson.id} value={lesson.id}>
                      {done ? '✓ ' : ''}
                      {lesson.orderIndex}. {lesson.title} (+{lesson.xpReward} XP)
                    </option>
                  );
                })}
              </select>
            </div>
          )}
          {mode === 'editEnv' && isInstructor ? (
            <div className="sx-card">
              <div className="sx-card-header">Editar Configurações do Ambiente</div>
              <div className="sx-card-body">
                <form onSubmit={handleSaveEnv}>
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label small text-secondary">Título</label>
                      <input
                        type="text"
                        className="form-control"
                        minLength={LIMITS.TRAINING_TITLE_MIN}
                        maxLength={LIMITS.TRAINING_TITLE_MAX}
                        value={envTitle}
                        onChange={(e) => setEnvTitle(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small text-secondary">Categoria</label>
                      <select
                        className="form-select"
                        value={envCategory}
                        onChange={(e) => setEnvCategory(e.target.value as TrainingCategory)}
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
                        value={envDifficulty}
                        onChange={(e) => setEnvDifficulty(e.target.value as TrainingDifficulty)}
                      >
                        {TRAINING_DIFFICULTIES.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12">
                      <label className="form-label small text-secondary">Resumo</label>
                      <textarea
                        className="form-control"
                        rows={3}
                        maxLength={LIMITS.TRAINING_SUMMARY_MAX}
                        value={envSummary}
                        onChange={(e) => setEnvSummary(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small text-secondary">Duração (min)</label>
                      <input
                        type="number"
                        min={5}
                        max={10000}
                        className="form-control"
                        value={envMinutes}
                        onChange={(e) => setEnvMinutes(Number(e.target.value))}
                      />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label small text-secondary">Visibilidade</label>
                      <select
                        className="form-select"
                        value={envVisibility}
                        onChange={(e) =>
                          setEnvVisibility(e.target.value === 'draft' ? 'draft' : 'published')
                        }
                      >
                        <option value="published">Publicado</option>
                        <option value="draft">Rascunho</option>
                      </select>
                    </div>
                    <div className="col-md-5">
                      <label className="form-label small text-secondary">Nova Capa (opcional)</label>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="form-control"
                        onChange={(e) => setEnvCoverFile(e.target.files?.[0] || null)}
                      />
                    </div>
                  </div>
                  <div className="d-flex justify-content-end gap-2 mt-4">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setMode('learn')}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={busyAction}>
                      {busyAction ? 'Salvando...' : 'Salvar Ambiente'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          ) : mode === 'lessonForm' && isInstructor ? (
            <div className="sx-card">
              <div className="sx-card-header">
                {editingLessonId ? 'Editar Aula' : 'Nova Aula (+15 XP ao publicar)'}
              </div>
              <div className="sx-card-body">
                <form onSubmit={handleSaveLesson}>
                  <div className="row g-3">
                    <div className="col-12 col-md-5">
                      <label className="form-label small text-secondary">Módulo</label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={LIMITS.LESSON_MODULE_MAX}
                        value={lessonModule}
                        onChange={(e) => setLessonModule(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-6 col-md-2">
                      <label className="form-label small text-secondary">Ordem</label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        className="form-control"
                        value={lessonOrder}
                        onChange={(e) => setLessonOrder(Number(e.target.value))}
                        required
                      />
                    </div>
                    <div className="col-6 col-md-3">
                      <label className="form-label small text-secondary">Formato</label>
                      <select
                        className="form-select"
                        value={lessonType}
                        onChange={(e) => setLessonType(e.target.value as LessonType)}
                      >
                        <option value="theory">Aula Teórica</option>
                        <option value="lab">Laboratório Prático</option>
                        <option value="ctf">Desafio CTF / Flag</option>
                        <option value="quiz">Avaliação Técnica</option>
                      </select>
                    </div>
                    <div className="col-6 col-md-2">
                      <label className="form-label small text-secondary">XP (5–150)</label>
                      <input
                        type="number"
                        min={5}
                        max={150}
                        className="form-control"
                        value={lessonXp}
                        onChange={(e) => setLessonXp(Number(e.target.value))}
                        required
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small text-secondary">Título da Aula</label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={LIMITS.LESSON_TITLE_MAX}
                        placeholder="Ex: Identificando e explorando IDOR em endpoints autenticados"
                        value={lessonTitle}
                        onChange={(e) => setLessonTitle(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small text-secondary">
                        Conteúdo Didático / Roteiro da Aula
                      </label>
                      <textarea
                        className="form-control"
                        rows={6}
                        maxLength={LIMITS.LESSON_CONTENT_MAX}
                        placeholder="Explique a teoria, cenário de ataque ético e medidas de mitigação..."
                        value={lessonContent}
                        onChange={(e) => setLessonContent(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small text-secondary">
                        Laboratório de Código / Comandos (opcional)
                      </label>
                      <textarea
                        className="form-control sx-mono"
                        rows={4}
                        maxLength={LIMITS.LESSON_CODE_MAX}
                        placeholder="Comandos curl, script Python, código vulnerável vs corrigido..."
                        value={lessonCodeLab}
                        onChange={(e) => setLessonCodeLab(e.target.value)}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small text-secondary">
                        Link de Material Complementar (opcional)
                      </label>
                      <input
                        type="url"
                        className="form-control"
                        maxLength={LIMITS.URL_MAX}
                        placeholder="https://owasp.org/..."
                        value={lessonResourceUrl}
                        onChange={(e) => setLessonResourceUrl(e.target.value)}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small text-secondary">
                        Diagrama ou Captura (opcional)
                      </label>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="form-control"
                        onChange={(e) => setLessonImageFile(e.target.files?.[0] || null)}
                      />
                    </div>
                    <div className="col-md-7">
                      <label className="form-label small text-secondary">
                        Pergunta de Avaliação / Enunciado da Flag CTF (opcional)
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        maxLength={LIMITS.CHALLENGE_PROMPT_MAX}
                        placeholder="Ex: Qual header HTTP mitiga o CSRF ou qual a flag encontrada?"
                        value={lessonChallengePrompt}
                        onChange={(e) => setLessonChallengePrompt(e.target.value)}
                      />
                    </div>
                    <div className="col-md-5">
                      <label className="form-label small text-secondary">
                        Resposta / Flag Esperada (opcional)
                      </label>
                      <input
                        type="text"
                        className="form-control sx-mono"
                        maxLength={LIMITS.CHALLENGE_ANSWER_MAX}
                        placeholder="Ex: SOLVEX{idor_patched}"
                        value={lessonChallengeAnswer}
                        onChange={(e) => setLessonChallengeAnswer(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="d-flex justify-content-end gap-2 mt-4">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setMode('learn')}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm px-4" disabled={busyAction}>
                      {busyAction ? 'Publicando...' : editingLessonId ? 'Atualizar Aula' : 'Publicar Aula'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          ) : !activeLesson ? (
            <div className="sx-card">
              <div className="sx-card-body text-center py-5">
                <h2 className="h5 mb-2">Nenhuma aula cadastrada ainda</h2>
                <p className="text-secondary small mb-3">
                  {isInstructor
                    ? 'Adicione a primeira aula teórica, laboratório prático ou desafio CTF deste ambiente.'
                    : 'O instrutor ainda está estruturando as aulas deste treinamento.'}
                </p>
                {isInstructor && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={openCreateLesson}
                  >
                    <i className="fa fa-plus me-1" />
                    Criar Primeira Aula
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="sx-card">
              <div className="sx-card-header d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div className="min-w-0">
                  <span className="small text-secondary d-block">{activeLesson.moduleName}</span>
                  <span>
                    <i className={`fa ${LESSON_TYPE_META[activeLesson.lessonType].icon} text-danger me-2`} />
                    {activeLesson.orderIndex}. {activeLesson.title}
                  </span>
                </div>
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <span className="small tabular-nums text-danger fw-semibold">
                    +{activeLesson.xpReward} XP
                  </span>
                  {isInstructor && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openEditLesson(activeLesson)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm text-danger"
                        disabled={busyAction}
                        onClick={async () => {
                          setBusyAction(true);
                          setError(null);
                          try {
                            await deleteTrainingLesson(env.id, activeLesson.id);
                            await loadWorkspace();
                          } catch (err) {
                            setError(formatReadableError(err));
                          } finally {
                            setBusyAction(false);
                          }
                        }}
                      >
                        Excluir
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="sx-card-body">
                <div className="small text-secondary mb-3">
                  {LESSON_TYPE_META[activeLesson.lessonType].label}
                </div>

                <div
                  className="mb-4"
                  style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, color: '#e2e8f0' }}
                >
                  {activeLesson.content}
                </div>

                {activeLesson.imageUrl && (
                  <div className="mb-4">
                    <img
                      src={activeLesson.imageUrl}
                      alt={activeLesson.title}
                      loading="lazy"
                      decoding="async"
                      className="img-fluid rounded border"
                      style={{ maxHeight: 440, objectFit: 'contain' }}
                    />
                  </div>
                )}

                {activeLesson.codeLab && (
                  <div className="mb-4">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <span className="small fw-semibold text-secondary">
                        Laboratório / Terminal
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(activeLesson.codeLab);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 1800);
                        }}
                      >
                        <i className="fa fa-copy me-1" />
                        {copiedCode ? 'Copiado' : 'Copiar código'}
                      </button>
                    </div>
                    <pre className="sx-code mb-0">{activeLesson.codeLab}</pre>
                  </div>
                )}

                {activeLesson.resourceUrl && (
                  <div className="mb-4">
                    <a
                      href={activeLesson.resourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="btn btn-secondary btn-sm"
                    >
                      <i className="fa fa-arrow-up-right-from-square me-1" />
                      Abrir Referência Técnica
                    </a>
                  </div>
                )}

                {activeLesson.challengePrompt && (
                  <div
                    className="p-3 rounded-3 mb-4"
                    style={{
                      background: '#0d1118',
                      border: '1px solid rgba(220, 38, 38, 0.28)',
                    }}
                  >
                    <div className="fw-semibold small text-danger mb-1">
                      <i className="fa fa-flag me-1" />
                      Desafio Prático / Validação
                    </div>
                    <p className="small mb-3" style={{ color: '#e2e8f0' }}>
                      {activeLesson.challengePrompt}
                    </p>
                    {requiresValidation && !isChallengeUnlocked ? (
                      <form
                        onSubmit={handleVerifyChallenge}
                        className="d-flex flex-column flex-sm-row gap-2"
                      >
                        <input
                          type="text"
                          className="form-control form-control-sm sx-mono min-w-0"
                          placeholder="Digite a resposta ou flag encontrada..."
                          value={challengeInput}
                          onChange={(e) => setChallengeInput(e.target.value)}
                          required
                        />
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm text-nowrap flex-shrink-0"
                        >
                          Validar
                        </button>
                      </form>
                    ) : (
                      <div className="small fw-semibold" style={{ color: '#4ade80' }}>
                        <i className="fa fa-check-circle me-1" />
                        Desafio validado.
                      </div>
                    )}
                    {challengeFeedback && (
                      <div
                        className="small mt-2"
                        style={{ color: isChallengeUnlocked ? '#4ade80' : '#f87171' }}
                      >
                        {challengeFeedback}
                      </div>
                    )}
                  </div>
                )}

                <div
                  className="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center justify-content-between gap-2 pt-3 border-top"
                  style={{ borderColor: 'rgba(226,232,240,0.08)' }}
                >
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm flex-grow-1 flex-sm-grow-0"
                      disabled={activeIndex <= 0}
                      onClick={() => {
                        if (activeIndex > 0) setActiveLessonId(lessons[activeIndex - 1].id);
                      }}
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm flex-grow-1 flex-sm-grow-0"
                      disabled={activeIndex < 0 || activeIndex >= lessons.length - 1}
                      onClick={() => {
                        if (activeIndex >= 0 && activeIndex < lessons.length - 1) {
                          setActiveLessonId(lessons[activeIndex + 1].id);
                        }
                      }}
                    >
                      Próxima Aula
                    </button>
                  </div>

                  {isActiveLessonCompleted ? (
                    <span className="small fw-semibold text-center text-sm-end" style={{ color: '#4ade80' }}>
                      <i className="fa fa-check-circle me-1" />
                      Aula concluída (+{activeLesson.xpReward} XP creditado)
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm px-4 w-100 w-sm-auto"
                      disabled={busyAction || !isChallengeUnlocked}
                      onClick={handleCompleteLesson}
                    >
                      {busyAction
                        ? 'Registrando...'
                        : `Concluir Aula (+${activeLesson.xpReward} XP)`}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Zone: Enrollment, Instructor & Syllabus Rail (35%) */}
        <div className="col-lg-4">
          <div className="sx-card mb-3">
            <div className="sx-card-header">Instrutor Responsável</div>
            <div className="sx-card-body">
              {instructor ? (
                <div className="d-flex align-items-center gap-3">
                  <UserAvatar user={instructor} size={46} />
                  <div className="overflow-hidden">
                    <Link
                      to={`/u/${instructor.username}`}
                      className="fw-semibold text-light d-block text-truncate"
                    >
                      {instructor.fullname}
                    </Link>
                    <RankBadge xp={instructor.xp} compact />
                    <div className="small text-truncate mt-1" style={{ color: '#94a3b8' }}>
                      {instructor.specialty}
                    </div>
                  </div>
                </div>
              ) : (
                <span className="small text-secondary">Instrutor Solvex</span>
              )}
            </div>
          </div>

          <div className="sx-card">
            <div className="sx-card-header d-flex justify-content-between align-items-center">
              <span>Grade de Aulas</span>
              <span className="tabular-nums small text-secondary">{lessons.length}</span>
            </div>
            <div className="sx-card-body py-2">
              {enrollment && (
                <div className="py-2 mb-2 border-bottom" style={{ borderColor: 'rgba(226,232,240,0.08)' }}>
                  <div className="d-flex justify-content-between small mb-1">
                    <span className="text-secondary">Conclusão</span>
                    <span className="tabular-nums text-light fw-semibold">
                      {enrollment.progressPct}%
                    </span>
                  </div>
                  <div
                    className="rounded-pill overflow-hidden"
                    style={{ height: 6, background: 'rgba(226,232,240,0.08)' }}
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

              {lessons.length === 0 ? (
                <p className="small text-secondary mb-0 py-2">
                  Nenhuma aula publicada neste ambiente ainda.
                </p>
              ) : (
                lessons.map((lesson) => {
                  const isActive = mode === 'learn' && activeLesson?.id === lesson.id;
                  const done = completedIds.has(lesson.id);
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => {
                        setMode('learn');
                        setActiveLessonId(lesson.id);
                      }}
                      className="w-100 text-start border-0 rounded-2 px-2 py-2 mb-1 d-flex align-items-start justify-content-between gap-2 min-w-0"
                      style={{
                        background: isActive ? 'rgba(220, 38, 38, 0.14)' : 'transparent',
                        color: isActive ? '#ffffff' : '#cbd5e1',
                      }}
                    >
                      <div className="d-flex align-items-start gap-2 overflow-hidden min-w-0">
                        <i
                          className={`fa mt-1 ${
                            done ? 'fa-check-circle' : LESSON_TYPE_META[lesson.lessonType].icon
                          }`}
                          style={{
                            color: done ? '#4ade80' : isActive ? '#ef4444' : '#94a3b8',
                            fontSize: 13,
                          }}
                        />
                        <div className="overflow-hidden min-w-0">
                          <div className="small fw-semibold text-truncate">
                            {lesson.orderIndex}. {lesson.title}
                          </div>
                          <div className="text-truncate" style={{ fontSize: 11, color: '#94a3b8' }}>
                            {lesson.moduleName}
                          </div>
                        </div>
                      </div>
                      <span
                        className="tabular-nums flex-shrink-0"
                        style={{ fontSize: 11, color: '#94a3b8' }}
                      >
                        +{lesson.xpReward}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
