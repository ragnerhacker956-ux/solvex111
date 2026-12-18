import {
  detectFileMeta,
  RUNTIME_PACKS,
  type IdeFile,
  type RuntimeId,
} from './ideTemplates';
import { runCCppCode } from './cInterpreter';

export interface IdeConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error' | 'system';
  text: string;
  timestamp: string;
}

export interface ExecutionResult {
  logs: IdeConsoleEntry[];
  previewHtml: string | null;
  durationMs: number;
  runtimeMissing?: RuntimeId;
  sandboxIframeHtml?: string | null;
}

const INSTALLED_STORAGE_KEY = 'solvex:ide:installed_runtimes_v1';

const DEFAULT_INSTALLED: RuntimeId[] = ['web', 'javascript', 'markdown', 'json', 'plaintext'];

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout: (opts: { batched: (msg: string) => void }) => void;
  setStderr: (opts: { batched: (msg: string) => void }) => void;
  globals: {
    set: (key: string, val: unknown) => void;
  };
}

interface PhpWebInstance {
  binary: Promise<unknown>;
  addEventListener: (event: string, listener: (ev: CustomEvent<string | string[]>) => void) => void;
  removeEventListener: (event: string, listener: (ev: CustomEvent<string | string[]>) => void) => void;
  run: (code: string) => Promise<number>;
}

let pyodidePromise: Promise<PyodideInstance> | null = null;
let phpCtorPromise: Promise<new () => PhpWebInstance> | null = null;
let sqlJsPromise: Promise<import('sql.js').SqlJsStatic> | null = null;
let sucrasePromise: Promise<typeof import('sucrase')> | null = null;
let fengariPromise: Promise<void> | null = null;

function nowTime(): string {
  return new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeLog(level: IdeConsoleEntry['level'], text: string): IdeConsoleEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    level,
    text,
    timestamp: nowTime(),
  };
}

export function getInstalledRuntimes(): Set<RuntimeId> {
  try {
    const raw = localStorage.getItem(INSTALLED_STORAGE_KEY);
    if (!raw) return new Set(DEFAULT_INSTALLED);
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const merged = new Set<RuntimeId>(DEFAULT_INSTALLED);
      for (const item of parsed) {
        if (typeof item === 'string') {
          merged.add(item as RuntimeId);
        }
      }
      return merged;
    }
  } catch {
    // ignore storage errors
  }
  return new Set(DEFAULT_INSTALLED);
}

function saveInstalledRuntimes(set: Set<RuntimeId>): void {
  try {
    localStorage.setItem(INSTALLED_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage quota errors
  }
}

export function uninstallRuntime(id: RuntimeId): Set<RuntimeId> {
  const pack = RUNTIME_PACKS.find((p) => p.id === id);
  const current = getInstalledRuntimes();
  if (!pack || pack.defaultInstalled) return current;
  current.delete(id);
  saveInstalledRuntimes(current);
  return new Set(current);
}

async function loadPyodideEngine(onProgress?: (msg: string) => void): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      onProgress?.('Baixando núcleo CPython 3.12 (Pyodide WASM)...');
      const pyodideUrl = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs';
      const mod = (await import(/* @vite-ignore */ pyodideUrl)) as {
        loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInstance>;
      };
      onProgress?.('Inicializando interpretador Python em WebAssembly...');
      return await mod.loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
      });
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }
  return pyodidePromise;
}

async function loadPhpConstructor(onProgress?: (msg: string) => void): Promise<new () => PhpWebInstance> {
  if (!phpCtorPromise) {
    phpCtorPromise = (async () => {
      onProgress?.('Baixando runtime PHP 8.4 WebAssembly...');
      const phpUrl = 'https://cdn.jsdelivr.net/npm/php-wasm/PhpWeb.mjs';
      const mod = (await import(/* @vite-ignore */ phpUrl)) as {
        PhpWeb: new () => PhpWebInstance;
      };
      onProgress?.('Validando binário PHP 8.4...');
      const warmup = new mod.PhpWeb();
      await warmup.binary;
      return mod.PhpWeb;
    })().catch((err) => {
      phpCtorPromise = null;
      throw err;
    });
  }
  return phpCtorPromise;
}

