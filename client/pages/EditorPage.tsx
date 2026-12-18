import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import CodeMirror from '@uiw/react-codemirror';
import { oneDark } from '@codemirror/theme-one-dark';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { php } from '@codemirror/lang-php';
import { sql } from '@codemirror/lang-sql';
import { markdown } from '@codemirror/lang-markdown';
import { json } from '@codemirror/lang-json';
import { cpp } from '@codemirror/lang-cpp';
import { EditorView } from '@codemirror/view';
import {
  buildJsonPreviewHtml,
  buildMarkdownPreviewHtml,
  buildWebPreviewHtml,
  exportSingleFile,
  exportStandaloneHtml,
  exportWorkspaceZip,
  getInstalledRuntimes,
  installRuntime,
  runFileExecution,
  uninstallRuntime,
  type IdeConsoleEntry,
} from '../lib/ideRuntimes';
import { useAuth } from '../context/AuthContext';
import {
  deleteCloudIdeProject,
  fetchCloudIdeProjects,
  fetchCommunityIdeProjects,
  fetchIdeProjectById,
  publishIdeProjectToFeed,
  updateIdeProjectPermissions,
  upsertCloudIdeProject,
} from '../lib/solvexApi';
import { supabase } from '../lib/supabase';
import { PublishProjectModal } from '../components/PublishProjectModal';
import {
  getShareModeFromProject,
  IDE_COLLAB_MIGRATION_SQL,
} from '../lib/ideProjectMeta';
import {
  detectFileMeta,
  IDE_TEMPLATES,
  RUNTIME_PACKS,
  type IdeFile,
  type IdeProject,
  type IdeProjectVisibility,
  type IdeTemplate,
  type RuntimeId,
} from '../lib/ideTemplates';
import type { PostCategory } from '../types/solvex';

const PROJECTS_STORAGE_KEY = 'solvex:ide:projects_v1';
const ACTIVE_PROJECT_KEY = 'solvex:ide:active_project_v1';

type ActivityPanel = 'explorer' | 'runtimes' | 'templates' | 'community' | 'search';
type DesktopRightMode = 'split' | 'preview' | 'console';
type DesktopViewMode = 'split' | 'code' | 'output';
type MobileTab = 'files' | 'code' | 'preview' | 'console' | 'runtimes';

function createProjectFromTemplate(tpl: IdeTemplate): IdeProject {
  return {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: tpl.title.split('·')[0].trim(),
    files: tpl.files.map((f) => ({ ...f })),
    activeFile: tpl.activeFile,
    openTabs: tpl.files.map((f) => f.path),
    updatedAt: Date.now(),
  };
}

function loadInitialProjects(): { projects: IdeProject[]; activeId: string } {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as IdeProject[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const savedId = localStorage.getItem(ACTIVE_PROJECT_KEY);
        const validId = parsed.some((p) => p.id === savedId) ? savedId! : parsed[0].id;
        return { projects: parsed, activeId: validId };
      }
    }
  } catch {
    // fallback to starter template
  }
  const starter = createProjectFromTemplate(IDE_TEMPLATES[0]);
  return { projects: [starter], activeId: starter.id };
}

function getCodeMirrorExtension(filename: string) {
  const ext = filename.trim().toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'html':
    case 'htm':
    case 'svg':
      return html({ autoCloseTags: true });
    case 'css':
      return css();
    case 'js':
    case 'mjs':
    case 'cjs':
      return javascript({ jsx: true });
    case 'ts':
    case 'tsx':
      return javascript({ typescript: true, jsx: true });
    case 'py':
      return python();
    case 'php':
      return php();
    case 'sql':
      return sql();
    case 'md':
    case 'markdown':
      return markdown();
    case 'json':
      return json();
    case 'c':
    case 'cpp':
    case 'h':
      return cpp();
    default:
      return [];
  }
}

