import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AuditScriptBuilder } from '../components/lab/AuditScriptBuilder';
import { LabTerminal } from '../components/lab/LabTerminal';
import { VulnerabilitySandbox } from '../components/lab/VulnerabilitySandbox';
import {
  LAB_CATEGORIES,
  LAB_GUIDES,
  LAB_MISSIONS,
  type LabGuide,
} from '../data/labCurriculum';
import { awardLabMissionXp } from '../lib/solvexApi';

export type LabTab = 'missions' | 'sandbox' | 'scripts' | 'guide';

interface LabPageProps {
  initialTab?: LabTab;
}

function normalizeAnswer(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, '');
}

const ORDERED_ALL_IDS = LAB_CATEGORIES.flatMap((c) => c.ids);

export const LabPage: React.FC<LabPageProps> = ({ initialTab = 'missions' }) => {
  const { profile, refreshProfile } = useAuth();
  const storageKey = profile ? `solvex_lab_done_v2_${profile.uid}` : 'solvex_lab_done_v2';

  const [done, setDone] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'number') : [];
    } catch {
      return [];
    }
  });

  const findResumeMission = (completedList: number[]) => {
    const nextPending = ORDERED_ALL_IDS.find((id) => !completedList.includes(id));
    return nextPending !== undefined ? nextPending : 0;
  };

  const [tab, setTab] = useState<LabTab>(initialTab);
  const [highlightGuide, setHighlightGuide] = useState<string | null>(null);
  const [guideFilter, setGuideFilter] = useState('');
  const [cur, setCur] = useState<number>(() => findResumeMission(done));
  const [mode, setMode] = useState<'lesson' | 'practice'>(() => {
    const initialCur = findResumeMission(done);
    return done.includes(initialCur) ? 'practice' : 'lesson';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [terminalLines, setTerminalLines] = useState<string[]>([]);
  const [winPulseKey, setWinPulseKey] = useState<number>(0);

  const terminalInputRef = useRef<HTMLInputElement>(null);
  const guideRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      const valid = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'number') : [];
      const resumeIdx = findResumeMission(valid);
      setDone(valid);
      setCur(resumeIdx);
      setMode(valid.includes(resumeIdx) ? 'practice' : 'lesson');
    } catch {
      setDone([]);
    }
  }, [storageKey]);

  const persistDone = useCallback(
    (nextDone: number[]) => {
      setDone(nextDone);
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextDone));
      } catch {
        // Ignore storage quota issues
      }
    },
    [storageKey]
  );

  useEffect(() => {
    if (tab === 'guide' && highlightGuide) {
      const targetEl = guideRefs.current[highlightGuide];
      if (targetEl) {
        window.setTimeout(() => {
          targetEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }, 80);
      }
    }
  }, [tab, highlightGuide]);

  // First mission of Fundamentos (0) and first mission of OSINT (12) start unlocked;
  // inside each track, missions unlock sequentially, or when prior track is finished.
  const isUnlocked = useCallback(
    (missionId: number): boolean => {
      if (done.includes(missionId)) return true;
      for (let cIdx = 0; cIdx < LAB_CATEGORIES.length; cIdx += 1) {
        const cat = LAB_CATEGORIES[cIdx];
        const pos = cat.ids.indexOf(missionId);
        if (pos === -1) continue;
        if (pos === 0) {
          if (cat.id === 'fundamentos' || cat.id === 'osint') return true;
          const prevCat = LAB_CATEGORIES[cIdx - 1];
          const prevLast = prevCat.ids[prevCat.ids.length - 1];
          return done.includes(prevLast);
        }
        return done.includes(cat.ids[pos - 1]);
      }
      return missionId === 0;
    },
    [done]
  );

  const nextUnlockedMissionId = useMemo(() => {
    const curCatIdx = LAB_CATEGORIES.findIndex((c) => c.ids.includes(cur));
    if (curCatIdx >= 0) {
      const cat = LAB_CATEGORIES[curCatIdx];
      const pos = cat.ids.indexOf(cur);
      if (pos >= 0 && pos < cat.ids.length - 1) {
        return cat.ids[pos + 1];
      }
      if (curCatIdx < LAB_CATEGORIES.length - 1) {
        return LAB_CATEGORIES[curCatIdx + 1].ids[0];
      }
    }
    return null;
  }, [cur]);

  const appendLines = useCallback((...lines: string[]) => {
    setTerminalLines((prev) => [...prev, ...lines]);
  }, []);

  const openMission = useCallback(
    (missionId: number) => {
      if (!isUnlocked(missionId)) return;
      setCur(missionId);
      setMobileMenuOpen(false);
      if (done.includes(missionId)) {
        setMode('practice');
      } else {
        setMode('lesson');
      }
    },
    [done, isUnlocked]
  );

  const startPractice = useCallback(
    (missionId: number) => {
      const m = LAB_MISSIONS[missionId];
      setMode('practice');
      const howToAnswer = m.accept
        ? 'Quando souber a resposta, escreva-a diretamente (com ou sem a palavra "responder" antes).'
        : 'Esta missão conclui-se executando o comando certo, sem precisar de "responder".';
      appendLines(
        '',
        `== Missão ${missionId + 1}: ${m.n} ==`,
        `Objetivo: ${m.obj}`,
        m.d,
        howToAnswer,
        'Escreva "ajuda" para ver os comandos, ou "dica" se ficar preso.'
      );
      window.setTimeout(() => {
        terminalInputRef.current?.focus();
      }, 60);
    },
    [appendLines]
  );

  const completeMission = useCallback(
    (missionId: number) => {
      const mission = LAB_MISSIONS[missionId];
      if (!done.includes(missionId)) {
        persistDone([...done, missionId]);
        awardLabMissionXp(missionId, mission.n)
          .then((awarded) => {
            if (awarded) {
              refreshProfile().catch(() => undefined);
            }
          })
          .catch(() => undefined);
      }
      setWinPulseKey((k) => k + 1);
      appendLines(
        done.length + (done.includes(missionId) ? 0 : 1) >= LAB_MISSIONS.length
          ? 'Concluiu todas as 20 missões do laboratório! Parabéns!'
          : 'Missão concluída! Clique em "Avançar para a próxima missão" quando estiver pronto.'
      );
    },
    [appendLines, done, persistDone, refreshProfile]
  );

  const runCommand = useCallback(
    (raw: string) => {
      const c = raw.trim();
      if (!c) return;

      const k = c.toLowerCase().replace(/\s+/g, ' ');
      const m = LAB_MISSIONS[cur];
      if (k === 'clear') {
        setTerminalLines([]);
        return;
      }

      appendLines(`aluno@kali:~$ ${c}`);

      if (k === 'ajuda' || k === 'help') {
        appendLines(
          'Comandos: ls, ls -l, cat, grep, ifconfig, ip a, nmap, dig, nslookup, whois, exiftool, curl, hydra, hashcat, john, jwt-decode, python3, ss -tulpn, whoami, sudo -l, chmod, ufw, dica, clear. Para responder, escreva a resposta diretamente.'
        );
        return;
      }
      if (k === 'dica') {
        appendLines(m.h);
        return;
      }

      if (m.accept) {
        const resp = c.toLowerCase().startsWith('responder ') ? c.slice(10) : c;
        if (m.accept.includes(normalizeAnswer(resp))) {
          appendLines('Correto!');
          completeMission(cur);
          return;
        }
      }

      if (m.win && k === m.win.cmd.toLowerCase()) {
        appendLines(m.win.out);
        completeMission(cur);
        return;
      }

      if (m.win && (k.startsWith('chmod ') || k.startsWith('ufw '))) {
        appendLines('Esse comando não cumpre o objetivo desta missão.');
        return;
      }

      const normalizedCmdKey = Object.keys(m.c).find(
        (key) => key.toLowerCase() === k || `"${key.toLowerCase()}"` === k
      );
      if (normalizedCmdKey) {
        appendLines(m.c[normalizedCmdKey]);
        return;
      }

      appendLines(
        m.accept
          ? 'Ainda não é isso, ou o comando não existe nesta missão. Escreva "dica" se ficar preso.'
          : 'Esse comando não é reconhecido nesta missão. Escreva "dica" se ficar preso.'
      );
    },
    [appendLines, completeMission, cur]
  );

  const handleReset = () => {
    persistDone([]);
    setTerminalLines([]);
    setCur(0);
    setMode('lesson');
    setConfirmReset(false);
    setMobileMenuOpen(false);
  };

  const activeMission = LAB_MISSIONS[cur];
  const activeGuide = LAB_GUIDES[activeMission.guia];
  const progressPct = Math.round((done.length / LAB_MISSIONS.length) * 100);
  const canAdvance =
    done.includes(cur) && nextUnlockedMissionId !== null && isUnlocked(nextUnlockedMissionId);
  const allCompleted = done.length >= LAB_MISSIONS.length;

  const filteredGuides = useMemo(() => {
    const q = guideFilter.trim().toLowerCase();
    const entries = Object.entries(LAB_GUIDES) as [string, LabGuide][];
    if (!q) return entries;
    return entries.filter(
      ([, g]) =>
        g.t.toLowerCase().includes(q) ||
        g.p.toLowerCase().includes(q) ||
        g.defense.toLowerCase().includes(q)
    );
  }, [guideFilter]);

  const renderMissionCatalog = (onPicked?: () => void) => (
    <div className="d-flex flex-column gap-3">
      {LAB_CATEGORIES.map((cat) => {
        const catDoneCount = cat.ids.filter((id) => done.includes(id)).length;
        return (
          <div key={cat.id}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <div className="sx-lab-cat-title mb-0">{cat.nome}</div>
              <span className="tabular-nums" style={{ fontSize: 11, color: '#64748b' }}>
                {catDoneCount}/{cat.ids.length}
              </span>
            </div>
            <div className="d-flex flex-column gap-1">
              {cat.ids.map((id) => {
                const mission = LAB_MISSIONS[id];
                const unlocked = isUnlocked(id);
                const completed = done.includes(id);
                const isActive = id === cur;
                const displayIdx = ORDERED_ALL_IDS.indexOf(id) + 1;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      openMission(id);
                      onPicked?.();
                    }}
                    className={`sx-lab-mission-btn ${isActive ? 'active' : ''} ${
                      completed ? 'completed' : ''
                    }`}
                  >
                    <span className="sx-lab-mission-state" aria-hidden="true">
                      {completed ? (
                        <i className="fa fa-check-circle text-success" />
                      ) : unlocked ? (
                        <span className="sx-lab-mission-num tabular-nums">{displayIdx}</span>
                      ) : (
                        <i className="fa fa-lock text-secondary" />
                      )}
                    </span>
                    <span className="min-w-0 text-truncate">
                      <span className="tabular-nums me-1 opacity-75">{displayIdx}.</span>
                      {mission.n}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="container-xl py-3 py-md-4">
      {/* Header Card */}
      <div className="sx-card mb-3">
        <div className="sx-card-body py-3">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div>
              <div className="d-flex align-items-center gap-2 mb-1">
                <i className="fa fa-terminal text-danger" />
                <h1 className="h4 mb-0">Laboratório Prático</h1>
              </div>
              <p className="small mb-0 d-none d-sm-block" style={{ color: '#94a3b8' }}>
                Aprenda na prática com missões guiadas no terminal, alvos simulados e scripts de defesa.
              </p>
            </div>

            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 w-100 w-md-auto">
              <div style={{ minWidth: 0, flex: '1 1 180px', maxWidth: 280 }}>
                <div className="d-flex justify-content-between align-items-center small mb-1">
                  <span className="tabular-nums fw-semibold text-light">
                    {done.length * 20} XP
                  </span>
                  <span className="tabular-nums text-secondary">
                    {done.length}/{LAB_MISSIONS.length} missões ({progressPct}%)
                  </span>
                </div>
                <div
                  className="rounded-pill overflow-hidden"
                  style={{ height: 7, background: 'rgba(226,232,240,0.08)' }}
                >
                  <div
                    className="sx-rank-progress-fill"
                    style={{
                      width: `${progressPct}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #991b1b, #dc2626, #f87171)',
                    }}
                  />
                </div>
              </div>

              {confirmReset ? (
                <div className="d-flex align-items-center gap-2">
                  <button type="button" className="btn btn-danger btn-sm" onClick={handleReset}>
                    Confirmar reinício
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmReset(true)}
                >
                  <i className="fa fa-rotate-left me-1" />
                  Recomeçar
                </button>
              )}
            </div>
          </div>

          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-3 pt-3 border-top border-secondary border-opacity-25">
            <div className="sx-segmented" role="tablist" aria-label="Áreas do Laboratório">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'missions'}
                className={`sx-seg-btn border-0 ${tab === 'missions' ? 'active' : ''}`}
                style={{ backgroundColor: tab === 'missions' ? undefined : 'transparent' }}
                onClick={() => setTab('missions')}
              >
                <i className="fa fa-terminal me-2" />
                Missões
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'sandbox'}
                className={`sx-seg-btn border-0 ${tab === 'sandbox' ? 'active' : ''}`}
                style={{ backgroundColor: tab === 'sandbox' ? undefined : 'transparent' }}
                onClick={() => setTab('sandbox')}
              >
                <i className="fa fa-crosshairs me-2" />
                Alvos &amp; Falhas
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'scripts'}
                className={`sx-seg-btn border-0 ${tab === 'scripts' ? 'active' : ''}`}
                style={{ backgroundColor: tab === 'scripts' ? undefined : 'transparent' }}
                onClick={() => setTab('scripts')}
              >
                <i className="fa fa-code me-2" />
                Scripts
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'guide'}
                className={`sx-seg-btn border-0 ${tab === 'guide' ? 'active' : ''}`}
                style={{ backgroundColor: tab === 'guide' ? undefined : 'transparent' }}
                onClick={() => {
                  setHighlightGuide(null);
                  setTab('guide');
                }}
              >
                <i className="fa fa-book-open me-2" />
                Guia
              </button>
            </div>
          </div>
        </div>
      </div>

      {tab === 'missions' && (
        <div className="row g-3 g-lg-4 align-items-start">
          {/* Mobile Compact Mission Switcher */}
          <div className="col-12 d-lg-none">
            <div className="sx-card">
              <div className="sx-card-body py-2 px-3">
                <button
                  type="button"
                  className="btn w-100 d-flex align-items-center justify-content-between gap-2 p-1 border-0 text-start text-light"
                  style={{ background: 'transparent' }}
                  aria-expanded={mobileMenuOpen}
                  onClick={() => setMobileMenuOpen((v) => !v)}
                >
                  <span className="min-w-0">
                    <span className="d-block small text-danger fw-semibold" style={{ fontSize: 11 }}>
                      {activeMission.track} · {activeMission.level}
                    </span>
                    <span className="fw-semibold text-truncate d-block" style={{ fontSize: 14 }}>
                      {done.includes(cur) ? '✓ ' : ''}
                      {activeMission.n}
                    </span>
                  </span>
                  <span className="btn btn-secondary btn-sm flex-shrink-0">
                    {mobileMenuOpen ? 'Fechar trilhas' : 'Trilhas (20)'}
                    <i
                      className={`fa ${mobileMenuOpen ? 'fa-chevron-up' : 'fa-chevron-down'} ms-1`}
                    />
                  </span>
                </button>

                {mobileMenuOpen && (
                  <div className="pt-3 mt-2 border-top border-secondary border-opacity-25 sx-lab-mobile-drawer">
                    {renderMissionCatalog(() => setMobileMenuOpen(false))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Sticky Mission Sidebar */}
          <div className="col-lg-4 d-none d-lg-block">
            <div className="sx-card sticky-lg-top" style={{ top: 76 }}>
              <div className="sx-card-header d-flex justify-content-between align-items-center">
                <span>Trilhas de Evolução</span>
                <span className="tabular-nums small text-secondary">
                  {done.length}/{LAB_MISSIONS.length}
                </span>
              </div>
              <div className="sx-card-body sx-lab-catalog-scroll">{renderMissionCatalog()}</div>
            </div>
          </div>

          {/* Mission Lesson / Terminal Practice Workspace */}
          <div className="col-12 col-lg-8">
            {mode === 'lesson' ? (
              <div key={`lesson-${cur}`} className="sx-card sx-page-enter">
                <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <span className="text-danger fw-semibold">
                    Aula · {activeMission.track} · {activeMission.level}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setHighlightGuide(activeMission.guia);
                      setTab('guide');
                    }}
                  >
                    <i className="fa fa-book-open me-1" />
                    Abrir no Guia
                  </button>
                </div>
                <div className="sx-card-body">
                  <h2 className="h4 mb-2">{activeGuide.t}</h2>
                  <p className="mb-3" style={{ color: '#cbd5e1' }}>
                    {activeGuide.p}
                  </p>

                  <ol className="ps-3 mb-4 d-flex flex-column gap-2" style={{ color: '#e2e8f0' }}>
                    {activeGuide.li.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ol>

                  <div
                    className="p-3 rounded-3 mb-3"
                    style={{
                      backgroundColor: '#0d1118',
                      border: '1px solid rgba(226,232,240,0.1)',
                    }}
                  >
                    <div className="small text-danger fw-semibold mb-1">Objetivo da prática</div>
                    <div className="small text-light">{activeMission.obj}</div>
                  </div>

                  <div
                    className="p-3 rounded-3 mb-4 small"
                    style={{
                      backgroundColor: 'rgba(26, 138, 74, 0.08)',
                      border: '1px solid rgba(26, 138, 74, 0.25)',
                      color: '#86efac',
                    }}
                  >
                    <strong>Como defender:</strong> {activeGuide.defense}
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary fw-semibold"
                    onClick={() => startPractice(cur)}
                  >
                    Ir para o terminal e praticar
                    <i className="fa fa-arrow-right ms-2" />
                  </button>
                </div>
              </div>
            ) : (
              <div key={`practice-${cur}`} className="sx-page-enter">
                <div className="sx-card mb-3">
                  <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <span>
                      Missão: {activeMission.n}
                    </span>
                    <div className="d-flex align-items-center gap-2">
                      {done.includes(cur) && (
                        <span className="small text-success fw-semibold">
                          <i className="fa fa-check-circle me-1" />
                          Concluída
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setMode('lesson')}
                      >
                        <i className="fa fa-graduation-cap me-1" />
                        Ver aula
                      </button>
                    </div>
                  </div>
                  <div className="sx-card-body">
                    <div
                      className="p-2 px-3 rounded-3 mb-3 small"
                      style={{
                        backgroundColor: '#0d1118',
                        border: '1px solid rgba(226,232,240,0.09)',
                        color: '#94a3b8',
                      }}
                    >
                      <strong className="text-light">Objetivo:</strong> {activeMission.obj}
                    </div>

                    <p className="mb-2 text-light">{activeMission.d}</p>

                    {activeMission.accept && (
                      <p className="small mb-3" style={{ color: '#94a3b8' }}>
                        Para concluir, escreva a resposta diretamente no terminal (com ou sem{' '}
                        <code>responder</code> antes).
                      </p>
                    )}

                    <div className="d-flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setHighlightGuide(activeMission.guia);
                          setTab('guide');
                        }}
                      >
                        <i className="fa fa-book me-1" />
                        Ver guia desta técnica
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          appendLines('aluno@kali:~$ dica', activeMission.h);
                          terminalInputRef.current?.focus();
                        }}
                      >
                        <i className="fa fa-lightbulb me-1 text-warning" />
                        Mostrar dica
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setTab('sandbox')}
                      >
                        <i className="fa fa-crosshairs me-1 text-danger" />
                        Testar no Alvo Prático
                      </button>
                      {canAdvance && nextUnlockedMissionId !== null && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm fw-semibold w-100 w-sm-auto ms-sm-auto"
                          onClick={() => openMission(nextUnlockedMissionId)}
                        >
                          Avançar para a próxima missão
                          <i className="fa fa-arrow-right ms-1" />
                        </button>
                      )}
                    </div>

                    {allCompleted && (
                      <div
                        className="mt-3 p-3 rounded-3 small text-light"
                        style={{
                          background: 'rgba(26, 138, 74, 0.14)',
                          border: '1px solid rgba(26, 138, 74, 0.45)',
                        }}
                      >
                        <i className="fa fa-trophy text-warning me-2" />
                        <strong>
                          Parabéns! Você concluiu todas as 20 missões do Laboratório Solvex.
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                <LabTerminal
                  lines={terminalLines}
                  winPulseKey={winPulseKey}
                  quickCommands={activeMission.quickCommands}
                  onRunCommand={runCommand}
                  focusInputRef={terminalInputRef}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'sandbox' && <VulnerabilitySandbox />}

      {tab === 'scripts' && <AuditScriptBuilder />}

      {tab === 'guide' && (
        <div className="row g-3 g-lg-4 align-items-start">
          <div className="col-lg-3 d-none d-lg-block">
            <div className="sx-card sticky-lg-top" style={{ top: 76 }}>
              <div className="sx-card-header">Técnicas ({filteredGuides.length})</div>
              <div className="sx-card-body py-2 sx-lab-catalog-scroll">
                {filteredGuides.map(([key, g], idx) => (
                  <button
                    key={key}
                    type="button"
                    className={`sx-lab-mission-btn ${highlightGuide === key ? 'active' : ''}`}
                    onClick={() => {
                      setHighlightGuide(key);
                      guideRefs.current[key]?.scrollIntoView({
                        block: 'start',
                        behavior: 'smooth',
                      });
                    }}
                  >
                    <span className="sx-lab-mission-num tabular-nums">{idx + 1}</span>
                    <span className="text-truncate">{g.t}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="col-12 col-lg-9">
            <div className="sx-card mb-3">
              <div className="sx-card-body py-2 px-3">
                <div className="position-relative">
                  <i
                    className="fa fa-search position-absolute top-50 translate-middle-y text-secondary"
                    style={{ left: 12, fontSize: 13 }}
                  />
                  <input
                    type="search"
                    className="form-control form-control-sm ps-5"
                    placeholder="Filtrar guia técnico (ex: OSINT, DNS, JWT, SQL, Linux, CORS)..."
                    value={guideFilter}
                    onChange={(e) => setGuideFilter(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="d-flex flex-column gap-3" style={{ maxWidth: 820 }}>
              {filteredGuides.map(([key, guide], idx) => {
                const isHl = highlightGuide === key;
                return (
                  <article
                    key={key}
                    ref={(el) => {
                      guideRefs.current[key] = el;
                    }}
                    className={`sx-card ${isHl ? 'border-danger' : ''}`}
                    style={
                      isHl
                        ? { boxShadow: '0 0 0 1px rgba(220, 38, 38, 0.45)', scrollMarginTop: 76 }
                        : { scrollMarginTop: 76 }
                    }
                  >
                    <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                      <div>
                        <span>
                          {idx + 1}. {guide.t}
                        </span>
                        <span className="small text-secondary ms-2">· {guide.level}</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          const match = LAB_MISSIONS.find((m) => m.guia === key);
                          if (match && isUnlocked(match.id)) {
                            openMission(match.id);
                          }
                          setTab('missions');
                        }}
                      >
                        Praticar
                      </button>
                    </div>
                    <div className="sx-card-body">
                      <p className="mb-3" style={{ color: '#cbd5e1' }}>
                        {guide.p}
                      </p>
                      <ol className="ps-3 mb-3 d-flex flex-column gap-2" style={{ color: '#e2e8f0' }}>
                        {guide.li.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ol>
                      <div className="small pt-2 border-top border-secondary border-opacity-25" style={{ color: '#86efac' }}>
                        <strong>Defesa recomendada:</strong> {guide.defense}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