async function loadSqlJsEngine(onProgress?: (msg: string) => void) {
  if (!sqlJsPromise) {
    sqlJsPromise = (async () => {
      onProgress?.('Carregando motor SQLite 3 WASM...');
      const mod = await import('sql.js');
      const initSqlJs = mod.default;
      return await initSqlJs({
        locateFile: () => '/wasm/sql-wasm.wasm',
      });
    })().catch((err) => {
      sqlJsPromise = null;
      throw err;
    });
  }
  return sqlJsPromise;
}

async function loadSucraseEngine(onProgress?: (msg: string) => void) {
  if (!sucrasePromise) {
    onProgress?.('Carregando compilador TypeScript...');
    sucrasePromise = import('sucrase').catch((err) => {
      sucrasePromise = null;
      throw err;
    });
  }
  return sucrasePromise;
}

async function loadFengariEngine(onProgress?: (msg: string) => void): Promise<void> {
  const win = window as unknown as { fengari?: unknown };
  if (win.fengari) return;
  if (!fengariPromise) {
    fengariPromise = new Promise<void>((resolve, reject) => {
      onProgress?.('Baixando VM Lua 5.3 (Fengari)...');
      const existing = document.querySelector<HTMLScriptElement>('script[data-solvex-fengari]');
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Falha ao baixar Lua VM.')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/fengari-web@0.1.4/dist/fengari-web.js';
      script.async = true;
      script.dataset.solvexFengari = '1';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Não foi possível baixar a VM Lua 5.3. Verifique sua conexão.'));
      document.head.appendChild(script);
    }).catch((err) => {
      fengariPromise = null;
      throw err;
    });
  }
  return fengariPromise;
}