export const EditorPage: React.FC = () => {
  const { isAuthenticated, profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialState = useMemo(() => loadInitialProjects(), []);
  const [projects, setProjects] = useState<IdeProject[]>(initialState.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialState.activeId);
  const [cloudSupported, setCloudSupported] = useState(false);
  const [collabSupported, setCollabSupported] = useState<boolean | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'local' | 'saving' | 'synced'>('local');
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [communityProjects, setCommunityProjects] = useState<IdeProject[]>([]);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communitySupported, setCommunitySupported] = useState(true);
  const [copiedPatchSql, setCopiedPatchSql] = useState(false);
  const [remoteUpdateNotice, setRemoteUpdateNotice] = useState<{
    editorName: string;
    revision: number;
  } | null>(null);
  const [hasUnsavedCollabEdits, setHasUnsavedCollabEdits] = useState(false);
  const [loadingSharedId, setLoadingSharedId] = useState<string | null>(null);

  const [installedRuntimes, setInstalledRuntimes] = useState<Set<RuntimeId>>(() =>
    getInstalledRuntimes()
  );
  const [installingId, setInstallingId] = useState<RuntimeId | null>(null);
  const [installStatus, setInstallStatus] = useState<string>('');

  const [activityPanel, setActivityPanel] = useState<ActivityPanel>('explorer');
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [desktopView, setDesktopView] = useState<DesktopViewMode>('split');
  const [rightPaneMode, setRightPaneMode] = useState<DesktopRightMode>('split');
  const [mobileTab, setMobileTab] = useState<MobileTab>('code');

  const [liveAutoPreview, setLiveAutoPreview] = useState(true);
  const [running, setRunning] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<string>('');
  const [previewNonce, setPreviewNonce] = useState(0);
  const [sandboxDoc, setSandboxDoc] = useState<string | null>(null);
  const [sandboxNonce, setSandboxNonce] = useState(0);
  const [fullscreenPreview, setFullscreenPreview] = useState(false);

  const [logs, setLogs] = useState<IdeConsoleEntry[]>([
    {
      id: 'welcome',
      level: 'system',
      text: 'Solvex Studio pronto. Edite código HTML/CSS/JS em tempo real ou instale Python, PHP, C/C++, SQLite, TypeScript, Lua e Shell na aba Linguagens.',
      timestamp: new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    },
  ]);
  const [consoleFilter, setConsoleFilter] = useState<'all' | 'error'>('all');
  const [stdinText, setStdinText] = useState('');
  const [missingRuntimePrompt, setMissingRuntimePrompt] = useState<RuntimeId | null>(null);
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [runtimeQuery, setRuntimeQuery] = useState('');

  // Inline File / Project Inputs & Controlled Menus
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [renamingProject, setRenamingProject] = useState(false);
  const [renameProjectValue, setRenameProjectValue] = useState('');
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [uiNotice, setUiNotice] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [cursorInfo, setCursorInfo] = useState({ line: 1, col: 1 });

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const editorViewRef = useRef<EditorView | null>(null);
  const pendingJumpLineRef = useRef<number | null>(null);
  const hydratedCloudRef = useRef(false);
  const lastCloudSavedAtRef = useRef<number>(0);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const activeFileObj = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.files.find((f) => f.path === activeProject.activeFile) ||
      activeProject.files[0] ||
      null
    );
  }, [activeProject]);

  const activeMeta = useMemo(
    () => (activeFileObj ? detectFileMeta(activeFileObj.path) : null),
    [activeFileObj]
  );

  const activeRuntimeInstalled = activeMeta ? installedRuntimes.has(activeMeta.runtimeId) : true;
  const isProjectOwner =
    !activeProject?.ownerUid || !profile?.uid || activeProject.ownerUid === profile.uid;
  const canEditDirectly =
    isProjectOwner ||
    (activeProject?.visibility === 'public' && Boolean(activeProject?.allowCollabEdit));
  const activeShareMode = getShareModeFromProject(
    activeProject?.visibility,
    activeProject?.allowCollabEdit
  );

  // Persist projects & active project id locally
  useEffect(() => {
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
      localStorage.setItem(ACTIVE_PROJECT_KEY, activeProjectId);
    } catch {
      // ignore quota errors
    }
  }, [projects, activeProjectId]);

  // Hydrate cloud IDE projects when authenticated
  useEffect(() => {
    if (!isAuthenticated || !profile?.uid || hydratedCloudRef.current) return;
    let active = true;
    hydratedCloudRef.current = true;
    void (async () => {
      const res = await fetchCloudIdeProjects();
      if (!active || !res.supported) return;
      setCloudSupported(true);
      setCollabSupported(res.collabSupported);
      setCloudSyncStatus('synced');
      if (res.projects.length === 0) return;
      setProjects((localList) => {
        const mergedMap = new Map<string, IdeProject>();
        for (const lp of localList) mergedMap.set(lp.id, lp);
        for (const cp of res.projects) {
          const existing = mergedMap.get(cp.id);
          if (!existing || cp.updatedAt >= existing.updatedAt) {
            mergedMap.set(cp.id, cp);
          }
        }
        return Array.from(mergedMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
      });
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated, profile?.uid]);

  // Load shared/collaborative project when ?project=<id> is present in URL
  const requestedProjectId = searchParams.get('project') || '';
  useEffect(() => {
    if (!requestedProjectId || !isAuthenticated || !profile?.uid) return;
    let active = true;
    setLoadingSharedId(requestedProjectId);
    void (async () => {
      const res = await fetchIdeProjectById(requestedProjectId);
      if (!active) return;
      setLoadingSharedId(null);
      if (!res) {
        setUiNotice({
          type: 'danger',
          text: 'Projeto não encontrado ou privado do autor.',
        });
        window.setTimeout(() => setUiNotice(null), 4000);
        return;
      }
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === res.project.id);
        if (exists) {
          return prev.map((p) => (p.id === res.project.id ? res.project : p));
        }
        return [res.project, ...prev];
      });
      setActiveProjectId(res.project.id);
      lastCloudSavedAtRef.current = res.project.updatedAt;
      setHasUnsavedCollabEdits(false);
      setRemoteUpdateNotice(null);
      setUiNotice({
        type: 'success',
        text: res.isOwner
          ? `Projeto "${res.project.name}" aberto.`
          : res.canEditDirectly
          ? `Projeto colaborativo "${res.project.name}" aberto para edição.`
          : `Projeto público "${res.project.name}" aberto em modo leitura.`,
      });
      window.setTimeout(() => setUiNotice(null), 3600);
    })();
    return () => {
      active = false;
    };
  }, [requestedProjectId, isAuthenticated, profile?.uid]);

  // Load community public projects when opening the Community sidebar panel
  const loadCommunityProjects = useCallback(async () => {
    if (!isAuthenticated) return;
    setCommunityLoading(true);
    const res = await fetchCommunityIdeProjects(40);
    setCommunitySupported(res.supported);
    setCommunityProjects(res.projects);
    setCommunityLoading(false);
  }, [isAuthenticated]);

  useEffect(() => {
    if (activityPanel === 'community') {
      void loadCommunityProjects();
    }
  }, [activityPanel, loadCommunityProjects]);

  // Gentle realtime update notification for shared/public projects
  useEffect(() => {
    if (!isAuthenticated || !activeProject?.id || activeProject.visibility !== 'public') {
      setRemoteUpdateNotice(null);
      return;
    }
    const channel = supabase
      .channel(`ide-proj-${activeProject.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ide_projects',
          filter: `id=eq.${activeProject.id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown> | undefined;
          if (!row) return;
          const editorUid = String(row.last_edited_by_uid || '');
          const nextRev = Number(row.revision || 0);
          const curRev = Number(activeProject.revision || 1);
          if (editorUid && editorUid !== profile?.uid && nextRev > curRev) {
            setRemoteUpdateNotice({
              editorName: String(row.last_edited_by_name || 'Outro membro'),
              revision: nextRev,
            });
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [
    isAuthenticated,
    activeProject?.id,
    activeProject?.visibility,
    activeProject?.revision,
    profile?.uid,
  ]);

  // Auto-save active project to Supabase cloud with debounce (owner projects only; collaborators save explicitly)
  useEffect(() => {
    if (!cloudSupported || !activeProject || !isProjectOwner) return;
    if (activeProject.updatedAt <= lastCloudSavedAtRef.current) return;
    setCloudSyncStatus('saving');
    const timer = window.setTimeout(() => {
      void upsertCloudIdeProject(activeProject, { editorName: profile?.fullname }).then((res) => {
        if (res.ok) {
          lastCloudSavedAtRef.current = activeProject.updatedAt;
          setCloudSyncStatus('synced');
          if (res.collabSchemaReady !== undefined) {
            setCollabSupported(res.collabSchemaReady);
          }
        } else {
          setCloudSyncStatus('local');
        }
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [cloudSupported, activeProject, isProjectOwner, profile?.fullname]);

  // Listen to sandboxed preview/JS console postMessage bridge
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as { source?: string; level?: IdeConsoleEntry['level']; text?: string } | null;
      if (!data || data.source !== 'solvex-ide' || !data.text) return;
      setLogs((prev) => [
        ...prev.slice(-140),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          level: data.level || 'log',
          text: data.text || '',
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        },
      ]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Close export dropdown on outside click or Escape
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(ev.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

  const flashNotice = useCallback((type: 'success' | 'danger', text: string) => {
    setUiNotice({ type, text });
    window.setTimeout(() => setUiNotice(null), 3200);
  }, []);

  const updateActiveProject = useCallback(
    (updater: (proj: IdeProject) => IdeProject) => {
      if (!isProjectOwner && canEditDirectly) {
        setHasUnsavedCollabEdits(true);
      }
      setProjects((prev) =>
        prev.map((proj) =>
          proj.id === activeProject.id ? { ...updater(proj), updatedAt: Date.now() } : proj
        )
      );
    },
    [activeProject.id, isProjectOwner, canEditDirectly]
  );

  // Live Auto-Preview for Web (HTML/CSS/JS), Markdown, and JSON
  useEffect(() => {
    if (!activeProject || !activeFileObj || !liveAutoPreview) return;
    const meta = detectFileMeta(activeFileObj.path);
    const hasWebFiles = activeProject.files.some((f) => /\.(html?|css|svg)$/i.test(f.path));

    const timer = window.setTimeout(() => {
      if (meta.runtimeId === 'web' || (meta.runtimeId === 'javascript' && hasWebFiles)) {
        setPreviewDoc(buildWebPreviewHtml(activeProject.files, activeFileObj.path));
      } else if (meta.runtimeId === 'markdown') {
        setPreviewDoc(buildMarkdownPreviewHtml(activeFileObj.content));
      } else if (meta.runtimeId === 'json') {
        setPreviewDoc(buildJsonPreviewHtml(activeFileObj.content).html);
      }
    }, 240);

    return () => window.clearTimeout(timer);
  }, [activeProject, activeFileObj, liveAutoPreview]);

  const handleRun = useCallback(
    async (forceRuntimeOverride?: RuntimeId) => {
      if (!activeProject || !activeFileObj) return;
      setMissingRuntimePrompt(null);
      setRunning(true);

      const currentInstalled = forceRuntimeOverride
        ? new Set(installedRuntimes).add(forceRuntimeOverride)
        : installedRuntimes;
      const meta = detectFileMeta(activeFileObj.path);

      if (!currentInstalled.has(meta.runtimeId)) {
        setMissingRuntimePrompt(meta.runtimeId);
        setRunning(false);
        if (window.innerWidth < 992) {
          setMobileTab('console');
        }
        return;
      }

      try {
        const result = await runFileExecution({
          files: activeProject.files,
          activeFile: activeFileObj,
          stdinText,
        });

        if (result.runtimeMissing) {
          setMissingRuntimePrompt(result.runtimeMissing);
        }

        setLogs((prev) => [...prev.slice(-100), ...result.logs]);
        setLastDurationMs(result.durationMs);

        if (desktopView === 'code') {
          setDesktopView('split');
        }

        if (result.previewHtml !== null) {
          setPreviewDoc(result.previewHtml);
          setPreviewNonce((n) => n + 1);
          if (window.innerWidth < 992) {
            setMobileTab('preview');
          } else if (rightPaneMode === 'console') {
            setRightPaneMode('split');
          }
        } else if (result.sandboxIframeHtml) {
          setSandboxDoc(result.sandboxIframeHtml);
          setSandboxNonce((n) => n + 1);
          if (window.innerWidth < 992) {
            setMobileTab('console');
          } else if (rightPaneMode === 'preview') {
            setRightPaneMode('split');
          }
        } else {
          if (window.innerWidth < 992) {
            setMobileTab('console');
          } else if (rightPaneMode === 'preview') {
            setRightPaneMode('split');
          }
        }
      } finally {
        setRunning(false);
      }
    },
    [activeProject, activeFileObj, installedRuntimes, stdinText, rightPaneMode, desktopView]
  );

  // Keyboard shortcuts: Ctrl+Enter -> Run, Ctrl+S -> Refresh preview / save
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleRun();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (cloudSupported && activeProject && canEditDirectly) {
          setCloudSyncStatus('saving');
          void upsertCloudIdeProject(activeProject, { editorName: profile?.fullname }).then(
            (res) => {
              if (res.ok) {
                lastCloudSavedAtRef.current = activeProject.updatedAt;
                setCloudSyncStatus('synced');
                setHasUnsavedCollabEdits(false);
                if (res.revision) {
                  setProjects((prev) =>
                    prev.map((p) =>
                      p.id === activeProject.id ? { ...p, revision: res.revision } : p
                    )
                  );
                }
                flashNotice(
                  'success',
                  isProjectOwner
                    ? 'Projeto salvo na nuvem e localmente.'
                    : 'Alterações colaborativas salvas no projeto!'
                );
              } else {
                setCloudSyncStatus('local');
                flashNotice('danger', res.error || 'Erro ao salvar na nuvem.');
              }
            }
          );
        } else if (!isProjectOwner && !canEditDirectly) {
          flashNotice(
            'danger',
            'Projeto em modo leitura. Clique em "Criar Minha Cópia" para editar.'
          );
        } else {
          flashNotice('success', 'Projeto salvo localmente.');
        }
        if (activeProject && activeFileObj) {
          const meta = detectFileMeta(activeFileObj.path);
          if (meta.runtimeId === 'web') {
            setPreviewDoc(buildWebPreviewHtml(activeProject.files, activeFileObj.path));
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    handleRun,
    flashNotice,
    activeProject,
    activeFileObj,
    cloudSupported,
    canEditDirectly,
    isProjectOwner,
    profile?.fullname,
  ]);

  const handleInstallRuntime = async (id: RuntimeId, autoRunAfter = false) => {
    if (installingId) return;
    setInstallingId(id);
    setInstallStatus('Iniciando download...');
    try {
      const next = await installRuntime(id, (msg) => setInstallStatus(msg));
      setInstalledRuntimes(next);
      setMissingRuntimePrompt(null);
      const pack = RUNTIME_PACKS.find((p) => p.id === id);
      flashNotice('success', `${pack?.name || id} instalado com sucesso!`);
      setLogs((prev) => [
        ...prev,
        {
          id: `${Date.now()}-inst`,
          level: 'info',
          text: `[Instalador] ${pack?.name || id} (${pack?.version || ''}) instalado e pronto para uso.`,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        },
      ]);
      if (autoRunAfter) {
        await handleRun(id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao baixar runtime.';
      flashNotice('danger', msg);
      setLogs((prev) => [
        ...prev,
        {
          id: `${Date.now()}-inst-err`,
          level: 'error',
          text: `[Instalador] ${msg}`,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        },
      ]);
    } finally {
      setInstallingId(null);
      setInstallStatus('');
    }
  };

  const handleUninstallRuntime = (id: RuntimeId) => {
    const next = uninstallRuntime(id);
    setInstalledRuntimes(next);
    const pack = RUNTIME_PACKS.find((p) => p.id === id);
    flashNotice('success', `${pack?.name || id} removido.`);
  };

  const focusEditorLine = useCallback((lineNumber: number) => {
    const view = editorViewRef.current;
    if (!view) return;
    const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
    const lineInfo = view.state.doc.line(clamped);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
    view.focus();
  }, []);

  const handleSelectFile = (path: string, lineNumber?: number) => {
    if (typeof lineNumber === 'number') {
      if (activeFileObj?.path === path && editorViewRef.current) {
        focusEditorLine(lineNumber);
      } else {
        pendingJumpLineRef.current = lineNumber;
      }
    }
    updateActiveProject((proj) => ({
      ...proj,
      activeFile: path,
      openTabs: proj.openTabs.includes(path) ? proj.openTabs : [...proj.openTabs, path],
    }));
    setMissingRuntimePrompt(null);
    if (window.innerWidth < 992) {
      setMobileTab('code');
    }
  };

  const handleCloseTab = (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    updateActiveProject((proj) => {
      const remaining = proj.openTabs.filter((t) => t !== path);
      const nextActive =
        proj.activeFile === path
          ? remaining[remaining.length - 1] || proj.files[0]?.path || ''
          : proj.activeFile;
      return {
        ...proj,
        openTabs: remaining,
        activeFile: nextActive,
      };
    });
  };

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFileName.trim().replace(/^\/+/, '');
    if (!clean) return;
    if (activeProject.files.some((f) => f.path.toLowerCase() === clean.toLowerCase())) {
      flashNotice('danger', `O arquivo "${clean}" já existe neste projeto.`);
      return;
    }
    const meta = detectFileMeta(clean);
    const pack = RUNTIME_PACKS.find((p) => p.id === meta.runtimeId);
    const starterContent =
      pack && pack.sampleFilename.split('.').pop() === clean.split('.').pop()
        ? pack.sampleCode
        : '';

    updateActiveProject((proj) => ({
      ...proj,
      files: [...proj.files, { path: clean, content: starterContent }],
      activeFile: clean,
      openTabs: [...proj.openTabs, clean],
    }));
    setCreatingFile(false);
    setNewFileName('');
    if (window.innerWidth < 992) {
      setMobileTab('code');
    }
  };

  const handleCreateSampleFromRuntime = (runtimeId: RuntimeId) => {
    const pack = RUNTIME_PACKS.find((p) => p.id === runtimeId);
    if (!pack) return;
    let candidate = pack.sampleFilename;
    let counter = 1;
    while (activeProject.files.some((f) => f.path.toLowerCase() === candidate.toLowerCase())) {
      const parts = pack.sampleFilename.split('.');
      candidate = `${parts[0]}_${counter}.${parts.slice(1).join('.')}`;
      counter++;
    }
    updateActiveProject((proj) => ({
      ...proj,
      files: [...proj.files, { path: candidate, content: pack.sampleCode }],
      activeFile: candidate,
      openTabs: [...proj.openTabs, candidate],
    }));
    flashNotice('success', `Arquivo "${candidate}" criado.`);
    if (window.innerWidth < 992) {
      setMobileTab('code');
    }
  };

  const handleRenameSubmit = (e: React.FormEvent, oldPath: string) => {
    e.preventDefault();
    const clean = renameValue.trim().replace(/^\/+/, '');
    if (!clean || clean === oldPath) {
      setRenamingPath(null);
      return;
    }
    if (activeProject.files.some((f) => f.path.toLowerCase() === clean.toLowerCase())) {
      flashNotice('danger', 'Já existe outro arquivo com este nome.');
      return;
    }
    updateActiveProject((proj) => ({
      ...proj,
      files: proj.files.map((f) => (f.path === oldPath ? { ...f, path: clean } : f)),
      activeFile: proj.activeFile === oldPath ? clean : proj.activeFile,
      openTabs: proj.openTabs.map((t) => (t === oldPath ? clean : t)),
    }));
    setRenamingPath(null);
  };

  const handleDeleteFile = (path: string) => {
    if (activeProject.files.length <= 1) {
      flashNotice('danger', 'Mantenha pelo menos 1 arquivo no projeto.');
      return;
    }
    updateActiveProject((proj) => {
      const files = proj.files.filter((f) => f.path !== path);
      const openTabs = proj.openTabs.filter((t) => t !== path);
      const nextActive =
        proj.activeFile === path ? openTabs[0] || files[0]?.path || '' : proj.activeFile;
      return {
        ...proj,
        files,
        openTabs,
        activeFile: nextActive,
      };
    });
  };

  const handleLoadTemplate = (tpl: IdeTemplate) => {
    const newProj = createProjectFromTemplate(tpl);
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    flashNotice('success', `Projeto "${newProj.name}" aberto.`);
    if (window.innerWidth < 992) {
      setMobileTab('code');
    }
  };

  const handleCreateBlankProject = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newProjectName.trim() || 'Novo Projeto';
    const proj: IdeProject = {
      id: `proj-${Date.now()}`,
      name: title,
      files: [{ path: 'index.html', content: RUNTIME_PACKS[0].sampleCode }],
      activeFile: 'index.html',
      openTabs: ['index.html'],
      updatedAt: Date.now(),
    };
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    setNewProjectName('');
    setCreatingProject(false);
    setConfirmDeleteProject(false);
    flashNotice('success', `Projeto "${title}" criado.`);
  };

  const handleRenameProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = renameProjectValue.trim();
    if (!clean) {
      setRenamingProject(false);
      return;
    }
    updateActiveProject((proj) => ({ ...proj, name: clean }));
    setRenamingProject(false);
    flashNotice('success', `Projeto renomeado para "${clean}".`);
  };

  const handleDeleteCurrentProject = () => {
    if (projects.length <= 1) {
      flashNotice('danger', 'Mantenha pelo menos 1 projeto no Studio.');
      return;
    }
    const deletedId = activeProject.id;
    const deletedName = activeProject.name;
    const remaining = projects.filter((p) => p.id !== deletedId);
    setProjects(remaining);
    setActiveProjectId(remaining[0].id);
    setConfirmDeleteProject(false);
    if (cloudSupported) {
      void deleteCloudIdeProject(deletedId);
    }
    flashNotice('success', `Projeto "${deletedName}" removido.`);
  };

  const handleManualCloudSave = async () => {
    if (!activeProject) return;
    if (!isProjectOwner && !canEditDirectly) {
      flashNotice('danger', 'Este projeto está em modo somente leitura. Crie uma cópia para editar.');
      return;
    }
    if (!cloudSupported && isProjectOwner) {
      flashNotice('success', 'Projeto salvo no armazenamento local deste navegador.');
      return;
    }
    setCloudSyncStatus('saving');
    const res = await upsertCloudIdeProject(activeProject, { editorName: profile?.fullname });
    if (res.ok) {
      lastCloudSavedAtRef.current = activeProject.updatedAt;
      setCloudSyncStatus('synced');
      setHasUnsavedCollabEdits(false);
      if (res.collabSchemaReady !== undefined) {
        setCollabSupported(res.collabSchemaReady);
      }
      if (res.revision) {
        setProjects((prev) =>
          prev.map((p) => (p.id === activeProject.id ? { ...p, revision: res.revision } : p))
        );
      }
      flashNotice(
        'success',
        isProjectOwner
          ? 'Projeto sincronizado na nuvem Solvex!'
          : 'Alterações colaborativas salvas com sucesso!'
      );
    } else {
      setCloudSyncStatus('local');
      flashNotice(
        'danger',
        res.error || 'Falha ao sincronizar com a nuvem; mantido salvo localmente.'
      );
    }
  };

  const handleForkActiveProject = () => {
    if (!activeProject || !profile?.uid) return;
    const forked: IdeProject = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${activeProject.name} (Cópia)`,
      description: activeProject.description || '',
      files: activeProject.files.map((f) => ({ ...f })),
      activeFile: activeProject.activeFile,
      openTabs: [...activeProject.openTabs],
      updatedAt: Date.now(),
      ownerUid: profile.uid,
      ownerName: profile.fullname,
      ownerUsername: profile.username,
      visibility: 'private',
      allowCollabEdit: false,
      revision: 1,
    };
    setProjects((prev) => [forked, ...prev]);
    setActiveProjectId(forked.id);
    setHasUnsavedCollabEdits(false);
    setRemoteUpdateNotice(null);
    if (searchParams.has('project')) {
      setSearchParams({}, { replace: true });
    }
    flashNotice('success', `Cópia privada "${forked.name}" criada! Agora você é o dono.`);
  };

  const handleRefreshSharedProject = async () => {
    if (!activeProject) return;
    const res = await fetchIdeProjectById(activeProject.id);
    if (!res) {
      flashNotice('danger', 'Não foi possível recarregar o projeto da nuvem.');
      return;
    }
    setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
    lastCloudSavedAtRef.current = res.project.updatedAt;
    setHasUnsavedCollabEdits(false);
    setRemoteUpdateNotice(null);
    flashNotice('success', 'Projeto atualizado com a versão mais recente da nuvem.');
  };

  const handlePublishProject = async (params: {
    description: string;
    category: PostCategory;
    visibility: IdeProjectVisibility;
    allowCollabEdit: boolean;
    includeCodeSnippet: boolean;
  }) => {
    const res = await publishIdeProjectToFeed({
      project: activeProject,
      description: params.description,
      category: params.category,
      visibility: params.visibility,
      allowCollabEdit: params.allowCollabEdit,
      includeCodeSnippet: params.includeCodeSnippet,
      editorName: profile?.fullname,
    });
    setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
    lastCloudSavedAtRef.current = res.project.updatedAt;
    setCloudSupported(true);
    setCollabSupported(res.collabSchemaReady);
    setCloudSyncStatus('synced');
    if (params.visibility === 'public') {
      void loadCommunityProjects();
    }
    return { postId: res.postId, collabSchemaReady: res.collabSchemaReady };
  };

  const handleSavePermissionsOnly = async (params: {
    description: string;
    visibility: IdeProjectVisibility;
    allowCollabEdit: boolean;
  }) => {
    const nextProject: IdeProject = {
      ...activeProject,
      description: params.description,
      visibility: params.visibility,
      allowCollabEdit: params.visibility === 'public' && params.allowCollabEdit,
      updatedAt: Date.now(),
    };
    const saveRes = await upsertCloudIdeProject(nextProject, { editorName: profile?.fullname });
    if (!saveRes.ok) {
      throw new Error(saveRes.error || 'Erro ao salvar permissões.');
    }
    const permRes = await updateIdeProjectPermissions({
      projectId: nextProject.id,
      visibility: nextProject.visibility || 'private',
      allowCollabEdit: Boolean(nextProject.allowCollabEdit),
      description: nextProject.description,
    });
    if (!permRes.ok && saveRes.collabSchemaReady) {
      throw new Error(permRes.error || 'Erro ao atualizar permissões.');
    }
    setProjects((prev) => prev.map((p) => (p.id === nextProject.id ? nextProject : p)));
    lastCloudSavedAtRef.current = nextProject.updatedAt;
    flashNotice('success', 'Permissões do projeto atualizadas.');
    if (nextProject.visibility === 'public') {
      void loadCommunityProjects();
    }
  };

  const handleCopyActiveFile = async () => {
    if (!activeFileObj) return;
    try {
      await navigator.clipboard.writeText(activeFileObj.content);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      flashNotice('danger', 'Não foi possível copiar para a área de transferência.');
    }
  };

  const handleFormatJson = () => {
    if (!activeFileObj) return;
    try {
      const formatted = JSON.stringify(JSON.parse(activeFileObj.content), null, 2);
      updateActiveProject((proj) => ({
        ...proj,
        files: proj.files.map((f) => (f.path === activeFileObj.path ? { ...f, content: formatted } : f)),
      }));
      flashNotice('success', 'JSON formatado com sucesso.');
    } catch (err) {
      flashNotice('danger', err instanceof Error ? err.message : 'JSON inválido para formatação.');
    }
  };

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const imported: IdeFile[] = [];
    for (const file of Array.from(fileList)) {
      const content = await file.text();
      imported.push({ path: file.name, content });
    }
    e.target.value = '';

    updateActiveProject((proj) => {
      const merged = [...proj.files];
      const nextTabs = [...proj.openTabs];
      for (const imp of imported) {
        const idx = merged.findIndex((f) => f.path === imp.path);
        if (idx >= 0) merged[idx] = imp;
        else merged.push(imp);
        if (!nextTabs.includes(imp.path)) nextTabs.push(imp.path);
      }
      return {
        ...proj,
        files: merged,
        openTabs: nextTabs,
        activeFile: imported[0].path,
      };
    });
    flashNotice('success', `${imported.length} arquivo(s) importado(s).`);
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !activeProject) return [];
    const results: { path: string; line: number; text: string }[] = [];
    for (const f of activeProject.files) {
      f.content.split('\n').forEach((lineText, idx) => {
        if (lineText.toLowerCase().includes(q)) {
          results.push({ path: f.path, line: idx + 1, text: lineText.trim() });
        }
      });
    }
    return results.slice(0, 50);
  }, [searchQuery, activeProject]);

  const codeMirrorExtensions = useMemo(() => {
    const langExt = activeFileObj ? getCodeMirrorExtension(activeFileObj.path) : [];
    return [langExt, EditorView.lineWrapping];
  }, [activeFileObj?.path]);

  const renderSidebarContent = () => {
    if (activityPanel === 'explorer') {
      return (
        <div className="sx-ide-panel-body">
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span className="sx-ide-panel-title">Explorador</span>
            <div className="d-flex align-items-center gap-1">
              <button
                type="button"
                className="sx-ide-mini-btn"
                title="Novo Arquivo"
                onClick={() => setCreatingFile((v) => !v)}
              >
                <i className="fa fa-file-circle-plus" />
              </button>
              <button
                type="button"
                className="sx-ide-mini-btn"
                title="Importar Arquivo"
                onClick={() => uploadInputRef.current?.click()}
              >
                <i className="fa fa-file-arrow-up" />
              </button>
              <button
                type="button"
                className="sx-ide-mini-btn"
                title="Exportar Projeto (.zip)"
                onClick={() => exportWorkspaceZip(activeProject.files, activeProject.name)}
              >
                <i className="fa fa-file-zipper" />
              </button>
            </div>
          </div>

          {creatingFile && (
            <form onSubmit={handleCreateFile} className="mb-2">
              <div className="input-group input-group-sm">
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="ex: app.py ou src/api.ts"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  OK
                </button>
              </div>
            </form>
          )}

          <div className="d-flex flex-column gap-1">
            {activeProject.files.map((file) => {
              const meta = detectFileMeta(file.path);
              const isActive = activeFileObj?.path === file.path;
              return (
                <div
                  key={file.path}
                  className={`sx-ide-file-row ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelectFile(file.path)}
                >
                  {renamingPath === file.path ? (
                    <form
                      onSubmit={(e) => handleRenameSubmit(e, file.path)}
                      onClick={(e) => e.stopPropagation()}
                      className="w-100"
                    >
                      <input
                        type="text"
                        className="form-control form-control-sm py-0"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={() => setRenamingPath(null)}
                        autoFocus
                      />
                    </form>
                  ) : (
                    <>
                      <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                        <i className={meta.iconClass} style={{ color: meta.color, width: 16 }} />
                        <span className="text-truncate small">{file.path}</span>
                      </div>
                      <div
                        className="sx-ide-file-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="sx-ide-mini-btn"
                          title="Baixar arquivo"
                          onClick={() => exportSingleFile(file)}
                        >
                          <i className="fa fa-download" />
                        </button>
                        <button
                          type="button"
                          className="sx-ide-mini-btn"
                          title="Renomear"
                          onClick={() => {
                            setRenamingPath(file.path);
                            setRenameValue(file.path);
                          }}
                        >
                          <i className="fa fa-pen" />
                        </button>
                        <button
                          type="button"
                          className="sx-ide-mini-btn text-danger"
                          title="Excluir"
                          onClick={() => handleDeleteFile(file.path)}
                        >
                          <i className="fa fa-trash" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (activityPanel === 'runtimes') {
      const rq = runtimeQuery.trim().toLowerCase();
      const filteredPacks = RUNTIME_PACKS.filter(
        (p) =>
          !rq ||
          p.name.toLowerCase().includes(rq) ||
          p.description.toLowerCase().includes(rq) ||
          p.extensions.some((ext) => ext.includes(rq))
      );
      const installedPacks = filteredPacks.filter((p) => installedRuntimes.has(p.id));
      const availablePacks = filteredPacks.filter((p) => !installedRuntimes.has(p.id));

      const renderPackCard = (pack: (typeof RUNTIME_PACKS)[number]) => {
        const isInstalled = installedRuntimes.has(pack.id);
        const isInstalling = installingId === pack.id;

        return (
          <div key={pack.id} className="sx-ide-ext-card">
            <div className="d-flex align-items-start gap-2">
              <div className="sx-ide-ext-icon" style={{ color: pack.accentColor }}>
                <i className={pack.iconClass} />
              </div>
              <div className="min-w-0 flex-grow-1">
                <div className="d-flex align-items-center justify-content-between gap-1">
                  <strong className="small text-light text-truncate">{pack.name}</strong>
                </div>
                <div className="sx-meta-line" style={{ fontSize: 11.5 }}>
                  <span>{pack.version}</span>
                  <span aria-hidden="true">·</span>
                  <span>{pack.sizeLabel}</span>
                  {pack.supportsLivePreview && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-info">Preview</span>
                    </>
                  )}
                </div>
                <p className="small text-secondary mb-2 mt-1" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
                  {pack.description}
                </p>

                {isInstalling && (
                  <div className="small text-warning mb-2">
                    <i className="fa fa-spinner fa-spin me-1" />
                    {installStatus || 'Baixando pacote...'}
                  </div>
                )}

                <div className="d-flex flex-wrap gap-1">
                  {isInstalled ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm py-1 px-2"
                        style={{ fontSize: 11.5, minHeight: 32 }}
                        onClick={() => handleCreateSampleFromRuntime(pack.id)}
                      >
                        <i className="fa fa-plus me-1" />
                        Testar ({pack.sampleFilename})
                      </button>
                      {!pack.defaultInstalled && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm py-1 px-2"
                          style={{ fontSize: 11.5, minHeight: 32 }}
                          onClick={() => handleUninstallRuntime(pack.id)}
                        >
                          Remover
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm py-1 px-2 w-100"
                      style={{ fontSize: 12, minHeight: 34 }}
                      disabled={Boolean(installingId)}
                      onClick={() => handleInstallRuntime(pack.id)}
                    >
                      <i className="fa fa-download me-1" />
                      {isInstalling ? 'Instalando...' : `Baixar & Instalar (${pack.sizeLabel})`}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      };

      return (
        <div className="sx-ide-panel-body">
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span className="sx-ide-panel-title">Linguagens e Runtimes</span>
            <span className="small text-secondary tabular-nums">
              {RUNTIME_PACKS.filter((p) => installedRuntimes.has(p.id)).length}/{RUNTIME_PACKS.length}
            </span>
          </div>
          <input
            type="text"
            className="form-control form-control-sm mb-3"
            placeholder="Filtrar linguagem (Python, C++, PHP, SQL...)"
            value={runtimeQuery}
            onChange={(e) => setRuntimeQuery(e.target.value)}
          />

          {availablePacks.length > 0 && (
            <div className="mb-3">
              <div className="small fw-semibold text-secondary mb-2" style={{ fontSize: 11.5 }}>
                Disponíveis para Instalar ({availablePacks.length})
              </div>
              <div className="d-flex flex-column gap-2">
                {availablePacks.map(renderPackCard)}
              </div>
            </div>
          )}

          {installedPacks.length > 0 && (
            <div>
              <div className="small fw-semibold text-secondary mb-2" style={{ fontSize: 11.5 }}>
                Instaladas ({installedPacks.length})
              </div>
              <div className="d-flex flex-column gap-2">
                {installedPacks.map(renderPackCard)}
              </div>
            </div>
          )}

          {filteredPacks.length === 0 && (
            <p className="small text-secondary">Nenhuma linguagem encontrada para "{runtimeQuery}".</p>
          )}
        </div>
      );
    }

    if (activityPanel === 'templates') {
      return (
        <div className="sx-ide-panel-body">
          <div className="sx-ide-panel-title mb-2">Modelos Prontos</div>
          <p className="small text-secondary mb-3" style={{ fontSize: 12 }}>
            Abra projetos completos em qualquer linguagem com 1 clique.
          </p>
          <div className="d-flex flex-column gap-2">
            {IDE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="sx-ide-tpl-btn"
                onClick={() => handleLoadTemplate(tpl)}
              >
                <i className={tpl.iconClass} style={{ color: tpl.accentColor, fontSize: 18 }} />
                <div className="min-w-0 text-start">
                  <div className="small fw-semibold text-light text-truncate">{tpl.title}</div>
                  <div className="small text-secondary text-truncate" style={{ fontSize: 11.5 }}>
                    {tpl.subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (activityPanel === 'community') {
      return (
        <div className="sx-ide-panel-body">
          <div className="d-flex align-items-center justify-content-between mb-2">
            <div className="sx-ide-panel-title mb-0">Projetos Públicos</div>
            <button
              type="button"
              className="sx-ide-mini-btn"
              title="Atualizar lista"
              onClick={() => void loadCommunityProjects()}
              disabled={communityLoading}
            >
              <i className={`fa fa-rotate-right ${communityLoading ? 'fa-spin' : ''}`} />
            </button>
          </div>
          <p className="small text-secondary mb-3" style={{ fontSize: 12 }}>
            Abra códigos da comunidade para estudar, criar sua cópia ou editar em conjunto.
          </p>

          {!communitySupported ? (
            <div className="p-2 rounded-2 small text-warning border border-warning border-opacity-25 bg-warning bg-opacity-10">
              <div className="mb-2">
                Faltam as colunas de colaboração no Supabase. Copie o patch rápido, rode no SQL
                Editor e clique em <strong>Verificar novamente</strong>.
              </div>
              <div className="d-flex flex-column gap-2">
                <button
                  type="button"
                  className="btn btn-warning btn-sm fw-semibold text-dark w-100"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(IDE_COLLAB_MIGRATION_SQL)
                      .then(() => {
                        setCopiedPatchSql(true);
                        window.setTimeout(() => setCopiedPatchSql(false), 2600);
                      })
                      .catch(() => undefined);
                  }}
                >
                  <i className={`fa ${copiedPatchSql ? 'fa-check' : 'fa-copy'} me-1`} />
                  {copiedPatchSql ? 'SQL copiado!' : 'Copiar SQL'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm w-100"
                  disabled={communityLoading}
                  onClick={() => void loadCommunityProjects()}
                >
                  {communityLoading ? 'Verificando...' : 'Verificar novamente'}
                </button>
              </div>
            </div>
          ) : communityLoading ? (
            <div className="p-3 text-center small text-secondary">Carregando projetos...</div>
          ) : communityProjects.length === 0 ? (
            <div className="p-3 text-center small text-secondary">
              Nenhum projeto público publicado ainda. Clique em <strong>Publicar</strong> para
              compartilhar o primeiro!
            </div>
          ) : (
            <div className="d-flex flex-column gap-2">
              {communityProjects.map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  className="sx-ide-community-item"
                  onClick={() => {
                    setProjects((prev) =>
                      prev.some((p) => p.id === proj.id)
                        ? prev.map((p) => (p.id === proj.id ? proj : p))
                        : [proj, ...prev]
                    );
                    setActiveProjectId(proj.id);
                    setHasUnsavedCollabEdits(false);
                    setRemoteUpdateNotice(null);
                    setSearchParams({ project: proj.id }, { replace: true });
                    if (window.innerWidth < 992) setMobileTab('code');
                  }}
                >
                  <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                    <span className="small fw-semibold text-light text-truncate">{proj.name}</span>
                    <i
                      className={`fa ${
                        proj.allowCollabEdit ? 'fa-users-gear text-success' : 'fa-eye text-secondary'
                      }`}
                      style={{ fontSize: 12 }}
                      title={proj.allowCollabEdit ? 'Edição colaborativa' : 'Somente leitura'}
                    />
                  </div>
                  {proj.description && (
                    <div
                      className="text-secondary mb-1"
                      style={{ fontSize: 11.5, lineHeight: 1.35 }}
                    >
                      {proj.description}
                    </div>
                  )}
                  <div className="text-secondary" style={{ fontSize: 11 }}>
                    {proj.ownerUsername ? `@${proj.ownerUsername}` : 'Membro'} ·{' '}
                    {proj.allowCollabEdit ? 'Colaborativo' : 'Leitura / Cópia'} ·{' '}
                    {proj.files.length} {proj.files.length === 1 ? 'arq.' : 'arqs.'}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    // Search panel
    return (
      <div className="sx-ide-panel-body">
        <div className="sx-ide-panel-title mb-2">Buscar no Projeto</div>
        <input
          type="text"
          className="form-control form-control-sm mb-3"
          placeholder="Buscar função, tag ou variável..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery.trim() && (
          <div className="d-flex flex-column gap-1">
            {searchMatches.length === 0 ? (
              <p className="small text-secondary">Nenhum resultado encontrado.</p>
            ) : (
              searchMatches.map((m, idx) => (
                <button
                  key={`${m.path}-${m.line}-${idx}`}
                  type="button"
                  className="sx-ide-search-hit"
                  onClick={() => handleSelectFile(m.path, m.line)}
                >
                  <div className="small fw-semibold text-light text-truncate">
                    {m.path} <span className="text-danger tabular-nums">:{m.line}</span>
                  </div>
                  <div className="small text-secondary text-truncate sx-mono" style={{ fontSize: 11 }}>
                    {m.text}
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  const renderPreviewFrame = (tall = false) => {
    const canPreview =
      Boolean(previewDoc) ||
      activeMeta?.runtimeId === 'web' ||
      activeMeta?.runtimeId === 'markdown' ||
      activeMeta?.runtimeId === 'json' ||
      activeMeta?.runtimeId === 'php' ||
      activeMeta?.runtimeId === 'sql';

    return (
      <div className="d-flex flex-column h-100 min-h-0">
        <div className="sx-ide-pane-header">
          <div className="d-flex align-items-center gap-2 min-w-0">
            <i className="fa fa-globe text-danger" />
            <span className="small fw-semibold text-light text-truncate">
              Preview em Tempo Real
            </span>
          </div>
          <div className="d-flex align-items-center gap-1">
            <button
              type="button"
              className={`btn btn-sm py-0 px-2 d-sm-none ${
                liveAutoPreview ? 'btn-primary' : 'btn-secondary'
              }`}
              style={{ fontSize: 11, minHeight: 28 }}
              onClick={() => setLiveAutoPreview((v) => !v)}
            >
              <i className="fa fa-bolt me-1" />
              {liveAutoPreview ? 'Auto ON' : 'Auto OFF'}
            </button>
            <button
              type="button"
              className="sx-ide-mini-btn"
              title="Atualizar Preview"
              onClick={() => handleRun()}
            >
              <i className="fa fa-rotate-right" />
            </button>
            <button
              type="button"
              className="sx-ide-mini-btn"
              title="Tela Cheia"
              onClick={() => setFullscreenPreview(true)}
            >
              <i className="fa fa-expand" />
            </button>
          </div>
        </div>

        <div className="flex-grow-1 min-h-0 position-relative bg-dark">
          {canPreview && previewDoc ? (
            <iframe
              key={`preview-${previewNonce}`}
              title="Pré-visualização ao vivo do código"
              srcDoc={previewDoc}
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-100 h-100 border-0 d-block"
              style={{ minHeight: tall ? 380 : 200, backgroundColor: '#0a0d12' }}
            />
          ) : (
            <div className="h-100 d-flex flex-column align-items-center justify-content-center p-4 text-center text-secondary">
              <i className="fa fa-play-circle mb-2" style={{ fontSize: 28 }} />
              <p className="small mb-2">
                Clique em <strong>Run</strong> para executar <strong>{activeFileObj?.path}</strong> e visualizar a saída.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => handleRun()}
              >
                <i className="fa fa-play me-1" />
                Executar Agora
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const visibleLogs =
    consoleFilter === 'error' ? logs.filter((entry) => entry.level === 'error') : logs;

  const renderConsolePane = () => (
    <div className="d-flex flex-column h-100 min-h-0">
      <div className="sx-ide-pane-header">
        <div className="d-flex align-items-center gap-2">
          <i className="fa fa-terminal text-success" />
          <span className="small fw-semibold text-light">Terminal & Console</span>
          {lastDurationMs !== null && (
            <span className="small text-secondary tabular-nums" style={{ fontSize: 11 }}>
              ({lastDurationMs} ms)
            </span>
          )}
        </div>
        <div className="d-flex align-items-center gap-1">
          <button
            type="button"
            className={`btn btn-sm py-0 px-2 ${consoleFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ fontSize: 11, minHeight: 26 }}
            onClick={() => setConsoleFilter('all')}
          >
            Tudo
          </button>
          <button
            type="button"
            className={`btn btn-sm py-0 px-2 ${consoleFilter === 'error' ? 'btn-danger' : 'btn-secondary'}`}
            style={{ fontSize: 11, minHeight: 26 }}
            onClick={() => setConsoleFilter('error')}
          >
            Erros
          </button>
          <button
            type="button"
            className="sx-ide-mini-btn"
            title="Limpar Console"
            onClick={() => setLogs([])}
          >
            <i className="fa fa-eraser" />
          </button>
        </div>
      </div>

      {missingRuntimePrompt && (
        <div className="p-2 border-bottom border-secondary border-opacity-25 bg-danger bg-opacity-10 d-flex flex-wrap align-items-center justify-content-between gap-2">
          <span className="small text-light">
            Runtime <strong>{RUNTIME_PACKS.find((p) => p.id === missingRuntimePrompt)?.name}</strong>{' '}
            não está instalado.
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={Boolean(installingId)}
            onClick={() => handleInstallRuntime(missingRuntimePrompt, true)}
          >
            <i className="fa fa-download me-1" />
            {installingId === missingRuntimePrompt ? installStatus || 'Instalando...' : 'Instalar & Executar'}
          </button>
        </div>
      )}

      {(activeMeta?.runtimeId === 'python' || activeMeta?.runtimeId === 'cpp') && (
        <div className="px-2 py-1 border-bottom border-secondary border-opacity-25 d-flex align-items-center gap-2">
          <span className="small text-secondary text-nowrap" style={{ fontSize: 11.5 }}>
            stdin ({activeMeta.runtimeId === 'cpp' ? 'cin/scanf' : 'input'}):
          </span>
          <input
            type="text"
            className="form-control form-control-sm py-1"
            style={{ fontSize: 12, minHeight: 30 }}
            placeholder={
              activeMeta.runtimeId === 'cpp'
                ? 'Valores separados por espaço ou linha...'
                : 'Valores separados para input()...'
            }
            value={stdinText}
            onChange={(e) => setStdinText(e.target.value)}
          />
        </div>
      )}

      <div className="sx-ide-console-scroll flex-grow-1 min-h-0">
        {visibleLogs.length === 0 ? (
          <div className="small text-secondary p-3">
            {consoleFilter === 'error'
              ? 'Nenhum erro registrado no console.'
              : 'Nenhuma saída registrada ainda.'}
          </div>
        ) : (
          visibleLogs.map((entry) => (
            <div key={entry.id} className={`sx-ide-log-line sx-ide-log-${entry.level}`}>
              <span className="sx-ide-log-time tabular-nums">{entry.timestamp}</span>
              <span className="sx-ide-log-msg">{entry.text}</span>
            </div>
          ))
        )}
      </div>

      {sandboxDoc && (
        <iframe
          key={sandboxNonce}
          title="Sandbox JS/TS"
          srcDoc={sandboxDoc}
          sandbox="allow-scripts"
          className="d-none"
        />
      )}
    </div>
  );

  return (
    <div className="sx-ide-root">
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        className="d-none"
        onChange={handleImportFiles}
      />

      {/* Top IDE Command Bar — Clean 3-zone layout */}
      <div className="sx-ide-toolbar">
        {/* Left: Sidebar toggle + Project selector + New project */}
        <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1 flex-lg-grow-0">
          <button
            type="button"
            className="sx-ide-mini-btn d-none d-lg-inline-flex"
            title="Mostrar/ocultar barra lateral"
            aria-label="Mostrar ou ocultar barra lateral"
            onClick={() => setSidebarVisible((v) => !v)}
          >
            <i className="fa fa-table-columns" aria-hidden="true" />
          </button>

          <select
            aria-label="Selecionar projeto"
            className="form-select form-select-sm sx-ide-project-select"
            value={activeProject.id}
            onChange={(e) => {
              setActiveProjectId(e.target.value);
              setConfirmDeleteProject(false);
              setRenamingProject(false);
            }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="sx-ide-mini-btn flex-shrink-0"
            title="Novo projeto"
            aria-label="Criar novo projeto"
            onClick={() => {
              setCreatingProject((v) => !v);
              setRenamingProject(false);
              setConfirmDeleteProject(false);
            }}
          >
            <i className="fa fa-plus" aria-hidden="true" />
          </button>
        </div>

        {/* Center (Desktop): Simple View Mode Switcher */}
        <div
          className="sx-ide-view-switch d-none d-lg-inline-flex"
          role="group"
          aria-label="Layout do editor"
        >
          <button
            type="button"
            className={`sx-ide-view-btn ${desktopView === 'code' ? 'active' : ''}`}
            onClick={() => setDesktopView('code')}
          >
            Código
          </button>
          <button
            type="button"
            className={`sx-ide-view-btn ${desktopView === 'split' ? 'active' : ''}`}
            onClick={() => setDesktopView('split')}
          >
            Dividido
          </button>
          <button
            type="button"
            className={`sx-ide-view-btn ${desktopView === 'output' ? 'active' : ''}`}
            onClick={() => setDesktopView('output')}
          >
            Preview
          </button>
        </div>

        {/* Right: Max 3 clear actions (Publicar, Run, Mais) */}
        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          {isProjectOwner && (
            <button
              type="button"
              className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-1 whitespace-nowrap sx-ide-action-btn"
              title="Publicar projeto no Feed e configurar privacidade ou colaboração"
              onClick={() => setPublishModalOpen(true)}
            >
              <i
                className={`fa ${
                  activeShareMode === 'public-collab'
                    ? 'fa-users-gear text-success'
                    : activeShareMode === 'public-read'
                    ? 'fa-globe text-info'
                    : 'fa-share-nodes text-danger'
                }`}
                aria-hidden="true"
              />
              <span className="d-none d-sm-inline">Publicar</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-primary btn-sm px-3 fw-semibold d-inline-flex align-items-center gap-1 whitespace-nowrap sx-ide-action-btn"
            disabled={running || Boolean(installingId)}
            onClick={() => handleRun()}
          >
            <i className={`fa ${running ? 'fa-spinner fa-spin' : 'fa-play'}`} aria-hidden="true" />
            <span>{running ? 'Rodando...' : 'Run'}</span>
          </button>

          <div className="position-relative" ref={exportMenuRef}>
            <button
              type="button"
              className="btn btn-secondary btn-sm d-inline-flex align-items-center justify-content-center gap-1 whitespace-nowrap sx-ide-action-btn"
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              aria-label="Mais ações e exportação"
              title="Mais ações e exportação"
              onClick={() => setExportMenuOpen((v) => !v)}
            >
              <i className="fa fa-ellipsis-vertical" aria-hidden="true" />
              <span className="d-none d-md-inline">Mais</span>
            </button>
            {exportMenuOpen && (
              <div className="sx-ide-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="sx-ide-menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void handleManualCloudSave();
                  }}
                >
                  <i
                    className={`fa ${
                      cloudSyncStatus === 'saving'
                        ? 'fa-spinner fa-spin text-warning'
                        : cloudSupported
                        ? 'fa-cloud text-success'
                        : 'fa-floppy-disk text-secondary'
                    }`}
                  />
                  <span>
                    {cloudSyncStatus === 'saving'
                      ? 'Salvando na nuvem...'
                      : cloudSupported
                      ? 'Salvar na Nuvem'
                      : 'Salvar Localmente'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sx-ide-menu-item"
                  onClick={() => {
                    setLiveAutoPreview((v) => !v);
                    setExportMenuOpen(false);
                  }}
                >
                  <i className="fa fa-bolt text-warning" />
                  <span>Preview em Tempo Real: {liveAutoPreview ? 'ON' : 'OFF'}</span>
                </button>
                <div className="sx-ide-menu-divider" />
                {activeFileObj && (
                  <button
                    type="button"
                    role="menuitem"
                    className="sx-ide-menu-item"
                    onClick={() => {
                      exportSingleFile(activeFileObj);
                      setExportMenuOpen(false);
                      flashNotice('success', `Arquivo "${activeFileObj.path}" baixado.`);
                    }}
                  >
                    <i className="fa fa-file-code text-secondary" />
                    <span className="text-truncate">Baixar {activeFileObj.path}</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="sx-ide-menu-item"
                  onClick={() => {
                    exportStandaloneHtml(
                      activeProject.files,
                      activeFileObj?.path || '',
                      activeProject.name
                    );
                    setExportMenuOpen(false);
                    flashNotice('success', 'HTML único exportado.');
                  }}
                >
                  <i className="fa-brands fa-html5 text-warning" />
                  <span>Exportar HTML Único (.html)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sx-ide-menu-item"
                  onClick={async () => {
                    setExportMenuOpen(false);
                    await exportWorkspaceZip(activeProject.files, activeProject.name);
                    flashNotice('success', 'Projeto completo exportado (.zip).');
                  }}
                >
                  <i className="fa fa-file-zipper text-info" />
                  <span>Exportar Projeto (.zip)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sx-ide-menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    uploadInputRef.current?.click();
                  }}
                >
                  <i className="fa fa-upload text-success" />
                  <span>Importar Arquivo...</span>
                </button>
                {isProjectOwner && (
                  <>
                    <div className="sx-ide-menu-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="sx-ide-menu-item"
                      onClick={() => {
                        setExportMenuOpen(false);
                        setRenamingProject(true);
                        setRenameProjectValue(activeProject.name);
                        setCreatingProject(false);
                        setConfirmDeleteProject(false);
                      }}
                    >
                      <i className="fa fa-pen text-secondary" />
                      <span>Renomear Projeto</span>
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        role="menuitem"
                        className="sx-ide-menu-item text-danger"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setConfirmDeleteProject(true);
                          setCreatingProject(false);
                          setRenamingProject(false);
                        }}
                      >
                        <i className="fa fa-trash text-danger" />
                        <span>Excluir Projeto</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {creatingProject && (
        <form
          onSubmit={handleCreateBlankProject}
          className="px-3 py-2 border-bottom border-secondary border-opacity-25 d-flex flex-wrap align-items-center gap-2"
          style={{ backgroundColor: '#111620' }}
        >
          <input
            type="text"
            className="form-control form-control-sm"
            style={{ maxWidth: 260 }}
            placeholder="Nome do novo projeto..."
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Criar Projeto
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setCreatingProject(false)}
          >
            Cancelar
          </button>
        </form>
      )}

      {renamingProject && (
        <form
          onSubmit={handleRenameProjectSubmit}
          className="px-3 py-2 border-bottom border-secondary border-opacity-25 d-flex flex-wrap align-items-center gap-2"
          style={{ backgroundColor: '#111620' }}
        >
          <input
            type="text"
            className="form-control form-control-sm"
            style={{ maxWidth: 260 }}
            placeholder="Novo nome do projeto..."
            value={renameProjectValue}
            onChange={(e) => setRenameProjectValue(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Salvar Nome
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setRenamingProject(false)}
          >
            Cancelar
          </button>
        </form>
      )}

      {confirmDeleteProject && (
        <div
          className="px-3 py-2 border-bottom border-danger border-opacity-25 d-flex flex-wrap align-items-center justify-content-between gap-2"
          style={{ backgroundColor: 'rgba(220, 38, 38, 0.1)' }}
        >
          <span className="small text-light">
            Excluir o projeto <strong>{activeProject.name}</strong>?
          </span>
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={handleDeleteCurrentProject}
            >
              Confirmar Exclusão
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setConfirmDeleteProject(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {uiNotice && (
        <div
          className={`px-3 py-2 small fw-semibold border-bottom ${
            uiNotice.type === 'success'
              ? 'bg-success bg-opacity-10 text-success border-success border-opacity-25'
              : 'bg-danger bg-opacity-10 text-danger border-danger border-opacity-25'
          }`}
        >
          {uiNotice.text}
        </div>
      )}

      {loadingSharedId && (
        <div className="sx-ide-collab-banner">
          <span>
            <i className="fa fa-spinner fa-spin me-2" aria-hidden="true" />
            Carregando projeto compartilhado...
          </span>
        </div>
      )}

      {!isProjectOwner && activeProject && (
        <div className={`sx-ide-collab-banner ${canEditDirectly ? 'collab-on' : ''}`}>
          <div className="d-flex flex-wrap align-items-center gap-2 min-w-0">
            <i
              className={`fa ${canEditDirectly ? 'fa-users-gear text-success' : 'fa-eye text-info'}`}
              aria-hidden="true"
            />
            <span>
              {canEditDirectly ? (
                <>
                  Projeto colaborativo de{' '}
                  <strong>@{activeProject.ownerUsername || 'membro'}</strong> · Você pode editar e
                  salvar diretamente
                </>
              ) : (
                <>
                  Projeto público de <strong>@{activeProject.ownerUsername || 'membro'}</strong> ·
                  Somente leitura
                </>
              )}
              {activeProject.lastEditedByName && (
                <span className="text-secondary">
                  {' '}
                  · Última edição: {activeProject.lastEditedByName}
                </span>
              )}
            </span>
          </div>
          <div className="d-flex flex-wrap align-items-center gap-2">
            {canEditDirectly && (
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={handleManualCloudSave}
                disabled={cloudSyncStatus === 'saving'}
              >
                <i className="fa fa-cloud-arrow-up me-1" aria-hidden="true" />
                {cloudSyncStatus === 'saving'
                  ? 'Salvando...'
                  : hasUnsavedCollabEdits
                  ? 'Salvar Colaboração*'
                  : 'Salvar Colaboração'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleRefreshSharedProject()}
            >
              <i className="fa fa-rotate-right me-1" aria-hidden="true" />
              Atualizar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleForkActiveProject}
            >
              <i className="fa fa-code-branch me-1" aria-hidden="true" />
              Criar Minha Cópia
            </button>
          </div>
        </div>
      )}

      {remoteUpdateNotice && (
        <div className="sx-ide-collab-banner">
          <span>
            <i className="fa fa-bell text-warning me-2" aria-hidden="true" />
            <strong>{remoteUpdateNotice.editorName}</strong> salvou uma nova revisão neste
            projeto.
          </span>
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleRefreshSharedProject()}
            >
              Carregar Versão Recente
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setRemoteUpdateNotice(null)}
            >
              Ignorar
            </button>
          </div>
        </div>
      )}

      {/* Mobile Tab Bar (< 992px) */}
      <div className="d-lg-none sx-ide-mobile-tabs" role="tablist" aria-label="Áreas do Editor">
        <button
          type="button"
          className={`sx-ide-mobile-tab ${mobileTab === 'files' ? 'active' : ''}`}
          onClick={() => {
            setActivityPanel('explorer');
            setMobileTab('files');
          }}
        >
          <i className="fa fa-folder" />
          <span>Arquivos</span>
        </button>
        <button
          type="button"
          className={`sx-ide-mobile-tab ${mobileTab === 'code' ? 'active' : ''}`}
          onClick={() => setMobileTab('code')}
        >
          <i className="fa fa-code" />
          <span>Código</span>
        </button>
        <button
          type="button"
          className={`sx-ide-mobile-tab ${mobileTab === 'preview' ? 'active' : ''}`}
          onClick={() => setMobileTab('preview')}
        >
          <i className="fa fa-eye" />
          <span>Preview</span>
        </button>
        <button
          type="button"
          className={`sx-ide-mobile-tab ${mobileTab === 'console' ? 'active' : ''}`}
          onClick={() => setMobileTab('console')}
        >
          <i className="fa fa-terminal" />
          <span>Console</span>
        </button>
        <button
          type="button"
          className={`sx-ide-mobile-tab ${mobileTab === 'runtimes' ? 'active' : ''}`}
          onClick={() => {
            setActivityPanel('runtimes');
            setMobileTab('runtimes');
          }}
        >
          <i className="fa fa-cubes" />
          <span>Linguagens</span>
        </button>
      </div>

      {/* Main IDE Workbench */}
      <div className="sx-ide-workbench">
        {/* Desktop VS Code Activity Bar */}
        <aside className="sx-ide-activity-bar d-none d-lg-flex" aria-label="Painéis da IDE">
          <button
            type="button"
            className={`sx-ide-activity-btn ${sidebarVisible && activityPanel === 'explorer' ? 'active' : ''}`}
            title="Explorador de Arquivos"
            onClick={() => {
              if (activityPanel === 'explorer' && sidebarVisible) setSidebarVisible(false);
              else {
                setActivityPanel('explorer');
                setSidebarVisible(true);
              }
            }}
          >
            <i className="fa fa-folder-tree" />
          </button>
          <button
            type="button"
            className={`sx-ide-activity-btn ${sidebarVisible && activityPanel === 'runtimes' ? 'active' : ''}`}
            title="Instalar Linguagens & Runtimes"
            onClick={() => {
              if (activityPanel === 'runtimes' && sidebarVisible) setSidebarVisible(false);
              else {
                setActivityPanel('runtimes');
                setSidebarVisible(true);
              }
            }}
          >
            <i className="fa fa-cubes" />
          </button>
          <button
            type="button"
            className={`sx-ide-activity-btn ${sidebarVisible && activityPanel === 'templates' ? 'active' : ''}`}
            title="Modelos de Projetos"
            onClick={() => {
              if (activityPanel === 'templates' && sidebarVisible) setSidebarVisible(false);
              else {
                setActivityPanel('templates');
                setSidebarVisible(true);
              }
            }}
          >
            <i className="fa fa-layer-group" />
          </button>
          <button
            type="button"
            className={`sx-ide-activity-btn ${sidebarVisible && activityPanel === 'community' ? 'active' : ''}`}
            title="Projetos da Comunidade"
            onClick={() => {
              if (activityPanel === 'community' && sidebarVisible) setSidebarVisible(false);
              else {
                setActivityPanel('community');
                setSidebarVisible(true);
              }
            }}
          >
            <i className="fa fa-globe" />
          </button>
          <button
            type="button"
            className={`sx-ide-activity-btn ${sidebarVisible && activityPanel === 'search' ? 'active' : ''}`}
            title="Buscar no Projeto"
            onClick={() => {
              if (activityPanel === 'search' && sidebarVisible) setSidebarVisible(false);
              else {
                setActivityPanel('search');
                setSidebarVisible(true);
              }
            }}
          >
            <i className="fa fa-search" />
          </button>
        </aside>

        {/* Desktop Side Drawer */}
        {sidebarVisible && (
          <aside className="sx-ide-sidebar d-none d-lg-flex flex-column">
            {renderSidebarContent()}
          </aside>
        )}

        {/* Mobile Files / Runtimes Panel View */}
        {(mobileTab === 'files' || mobileTab === 'runtimes') && (
          <div className="d-lg-none flex-grow-1 overflow-auto p-3" style={{ backgroundColor: '#0e131b' }}>
            {mobileTab === 'files' && (
              <div className="sx-ide-subtabs mb-3" role="tablist" aria-label="Painéis de projeto">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityPanel === 'explorer'}
                  className={`sx-ide-subtab ${activityPanel === 'explorer' ? 'active' : ''}`}
                  onClick={() => setActivityPanel('explorer')}
                >
                  Arquivos
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityPanel === 'templates'}
                  className={`sx-ide-subtab ${activityPanel === 'templates' ? 'active' : ''}`}
                  onClick={() => setActivityPanel('templates')}
                >
                  Modelos
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityPanel === 'community'}
                  className={`sx-ide-subtab ${activityPanel === 'community' ? 'active' : ''}`}
                  onClick={() => setActivityPanel('community')}
                >
                  Públicos
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityPanel === 'search'}
                  className={`sx-ide-subtab ${activityPanel === 'search' ? 'active' : ''}`}
                  onClick={() => setActivityPanel('search')}
                >
                  Buscar
                </button>
              </div>
            )}
            {renderSidebarContent()}
          </div>
        )}

        {/* Editor Column */}
        <section
          className={`sx-ide-editor-col ${
            mobileTab === 'code' ? 'd-flex' : 'd-none'
          } ${desktopView !== 'output' ? 'd-lg-flex' : 'd-lg-none'}`}
        >
          {/* Open File Tabs */}
          <div className="sx-ide-tabs">
            {activeProject.openTabs.map((tabPath) => {
              const meta = detectFileMeta(tabPath);
              const active = activeFileObj?.path === tabPath;
              return (
                <div
                  key={tabPath}
                  role="tab"
                  tabIndex={0}
                  aria-selected={active}
                  className={`sx-ide-tab ${active ? 'active' : ''}`}
                  onClick={() => handleSelectFile(tabPath)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSelectFile(tabPath);
                  }}
                >
                  <i className={meta.iconClass} style={{ color: meta.color, fontSize: 13 }} />
                  <span className="text-truncate">{tabPath}</span>
                  {activeProject.openTabs.length > 1 && (
                    <button
                      type="button"
                      className="sx-ide-tab-close"
                      aria-label={`Fechar ${tabPath}`}
                      onClick={(e) => handleCloseTab(e, tabPath)}
                    >
                      <i className="fa fa-xmark" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              className="sx-ide-mini-btn ms-1 flex-shrink-0"
              title="Novo Arquivo"
              onClick={() => {
                setActivityPanel('explorer');
                setSidebarVisible(true);
                setCreatingFile(true);
                if (window.innerWidth < 992) setMobileTab('files');
              }}
            >
              <i className="fa fa-plus" />
            </button>
          </div>

          {/* Missing Runtime Prompt inside Editor */}
          {activeMeta && !activeRuntimeInstalled && (
            <div className="px-3 py-2 bg-warning bg-opacity-10 border-bottom border-warning border-opacity-25 d-flex flex-wrap align-items-center justify-content-between gap-2">
              <span className="small text-light">
                Para executar <strong>{activeFileObj?.path}</strong> ({activeMeta.label}), instale o runtime correspondente.
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={Boolean(installingId)}
                onClick={() => handleInstallRuntime(activeMeta.runtimeId, true)}
              >
                <i className="fa fa-download me-1" />
                {installingId === activeMeta.runtimeId
                  ? installStatus || 'Baixando...'
                  : 'Instalar & Executar'}
              </button>
            </div>
          )}

          {/* CodeMirror 6 Workspace */}
          <div className="sx-ide-codemirror-wrap">
            {activeFileObj && (
              <CodeMirror
                key={`${activeProject.id}:${activeFileObj.path}`}
                value={activeFileObj.content}
                height="100%"
                theme={oneDark}
                extensions={codeMirrorExtensions}
                onCreateEditor={(view) => {
                  editorViewRef.current = view;
                  if (pendingJumpLineRef.current !== null) {
                    const lineTarget = pendingJumpLineRef.current;
                    pendingJumpLineRef.current = null;
                    window.requestAnimationFrame(() => focusEditorLine(lineTarget));
                  }
                }}
                onChange={(val) => {
                  updateActiveProject((proj) => ({
                    ...proj,
                    files: proj.files.map((f) =>
                      f.path === activeFileObj.path ? { ...f, content: val } : f
                    ),
                  }));
                }}
                onUpdate={(viewUpdate) => {
                  if (viewUpdate.selectionSet) {
                    const pos = viewUpdate.state.selection.main.head;
                    const line = viewUpdate.state.doc.lineAt(pos);
                    setCursorInfo({
                      line: line.number,
                      col: pos - line.from + 1,
                    });
                  }
                }}
                basicSetup={{
                  lineNumbers: true,
                  highlightActiveLineGutter: true,
                  foldGutter: true,
                  autocompletion: true,
                  bracketMatching: true,
                  closeBrackets: true,
                  indentOnInput: true,
                }}
              />
            )}
          </div>

          {/* Clean Editor Footer Bar */}
          <div className="sx-ide-statusbar">
            <div className="d-flex align-items-center gap-3 min-w-0">
              <span className="text-truncate">{activeMeta?.label || 'Texto'}</span>
              <span className="tabular-nums text-nowrap">
                Ln {cursorInfo.line}, Col {cursorInfo.col}
              </span>
              <span className="d-none d-sm-inline text-nowrap">UTF-8</span>
            </div>
            <div className="d-flex align-items-center gap-2 text-nowrap">
              {activeMeta?.runtimeId === 'json' && (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-info text-decoration-none"
                  style={{ fontSize: 11.5 }}
                  onClick={handleFormatJson}
                >
                  Formatar JSON
                </button>
              )}
              <button
                type="button"
                className="btn btn-link btn-sm p-0 text-secondary text-decoration-none"
                style={{ fontSize: 11.5 }}
                onClick={handleCopyActiveFile}
              >
                {copiedCode ? 'Copiado!' : 'Copiar'}
              </button>
              <span className={activeRuntimeInstalled ? 'text-success' : 'text-warning'}>
                {activeRuntimeInstalled ? 'Runtime Pronto' : 'Instalar Runtime'}
              </span>
            </div>
          </div>
        </section>

        {/* Preview & Console Column */}
        <section
          className={`sx-ide-output-col ${
            mobileTab === 'preview' || mobileTab === 'console' ? 'd-flex' : 'd-none'
          } ${desktopView !== 'code' ? 'd-lg-flex' : 'd-lg-none'}`}
        >
          {/* Desktop Output Mode Tabs */}
          <div className="d-none d-lg-flex align-items-center justify-content-between px-2 py-1 border-bottom border-secondary border-opacity-25 bg-dark">
            <div className="d-flex align-items-center gap-1">
              <button
                type="button"
                className={`sx-seg-btn border-0 py-1 px-2 ${rightPaneMode === 'split' ? 'active' : ''}`}
                style={{ fontSize: 12, backgroundColor: rightPaneMode === 'split' ? undefined : 'transparent' }}
                onClick={() => setRightPaneMode('split')}
              >
                Preview + Console
              </button>
              <button
                type="button"
                className={`sx-seg-btn border-0 py-1 px-2 ${rightPaneMode === 'preview' ? 'active' : ''}`}
                style={{ fontSize: 12, backgroundColor: rightPaneMode === 'preview' ? undefined : 'transparent' }}
                onClick={() => setRightPaneMode('preview')}
              >
                Preview
              </button>
              <button
                type="button"
                className={`sx-seg-btn border-0 py-1 px-2 ${rightPaneMode === 'console' ? 'active' : ''}`}
                style={{ fontSize: 12, backgroundColor: rightPaneMode === 'console' ? undefined : 'transparent' }}
                onClick={() => setRightPaneMode('console')}
              >
                Console ({logs.length})
              </button>
            </div>
          </div>

          {/* Mobile Single-View Output */}
          {mobileTab === 'preview' && (
            <div className="d-lg-none flex-grow-1 min-h-0 d-flex flex-column">
              {renderPreviewFrame(true)}
            </div>
          )}
          {mobileTab === 'console' && (
            <div className="d-lg-none flex-grow-1 min-h-0 d-flex flex-column">
              {renderConsolePane()}
            </div>
          )}

          {/* Desktop Split / Single Output */}
          <div className="d-none d-lg-flex flex-column flex-grow-1 min-h-0">
            {(rightPaneMode === 'split' || rightPaneMode === 'preview') && (
              <div
                className="min-h-0 d-flex flex-column"
                style={{
                  flex: rightPaneMode === 'split' ? '1 1 58%' : '1 1 100%',
                  borderBottom: rightPaneMode === 'split' ? '1px solid rgba(226,232,240,0.12)' : undefined,
                }}
              >
                {renderPreviewFrame(false)}
              </div>
            )}
            {(rightPaneMode === 'split' || rightPaneMode === 'console') && (
              <div
                className="min-h-0 d-flex flex-column"
                style={{ flex: rightPaneMode === 'split' ? '1 1 42%' : '1 1 100%' }}
              >
                {renderConsolePane()}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Fullscreen Preview Modal */}
      {fullscreenPreview && (
        <div
          className="sx-lightbox-backdrop"
          style={{ padding: 12, zIndex: 1250 }}
          role="dialog"
          aria-modal="true"
          aria-label="Preview em tela cheia"
        >
          <div className="w-100 h-100 d-flex flex-column rounded-3 overflow-hidden border border-secondary border-opacity-50 bg-dark">
            <div className="d-flex align-items-center justify-content-between px-3 py-2 border-bottom border-secondary border-opacity-25">
              <strong className="small text-light">
                Preview ao Vivo · {activeProject.name}
              </strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFullscreenPreview(false)}
              >
                <i className="fa fa-xmark me-1" />
                Fechar
              </button>
            </div>
            <iframe
              key={`fullscreen-preview-${previewNonce}`}
              title="Preview em tela cheia"
              srcDoc={previewDoc}
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-100 flex-grow-1 border-0"
              style={{ backgroundColor: '#0a0d12' }}
            />
          </div>
        </div>
      )}

      {activeProject && (
        <PublishProjectModal
          open={publishModalOpen}
          project={activeProject}
          activeFilePath={activeFileObj?.path || activeProject.activeFile}
          collabSupported={collabSupported}
          onCollabSchemaDetected={(ready) => setCollabSupported(ready)}
          onClose={() => setPublishModalOpen(false)}
          onPublish={handlePublishProject}
          onSavePermissionsOnly={handleSavePermissionsOnly}
        />
      )}
    </div>
  );
};