export async function installRuntime(
  id: RuntimeId,
  onProgress?: (msg: string) => void
): Promise<Set<RuntimeId>> {
  if (id === 'python') {
    await loadPyodideEngine(onProgress);
  } else if (id === 'php') {
    await loadPhpConstructor(onProgress);
  } else if (id === 'sql') {
    await loadSqlJsEngine(onProgress);
  } else if (id === 'typescript') {
    await loadSucraseEngine(onProgress);
  } else if (id === 'lua') {
    await loadFengariEngine(onProgress);
  } else if (id === 'bash') {
    onProgress?.('Preparando interpretador POSIX/Bash local...');
  } else if (id === 'cpp') {
    onProgress?.('Preparando sandbox local C / C++...');
  }

  const next = getInstalledRuntimes();
  next.add(id);
  saveInstalledRuntimes(next);
  onProgress?.('Instalação concluída!');
  return new Set(next);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CONSOLE_BRIDGE_SCRIPT = `
<script>
(function() {
  if (window.__solvexConsolePatched) return;
  window.__solvexConsolePatched = true;
  function send(level, args) {
    try {
      var parts = Array.prototype.slice.call(args).map(function(item) {
        if (typeof item === 'string') return item;
        if (item instanceof Error) return item.stack || (item.name + ': ' + item.message);
        try { return JSON.stringify(item, null, 2); } catch (e) { return String(item); }
      });
      window.parent.postMessage({ source: 'solvex-ide', level: level, text: parts.join(' ') }, '*');
    } catch (e) {}
  }
  ['log', 'info', 'warn', 'error'].forEach(function(lvl) {
    var orig = console[lvl];
    console[lvl] = function() {
      send(lvl, arguments);
      if (orig) orig.apply(console, arguments);
    };
  });
  console.table = function(data) {
    try {
      send('info', [typeof data === 'object' ? JSON.stringify(data, null, 2) : String(data)]);
    } catch (e) {}
  };
  window.addEventListener('error', function(ev) {
    send('error', [(ev.message || 'Erro de execução') + (ev.lineno ? ' (linha ' + ev.lineno + ')' : '')]);
  });
  window.addEventListener('unhandledrejection', function(ev) {
    send('error', ['Promise rejeitada: ' + (ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason))]);
  });
})();
</script>
`;

export function buildWebPreviewHtml(files: IdeFile[], activeFilePath: string): string {
  const fileMap = new Map<string, string>();
  for (const f of files) {
    fileMap.set(f.path.replace(/^\.?\//, ''), f.content);
  }

  const activeClean = activeFilePath.replace(/^\.?\//, '');
  const htmlEntry =
    (activeClean.endsWith('.html') || activeClean.endsWith('.htm') ? activeClean : null) ||
    files.find((f) => f.path.toLowerCase() === 'index.html')?.path ||
    files.find((f) => /\.html?$/i.test(f.path))?.path ||
    null;

  if (!htmlEntry) {
    const cssAll = files.filter((f) => f.path.toLowerCase().endsWith('.css')).map((f) => f.content).join('\n');
    const active = fileMap.get(activeClean) || '';
    if (activeClean.endsWith('.svg')) {
      return `<!DOCTYPE html><html><head><meta charset="utf-8">${CONSOLE_BRIDGE_SCRIPT}<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1018;padding:24px;}</style></head><body>${active}</body></html>`;
    }
    return `<!DOCTYPE html><html><head><meta charset="utf-8">${CONSOLE_BRIDGE_SCRIPT}<style>body{background:#0b1018;color:#e2e8f0;font-family:system-ui,sans-serif;padding:24px;}${cssAll}</style></head><body><div class="preview-card"><h3>Pré-visualização CSS</h3><p>Adicione um arquivo <code>index.html</code> para renderizar sua interface completa.</p><button>Botão de Teste</button></div></body></html>`;
  }

  let html = fileMap.get(htmlEntry.replace(/^\.?\//, '')) || '';

  // Inline local CSS <link rel="stylesheet" href="...">
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (match, href: string) => {
      const cleanHref = href.replace(/^(\.\/)+/, '').replace(/^\/+/, '').split('?')[0];
      const css = fileMap.get(cleanHref);
      return css !== undefined ? `<style>\n${css}\n</style>` : match;
    }
  );
  html = html.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
    (match, href: string) => {
      const cleanHref = href.replace(/^(\.\/)+/, '').replace(/^\/+/, '').split('?')[0];
      const css = fileMap.get(cleanHref);
      return css !== undefined ? `<style>\n${css}\n</style>` : match;
    }
  );

  // Inline local JS <script src="...">
  html = html.replace(
    /<script\b([^>]*)src=["']([^"']+)["']([^>]*)><\/script>/gi,
    (match, before: string, src: string, after: string) => {
      const cleanSrc = src.replace(/^(\.\/)+/, '').replace(/^\/+/, '').split('?')[0];
      const js = fileMap.get(cleanSrc);
      if (js === undefined) return match;
      const attrs = `${before} ${after}`.replace(/\s+/g, ' ').trim();
      return `<script${attrs ? ` ${attrs}` : ''}>\n${js.replace(/<\/script>/gi, '<\\/script>')}\n</script>`;
    }
  );

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>${CONSOLE_BRIDGE_SCRIPT}`);
  } else {
    html = `<!DOCTYPE html><html><head><meta charset="utf-8">${CONSOLE_BRIDGE_SCRIPT}</head><body>${html}</body></html>`;
  }

  return html;
}

function buildJsSandboxIframeHtml(jsCode: string, useCommonJsShim = false): string {
  const safeCode = jsCode.replace(/<\/script>/gi, '<\\/script>');
  const cjsPrefix = useCommonJsShim
    ? 'var module = { exports: {} }; var exports = module.exports; function require(name) { throw new Error("Importação externa não disponível no sandbox: " + name); }\n'
    : '';
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  ${CONSOLE_BRIDGE_SCRIPT}
  <style>
    body { margin: 0; padding: 18px; background: #0a0d12; color: #e2e8f0; font-family: system-ui, sans-serif; font-size: 14px; }
    #app { max-width: 100%; }
  </style>
</head>
<body>
  <div id="app"></div>
  <script>
    (async function() {
      try {
        ${cjsPrefix}${safeCode}
        window.parent.postMessage({ source: 'solvex-ide', level: 'system', text: 'Execução finalizada.' }, '*');
      } catch (err) {
        console.error(err && err.stack ? err.stack : String(err));
      }
    })();
  </script>
</body>
</html>`;
}

export function buildMarkdownPreviewHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inCode = false;
  let inList = false;

  const inlineFormat = (text: string): string => {
    let safe = escapeHtml(text);
    safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
    safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    safe = safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return safe;
  };

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith('```')) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      if (!inCode) {
        inCode = true;
        html += '<pre><code>';
      } else {
        inCode = false;
        html += '</code></pre>';
      }
      continue;
    }

    if (inCode) {
      html += `${escapeHtml(rawLine)}\n`;
      continue;
    }

    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      continue;
    }

    if (line.startsWith('### ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3>${inlineFormat(line.slice(4))}</h3>`;
    } else if (line.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h2>${inlineFormat(line.slice(3))}</h2>`;
    } else if (line.startsWith('# ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h1>${inlineFormat(line.slice(2))}</h1>`;
    } else if (line.startsWith('> ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<blockquote>${inlineFormat(line.slice(2))}</blockquote>`;
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) {
        inList = true;
        html += '<ul>';
      }
      html += `<li>${inlineFormat(line.slice(2))}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${inlineFormat(line)}</p>`;
    }
  }

  if (inList) html += '</ul>';
  if (inCode) html += '</code></pre>';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <style>
    body { margin: 0; padding: 24px; background: #0a0d12; color: #e2e8f0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; line-height: 1.65; }
    h1, h2, h3 { color: #ffffff; margin-top: 1.2em; margin-bottom: 0.45em; }
    h1 { font-size: 1.6rem; border-bottom: 1px solid #222a36; padding-bottom: 8px; margin-top: 0; }
    h2 { font-size: 1.25rem; color: #f87171; }
    p, li { color: #cbd5e1; font-size: 14.5px; }
    ul { padding-left: 20px; }
    code { font-family: 'JetBrains Mono', monospace; background: #141a24; padding: 2px 6px; border-radius: 5px; font-size: 12.5px; color: #fca5a5; }
    pre { background: #06080c; border: 1px solid #222a36; border-radius: 10px; padding: 14px; overflow-x: auto; }
    pre code { background: transparent; padding: 0; color: #e2e8f0; }
    blockquote { border-left: 3px solid #dc2626; margin: 12px 0; padding: 6px 14px; background: rgba(220,38,38,0.08); color: #e2e8f0; border-radius: 0 8px 8px 0; }
    a { color: #f87171; }
  </style>
</head>
<body>${html}</body>
</html>`;
}

export function buildJsonPreviewHtml(raw: string): { html: string; valid: boolean; error?: string } {
  try {
    const parsed = JSON.parse(raw);
    const formatted = JSON.stringify(parsed, null, 2);
    return {
      valid: true,
      html: `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><style>
        body { margin: 0; padding: 20px; background: #0a0d12; color: #e2e8f0; font-family: 'JetBrains Mono', monospace; font-size: 13px; }
        .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; background: rgba(34,197,94,0.16); color: #4ade80; font-family: system-ui, sans-serif; font-weight: 600; font-size: 12px; margin-bottom: 12px; }
        pre { margin: 0; background: #11151d; border: 1px solid #242d3c; border-radius: 10px; padding: 16px; overflow-x: auto; line-height: 1.55; }
      </style></head><body><div class="badge">JSON válido</div><pre>${escapeHtml(formatted)}</pre></body></html>`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'JSON inválido';
    return {
      valid: false,
      error: msg,
      html: `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><style>
        body { margin: 0; padding: 20px; background: #0a0d12; color: #fca5a5; font-family: system-ui, sans-serif; }
        .err { background: rgba(220,38,38,0.14); border: 1px solid rgba(220,38,38,0.4); border-radius: 10px; padding: 14px; font-size: 13.5px; }
      </style></head><body><div class="err"><strong>Erro de sintaxe JSON:</strong><br/>${escapeHtml(msg)}</div></body></html>`,
    };
  }
}

function runVirtualBash(script: string, files: IdeFile[]): IdeConsoleEntry[] {
  const logs: IdeConsoleEntry[] = [];
  const vars: Record<string, string> = {
    USER: 'operador',
    HOME: '/workspace',
    PWD: '/workspace',
    SHELL: '/bin/bash',
  };
  const lines = script.replace(/\r\n/g, '\n').split('\n');

  const expandVars = (text: string) =>
    text.replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g, (_, name: string) => vars[name] ?? '');

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const assignMatch = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (assignMatch) {
      const val = assignMatch[2].trim().replace(/^["']|["']$/g, '');
      vars[assignMatch[1]] = expandVars(val);
      continue;
    }

    const expanded = expandVars(trimmed);
    const [cmd, ...rest] = expanded.split(/\s+/);
    const argStr = expanded.slice(cmd.length).trim().replace(/^["']|["']$/g, '');

    if (cmd === 'echo' || cmd === 'printf') {
      logs.push(makeLog('log', argStr.replace(/\\n/g, '\n')));
    } else if (cmd === 'ls') {
      logs.push(makeLog('log', files.map((f) => f.path).join('   ')));
    } else if (cmd === 'pwd') {
      logs.push(makeLog('log', vars.PWD));
    } else if (cmd === 'whoami') {
      logs.push(makeLog('log', vars.USER));
    } else if (cmd === 'date') {
      logs.push(makeLog('log', new Date().toString()));
    } else if (cmd === 'uname') {
      logs.push(makeLog('log', 'Linux solvex-ide 6.8.0-wasm x86_64 GNU/Linux'));
    } else if (cmd === 'cat') {
      const target = rest[0]?.replace(/^\.?\//, '');
      const found = files.find((f) => f.path === target);
      if (found) {
        logs.push(makeLog('log', found.content));
      } else {
        logs.push(makeLog('error', `cat: ${target || ''}: Arquivo não encontrado no projeto`));
      }
    } else if (cmd === 'wc') {
      const target = rest[rest.length - 1]?.replace(/^\.?\//, '');
      const found = files.find((f) => f.path === target);
      if (found) {
        const lineCount = found.content.split('\n').length;
        const wordCount = found.content.trim().split(/\s+/).filter(Boolean).length;
        logs.push(makeLog('log', `${lineCount} linhas · ${wordCount} palavras · ${found.content.length} bytes (${found.path})`));
      } else {
        logs.push(makeLog('error', `wc: informe um arquivo válido do projeto`));
      }
    } else if (cmd === 'grep') {
      const pattern = (rest[0] || '').replace(/^["']|["']$/g, '');
      const target = rest[1]?.replace(/^\.?\//, '');
      const pool = target ? files.filter((f) => f.path === target) : files;
      const matches: string[] = [];
      for (const f of pool) {
        f.content.split('\n').forEach((lineText, idx) => {
          if (pattern && lineText.includes(pattern)) {
            matches.push(`${f.path}:${idx + 1}: ${lineText.trim()}`);
          }
        });
      }
      logs.push(makeLog('log', matches.length ? matches.join('\n') : '(sem ocorrências)'));
    } else {
      logs.push(makeLog('warn', `Comando '${cmd}' não suportado no shell local. Disponíveis: echo, ls, cat, grep, wc, pwd, date, uname, whoami.`));
    }
  }

  return logs;
}

export async function runFileExecution(params: {
  files: IdeFile[];
  activeFile: IdeFile;
  stdinText: string;
}): Promise<ExecutionResult> {
  const { files, activeFile, stdinText } = params;
  const start = performance.now();
  const meta = detectFileMeta(activeFile.path);
  const installed = getInstalledRuntimes();

  if (!installed.has(meta.runtimeId)) {
    return {
      logs: [
        makeLog(
          'warn',
          `O runtime '${meta.label}' ainda não foi baixado/instalado. Clique em "Baixar & Instalar" para executar.`
        ),
      ],
      previewHtml: null,
      durationMs: 0,
      runtimeMissing: meta.runtimeId,
    };
  }

  try {
    if (meta.runtimeId === 'web') {
      const html = buildWebPreviewHtml(files, activeFile.path);
      return {
        logs: [makeLog('system', `Preview Web atualizado (${activeFile.path}).`)],
        previewHtml: html,
        durationMs: Math.round(performance.now() - start),
      };
    }

    if (meta.runtimeId === 'markdown') {
      return {
        logs: [makeLog('system', `Documento Markdown renderizado (${activeFile.path}).`)],
        previewHtml: buildMarkdownPreviewHtml(activeFile.content),
        durationMs: Math.round(performance.now() - start),
      };
    }

    if (meta.runtimeId === 'json') {
      const res = buildJsonPreviewHtml(activeFile.content);
      return {
        logs: [
          res.valid
            ? makeLog('info', `JSON válido (${activeFile.path}).`)
            : makeLog('error', `JSON inválido: ${res.error || 'Erro de sintaxe'}`),
        ],
        previewHtml: res.html,
        durationMs: Math.round(performance.now() - start),
      };
    }

    if (meta.runtimeId === 'javascript') {
      const htmlHost = files.find((f) => /\.html?$/i.test(f.path));
      if (htmlHost) {
        const html = buildWebPreviewHtml(files, htmlHost.path);
        return {
          logs: [
            makeLog(
              'system',
              `Executando ${activeFile.path} conectado ao documento ${htmlHost.path}...`
            ),
          ],
          previewHtml: html,
          durationMs: Math.round(performance.now() - start),
        };
      }
      return {
        logs: [makeLog('system', `Executando ${activeFile.path} no sandbox JavaScript...`)],
        previewHtml: null,
        sandboxIframeHtml: buildJsSandboxIframeHtml(activeFile.content, false),
        durationMs: Math.round(performance.now() - start),
      };
    }

    if (meta.runtimeId === 'typescript') {
      const sucrase = await loadSucraseEngine();
      const transformed = sucrase.transform(activeFile.content, {
        transforms: ['typescript', 'jsx', 'imports'],
      });
      return {
        logs: [makeLog('system', `TypeScript compilado (${activeFile.path}) · Executando...`)],
        previewHtml: null,
        sandboxIframeHtml: buildJsSandboxIframeHtml(transformed.code, true),
        durationMs: Math.round(performance.now() - start),
      };
    }

    if (meta.runtimeId === 'python') {
      const py = await loadPyodideEngine();
      const logs: IdeConsoleEntry[] = [];
      py.setStdout({
        batched: (msg) => logs.push(makeLog('log', msg)),
      });
      py.setStderr({
        batched: (msg) => logs.push(makeLog('error', msg)),
      });

      const stdinQueue = stdinText.split('\n');
      py.globals.set('__solvex_stdin_queue__', stdinQueue);

      const bootstrap = `
import builtins, sys
_q = list(__solvex_stdin_queue__) if '__solvex_stdin_queue__' in globals() else []
def _solvex_input(prompt=''):
    if prompt:
        print(prompt, end='')
    if len(_q) > 0:
        val = str(_q.pop(0))
        print(val)
        return val
    return ''
builtins.input = _solvex_input
`;
      await py.runPythonAsync(bootstrap);
      const returnVal = await py.runPythonAsync(activeFile.content);
      await py.runPythonAsync('import sys; sys.stdout.flush(); sys.stderr.flush()');
      if (returnVal !== undefined && returnVal !== null && String(returnVal) !== 'None') {
        logs.push(makeLog('info', `Retorno: ${String(returnVal)}`));
      }
      const durationMs = Math.round(performance.now() - start);
      logs.push(makeLog('system', `Python concluído em ${durationMs} ms.`));
      return { logs, previewHtml: null, durationMs };
    }

    if (meta.runtimeId === 'php') {
      const PhpWeb = await loadPhpConstructor();
      const php = new PhpWeb();
      const outChunks: string[] = [];
      const errChunks: string[] = [];

      const onOut = (ev: CustomEvent<string | string[]>) => {
        const val = Array.isArray(ev.detail) ? ev.detail.join('') : String(ev.detail ?? '');
        if (val) outChunks.push(val);
      };
      const onErr = (ev: CustomEvent<string | string[]>) => {
        const val = Array.isArray(ev.detail) ? ev.detail.join('') : String(ev.detail ?? '');
        if (val) errChunks.push(val);
      };

      php.addEventListener('output', onOut);
      php.addEventListener('error', onErr);

      try {
        await php.binary;
        await php.run(activeFile.content);
      } finally {
        php.removeEventListener('output', onOut);
        php.removeEventListener('error', onErr);
      }

      const rawOutput = outChunks.join('');
      const logs: IdeConsoleEntry[] = [];
      if (rawOutput.trim()) {
        logs.push(makeLog('log', rawOutput));
      }
      if (errChunks.length > 0) {
        logs.push(makeLog('error', errChunks.join('\n')));
      }
      const durationMs = Math.round(performance.now() - start);
      logs.push(makeLog('system', `PHP 8.4 concluído em ${durationMs} ms.`));

      const looksLikeHtml = /<(html|body|div|p|h1|h2|table|span|ul|pre|form|section)\b/i.test(rawOutput);
      const previewHtml = looksLikeHtml
        ? rawOutput
        : `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><style>body{margin:0;padding:20px;background:#0a0d12;color:#e2e8f0;font-family:'JetBrains Mono',monospace;font-size:13.5px;white-space:pre-wrap;}</style></head><body>${escapeHtml(rawOutput || '(sem saída HTML)')}</body></html>`;

      return { logs, previewHtml, durationMs };
    }

    if (meta.runtimeId === 'sql') {
      const SQL = await loadSqlJsEngine();
      const db = new SQL.Database();
      const logs: IdeConsoleEntry[] = [];
      let previewSections = '';

      try {
        const results = db.exec(activeFile.content);
        if (results.length === 0) {
          logs.push(makeLog('info', 'Comandos SQL executados com sucesso (sem tabela retornada).'));
          previewSections = '<p style="color:#94a3b8;">Query executada sem linhas de retorno.</p>';
        } else {
          results.forEach((res, idx) => {
            logs.push(
              makeLog(
                'log',
                `Resultado #${idx + 1}: ${res.values.length} linha(s) · Colunas: ${res.columns.join(', ')}`
              )
            );
            const ths = res.columns.map((c) => `<th>${escapeHtml(String(c))}</th>`).join('');
            const trs = res.values
              .map(
                (row) =>
                  `<tr>${row
                    .map((cell) => `<td>${escapeHtml(cell === null ? 'NULL' : String(cell))}</td>`)
                    .join('')}</tr>`
              )
              .join('');
            previewSections += `
              <div style="margin-bottom:20px;">
                <div style="font-size:12px;color:#94a3b8;margin-bottom:6px;">Tabela #${idx + 1} (${res.values.length} registro${res.values.length === 1 ? '' : 's'})</div>
                <table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>
              </div>`;
          });
        }
      } finally {
        db.close();
      }

      const durationMs = Math.round(performance.now() - start);
      logs.push(makeLog('system', `SQLite 3 concluído em ${durationMs} ms.`));

      const previewHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><style>
        body { margin: 0; padding: 20px; background: #0a0d12; color: #e2e8f0; font-family: system-ui, sans-serif; font-size: 13.5px; }
        table { width: 100%; border-collapse: collapse; background: #11151d; border: 1px solid #222b38; border-radius: 8px; overflow: hidden; }
        th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid #1e2633; }
        th { background: #161c26; color: #34d399; font-weight: 600; }
      </style></head><body>${previewSections}</body></html>`;

      return { logs, previewHtml, durationMs };
    }

    if (meta.runtimeId === 'lua') {
      await loadFengariEngine();
      const logs: IdeConsoleEntry[] = [];
      const win = window as unknown as {
        fengari: {
          lauxlib: { luaL_newstate: () => unknown; luaL_dostring: (L: unknown, s: unknown) => number };
          lualib: { luaL_openlibs: (L: unknown) => void };
          lua: { lua_tojsstring: (L: unknown, idx: number) => string; lua_pop: (L: unknown, n: number) => void };
          to_luastring: (s: string) => unknown;
        };
      };

      const { lauxlib, lualib, lua, to_luastring } = win.fengari;
      const L = lauxlib.luaL_newstate();
      lualib.luaL_openlibs(L);

      const origLog = console.log;
      const captured: string[] = [];
      console.log = (...args: unknown[]) => {
        captured.push(args.map((a) => String(a)).join('\t'));
      };
      try {
        const status = lauxlib.luaL_dostring(L, to_luastring(activeFile.content));
        if (captured.length > 0) {
          logs.push(makeLog('log', captured.join('\n')));
        }
        if (status !== 0) {
          const errStr = lua.lua_tojsstring(L, -1);
          logs.push(makeLog('error', String(errStr || 'Erro de execução Lua')));
          lua.lua_pop(L, 1);
        }
      } finally {
        console.log = origLog;
      }

      const durationMs = Math.round(performance.now() - start);
      logs.push(makeLog('system', `Lua 5.3 concluído em ${durationMs} ms.`));
      return { logs, previewHtml: null, durationMs };
    }

    if (meta.runtimeId === 'cpp') {
      const res = runCCppCode(activeFile.content, stdinText);
      const logs: IdeConsoleEntry[] = [];
      if (res.stdout) {
        logs.push(makeLog('log', res.stdout.replace(/\n$/, '')));
      }
      if (res.stderr) {
        logs.push(makeLog('error', res.stderr));
      }
      const durationMs = Math.round(performance.now() - start);
      logs.push(
        makeLog(
          res.exitCode === 0 ? 'system' : 'warn',
          `C/C++ finalizado (código ${res.exitCode}) em ${durationMs} ms.`
        )
      );
      return { logs, previewHtml: null, durationMs };
    }

    if (meta.runtimeId === 'bash') {
      const logs = runVirtualBash(activeFile.content, files);
      const durationMs = Math.round(performance.now() - start);
      logs.push(makeLog('system', `Shell concluído em ${durationMs} ms.`));
      return { logs, previewHtml: null, durationMs };
    }

    if (meta.runtimeId === 'plaintext') {
      return {
        logs: [
          makeLog(
            'info',
            `Arquivo '${activeFile.path}' está em modo de edição/exportação. Use .html, .js, .ts, .py, .php, .sql, .c/.cpp, .lua, .sh, .md ou .json para executar.`
          ),
        ],
        previewHtml: null,
        durationMs: 0,
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      logs: [makeLog('error', msg)],
      previewHtml: null,
      durationMs: Math.round(performance.now() - start),
    };
  }

  return {
    logs: [makeLog('info', 'Arquivo pronto.')],
    previewHtml: null,
    durationMs: 0,
  };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSingleFile(file: IdeFile): void {
  const cleanName = file.path.split('/').pop() || 'arquivo.txt';
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, cleanName);
}

export function exportStandaloneHtml(files: IdeFile[], activeFilePath: string, projectName: string): void {
  const html = buildWebPreviewHtml(files, activeFilePath);
  const safeBase = projectName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'solvex-app';
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerDownload(blob, `${safeBase}.html`);
}

export async function exportWorkspaceZip(files: IdeFile[], projectName: string): Promise<void> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path.replace(/^\/+/, ''), file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const safeBase = projectName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'solvex-projeto';
  triggerDownload(blob, `${safeBase}.zip`);
}
