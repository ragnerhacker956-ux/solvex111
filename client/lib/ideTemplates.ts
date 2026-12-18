export type RuntimeId =
  | 'web'
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'php'
  | 'sql'
  | 'cpp'
  | 'lua'
  | 'bash'
  | 'markdown'
  | 'json'
  | 'plaintext';

export interface IdeFile {
  path: string;
  content: string;
}

export type IdeProjectVisibility = 'private' | 'public';

export interface IdeProject {
  id: string;
  name: string;
  files: IdeFile[];
  activeFile: string;
  openTabs: string[];
  updatedAt: number;
  ownerUid?: string;
  ownerName?: string;
  ownerUsername?: string;
  visibility?: IdeProjectVisibility;
  allowCollabEdit?: boolean;
  description?: string;
  postId?: string;
  lastEditedByUid?: string;
  lastEditedByName?: string;
  revision?: number;
}

export interface RuntimePack {
  id: RuntimeId;
  name: string;
  version: string;
  badge: string;
  sizeLabel: string;
  description: string;
  extensions: string[];
  defaultInstalled: boolean;
  iconClass: string;
  accentColor: string;
  supportsLivePreview: boolean;
  sampleFilename: string;
  sampleCode: string;
}

export interface IdeTemplate {
  id: string;
  title: string;
  subtitle: string;
  runtimeId: RuntimeId;
  iconClass: string;
  accentColor: string;
  files: IdeFile[];
  activeFile: string;
}

export const RUNTIME_PACKS: RuntimePack[] = [
  {
    id: 'web',
    name: 'HTML5 + CSS3 + Web DOM',
    version: 'Engine Nativa',
    badge: 'Pré-instalado',
    sizeLabel: 'Nativo',
    description: 'Motor completo para páginas HTML, folhas CSS e scripts JS com pré-visualização instantânea.',
    extensions: ['html', 'htm', 'css', 'svg'],
    defaultInstalled: true,
    iconClass: 'fa-brands fa-html5',
    accentColor: '#f97316',
    supportsLivePreview: true,
    sampleFilename: 'index.html',
    sampleCode: `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Novo App Solvex</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1018; color: #f8fafc; padding: 32px; }
    .box { max-width: 520px; margin: 0 auto; background: #141b26; border: 1px solid #263142; border-radius: 14px; padding: 24px; }
    button { background: #dc2626; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; cursor: pointer; font-weight: 600; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Solvex Web Studio</h1>
    <p>Edite o código e veja a atualização em tempo real.</p>
    <button onclick="testar()">Testar Interação</button>
    <p id="status"></p>
  </div>
  <script>
    function testar() {
      document.getElementById('status').textContent = 'Executado às ' + new Date().toLocaleTimeString();
      console.log('Botão acionado com sucesso!');
    }
  </script>
</body>
</html>
`,
  },
  {
    id: 'javascript',
    name: 'JavaScript (ES2024 Sandbox)',
    version: 'V8 / Web Engine',
    badge: 'Pré-instalado',
    sizeLabel: 'Nativo',
    description: 'Execução isolada de JavaScript moderno com captura de console.log, tabelas e async/await.',
    extensions: ['js', 'mjs', 'cjs'],
    defaultInstalled: true,
    iconClass: 'fa-brands fa-js',
    accentColor: '#facc15',
    supportsLivePreview: false,
    sampleFilename: 'script.js',
    sampleCode: `// Script JavaScript ES2024
const alvos = [
  { host: 'api.solvex.local', porta: 443, status: 'TLS 1.3 OK' },
  { host: 'auth.solvex.local', porta: 8443, status: 'Protegido' },
];

console.log('Iniciando análise de endpoints...');
console.table(alvos);

const resumo = alvos.map((a) => \`\${a.host}:\${a.porta} -> \${a.status}\`);
console.log('Resumo:', resumo.join(' | '));
`,
  },
  {
    id: 'typescript',
    name: 'TypeScript Compiler',
    version: 'Sucrase TS 5',
    badge: 'Instalável',
    sizeLabel: '~110 KB',
    description: 'Compilador TypeScript rápido no navegador com tipagem estática e execução imediata.',
    extensions: ['ts', 'tsx'],
    defaultInstalled: false,
    iconClass: 'fa-solid fa-code',
    accentColor: '#38bdf8',
    supportsLivePreview: false,
    sampleFilename: 'scanner.ts',
    sampleCode: `interface EndpointAudit {
  url: string;
  headers: Record<string, string>;
  score: number;
}

function avaliarCabecalhos(target: EndpointAudit): string {
  const obrigatorios = ['Content-Security-Policy', 'Strict-Transport-Security', 'X-Frame-Options'];
  const ausentes = obrigatorios.filter((h) => !(h in target.headers));
  return ausentes.length === 0
    ? \`[OK] \${target.url} possui todos os headers recomendados.\`
    : \`[ALERTA] \${target.url} sem: \${ausentes.join(', ')}\`;
}

console.log(
  avaliarCabecalhos({
    url: 'https://portal.solvex.dev',
    headers: { 'Strict-Transport-Security': 'max-age=31536000' },
    score: 72,
  })
);
`,
  },
  {
    id: 'python',
    name: 'Python 3.12 (Pyodide WASM)',
    version: 'CPython 3.12',
    badge: 'WASM',
    sizeLabel: '~11 MB',
    description: 'Interpretador Python 3 real em WebAssembly com hashlib, json, math, re, base64 e suporte a stdin.',
    extensions: ['py'],
    defaultInstalled: false,
    iconClass: 'fa-brands fa-python',
    accentColor: '#3b82f6',
    supportsLivePreview: false,
    sampleFilename: 'main.py',
    sampleCode: `import hashlib
import json
from datetime import datetime

print("=== Solvex Python 3.12 (WebAssembly) ===")
payload = {"sistema": "Solvex", "modo": "auditoria", "hora": datetime.now().strftime("%H:%M:%S")}
texto = json.dumps(payload, ensure_ascii=False)
digest = hashlib.sha256(texto.encode()).hexdigest()

print("Payload:", texto)
print("SHA-256:", digest)

for porta in [22, 80, 443, 3000]:
    print(f"Verificando porta {porta}: configurada")
`,
  },
  {
    id: 'php',
    name: 'PHP 8.4 (PHP-WASM)',
    version: 'PHP 8.4',
    badge: 'WASM',
    sizeLabel: '~6 MB',
    description: 'Interpretador PHP 8.4 real no navegador com pré-visualização HTML ao vivo e saída no console.',
    extensions: ['php'],
    defaultInstalled: false,
    iconClass: 'fa-brands fa-php',
    accentColor: '#a78bfa',
    supportsLivePreview: true,
    sampleFilename: 'index.php',
    sampleCode: `<?php
$versao = phpversion();
$rotas = [
  ['rota' => '/api/login', 'metodo' => 'POST', 'protecao' => 'Rate Limit + Argon2'],
  ['rota' => '/api/posts', 'metodo' => 'GET', 'protecao' => 'RLS Supabase'],
  ['rota' => '/admin', 'metodo' => 'GET', 'protecao' => 'Admin + Auditoria'],
];
?>
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: system-ui, sans-serif; background: #0a0d12; color: #f8fafc; padding: 24px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; background: #11151d; border-radius: 10px; overflow: hidden; }
    th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid #222b38; font-size: 14px; }
    th { color: #f87171; }
  </style>
</head>
<body>
  <h2>Painel PHP <?= htmlspecialchars($versao) ?></h2>
  <p>Executado em tempo real via PHP WebAssembly no Solvex Studio.</p>
  <table>
    <thead><tr><th>Rota</th><th>Método</th><th>Proteção</th></tr></thead>
    <tbody>
      <?php foreach ($rotas as $item): ?>
        <tr>
          <td><?= htmlspecialchars($item['rota']) ?></td>
          <td><?= htmlspecialchars($item['metodo']) ?></td>
          <td><?= htmlspecialchars($item['protecao']) ?></td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</body>
</html>
`,
  },
  {
    id: 'sql',
    name: 'SQLite 3 / SQL (WASM)',
    version: 'SQLite 3',
    badge: 'WASM',
    sizeLabel: '673 KB',
    description: 'Banco relacional SQLite real para testar queries, tabelas, JOINs e ver resultados formatados.',
    extensions: ['sql'],
    defaultInstalled: false,
    iconClass: 'fa-solid fa-database',
    accentColor: '#34d399',
    supportsLivePreview: true,
    sampleFilename: 'consulta.sql',
    sampleCode: `-- Banco SQLite 3 real em WebAssembly
CREATE TABLE operadores (
  id INTEGER PRIMARY KEY,
  codinome TEXT NOT NULL,
  especialidade TEXT NOT NULL,
  xp INTEGER NOT NULL
);

INSERT INTO operadores (codinome, especialidade, xp) VALUES
  ('Ragner', 'AppSec & Pentest', 4850),
  ('Kael', 'Engenharia Reversa', 1320),
  ('Vex', 'DFIR & Blue Team', 2600);

SELECT id, codinome, especialidade, xp
FROM operadores
ORDER BY xp DESC;
`,
  },
  {
    id: 'cpp',
    name: 'C / C++ (Sandbox Local)',
    version: 'C++17 Subset',
    badge: 'Local',
    sizeLabel: 'Leve',
    description: 'Execução local de programas C/C++ com printf, cout, cin/scanf, loops, arrays e funções recursivas.',
    extensions: ['c', 'cpp', 'h'],
    defaultInstalled: false,
    iconClass: 'fa-solid fa-microchip',
    accentColor: '#f43f5e',
    supportsLivePreview: false,
    sampleFilename: 'main.cpp',
    sampleCode: `#include <iostream>
using namespace std;

int fatorial(int n) {
  if (n <= 1) return 1;
  return n * fatorial(n - 1);
}

int main() {
  cout << "=== Solvex C/C++ Lab ===" << endl;
  for (int i = 1; i <= 6; i++) {
    cout << "Fatorial(" << i << ") = " << fatorial(i) << endl;
  }
  return 0;
}
`,
  },
  {
    id: 'lua',
    name: 'Lua 5.3 (Fengari VM)',
    version: 'Lua 5.3',
    badge: 'VM',
    sizeLabel: '~320 KB',
    description: 'Máquina virtual Lua 5.3 ideal para scripts rápidos, lógica de automação e sintaxe Nmap NSE.',
    extensions: ['lua'],
    defaultInstalled: false,
    iconClass: 'fa-solid fa-moon',
    accentColor: '#60a5fa',
    supportsLivePreview: false,
    sampleFilename: 'probe.lua',
    sampleCode: `-- Lua 5.3 rodando na VM Fengari
local servicos = {
  { porta = 22, nome = "ssh", risco = "Baixo (Chave Ed25519)" },
  { porta = 80, nome = "http", risco = "Redirecionar para HTTPS" },
  { porta = 443, nome = "https", risco = "TLS Ativo" }
}

print("== Inventário de Serviços (Lua 5.3) ==")
for _, s in ipairs(servicos) do
  print(string.format("Porta %-4d | %-6s | %s", s.porta, s.nome, s.risco))
end
`,
  },
  {
    id: 'bash',
    name: 'Shell / Bash Workspace',
    version: 'POSIX Runner',
    badge: 'Instalável',
    sizeLabel: 'Leve',
    description: 'Interpretador de scripts Shell operando diretamente sobre os arquivos do seu projeto atual.',
    extensions: ['sh', 'bash'],
    defaultInstalled: false,
    iconClass: 'fa-solid fa-terminal',
    accentColor: '#4ade80',
    supportsLivePreview: false,
    sampleFilename: 'deploy.sh',
    sampleCode: `#!/bin/bash
PROJETO="Solvex Studio"
echo "Iniciando rotina em: $PROJETO"
echo "Arquivos presentes no projeto:"
ls
echo "Sistema:"
uname -a
`,
  },
  {
    id: 'markdown',
    name: 'Markdown + Documentação',
    version: 'Live Preview',
    badge: 'Pré-instalado',
    sizeLabel: 'Nativo',
    description: 'Escreva relatórios técnicos e READMEs com renderização visual instantânea e exportação HTML.',
    extensions: ['md', 'markdown'],
    defaultInstalled: true,
    iconClass: 'fa-brands fa-markdown',
    accentColor: '#e2e8f0',
    supportsLivePreview: true,
    sampleFilename: 'README.md',
    sampleCode: `# Relatório Técnico · Solvex

## Resumo da Análise
Este documento pode ser editado e visualizado em **tempo real**.

### Checklist de Segurança
- Validar entrada no servidor e parametrizar consultas SQL
- Ativar \`Content-Security-Policy\` e \`Strict-Transport-Security\`
- Garantir sanitização de HTML antes de renderizar

\`\`\`js
console.log("Checklist validado");
\`\`\`
`,
  },
  {
    id: 'json',
    name: 'JSON / Config Inspector',
    version: 'Validator',
    badge: 'Pré-instalado',
    sizeLabel: 'Nativo',
    description: 'Validação de sintaxe em tempo real, formatação rápida e visualização estruturada em árvore.',
    extensions: ['json'],
    defaultInstalled: true,
    iconClass: 'fa-solid fa-brackets-curly',
    accentColor: '#fbbf24',
    supportsLivePreview: true,
    sampleFilename: 'config.json',
    sampleCode: `{
  "projeto": "Solvex Security API",
  "versao": "1.0.0",
  "seguranca": {
    "rateLimit": 120,
    "tlsMinimo": "1.3",
    "headers": ["CSP", "HSTS", "X-Content-Type-Options"]
  }
}
`,
  },
];

export const IDE_TEMPLATES: IdeTemplate[] = [
  {
    id: 'tpl-web-portfolio',
    title: 'Web App (HTML + CSS + JS)',
    subtitle: 'Projeto multi-arquivo com pré-visualização instantânea',
    runtimeId: 'web',
    iconClass: 'fa-brands fa-html5',
    accentColor: '#f97316',
    activeFile: 'index.html',
    files: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Painel de Senha Segura · Solvex</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <span class="tag">AppSec Lab</span>
    <h1>Analisador de Entropia</h1>
    <p>Teste a robustez de uma senha em tempo real no navegador.</p>
    <input id="pwd" type="text" placeholder="Digite uma senha para testar..." autocomplete="off" />
    <div class="meter"><div id="bar" class="bar"></div></div>
    <p id="feedback" class="feedback">Aguardando entrada...</p>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
      },
      {
        path: 'style.css',
        content: `* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 20px;
  font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
  background: radial-gradient(circle at top right, #231217, #0a0d12 58%);
  color: #f8fafc;
}
.card {
  width: min(460px, 100%);
  background: #11151d;
  border: 1px solid rgba(226, 232, 240, 0.14);
  border-radius: 16px;
  padding: 28px;
}
.tag {
  font-size: 12px;
  font-weight: 700;
  color: #f87171;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
h1 { margin: 8px 0 6px; font-size: 24px; }
p { color: #94a3b8; font-size: 14px; line-height: 1.5; }
input {
  width: 100%;
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid rgba(226, 232, 240, 0.2);
  background: #0a0d12;
  color: #fff;
  font-size: 15px;
  outline: none;
}
input:focus { border-color: #dc2626; }
.meter {
  height: 8px;
  margin-top: 14px;
  border-radius: 999px;
  background: #1d2430;
  overflow: hidden;
}
.bar {
  height: 100%;
  width: 0%;
  background: #dc2626;
  transition: width 200ms ease, background-color 200ms ease;
}
.feedback { margin-top: 10px; font-weight: 600; color: #e2e8f0; }
`,
      },
      {
        path: 'app.js',
        content: `const input = document.getElementById('pwd');
const bar = document.getElementById('bar');
const feedback = document.getElementById('feedback');

input.addEventListener('input', () => {
  const val = input.value;
  let score = 0;
  if (val.length >= 8) score += 25;
  if (val.length >= 14) score += 20;
  if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 20;
  if (/\\d/.test(val)) score += 15;
  if (/[^A-Za-z0-9]/.test(val)) score += 20;

  bar.style.width = score + '%';
  bar.style.backgroundColor = score >= 80 ? '#22c55e' : score >= 50 ? '#f59e0b' : '#dc2626';
  feedback.textContent = val.length === 0
    ? 'Aguardando entrada...'
    : \`Força estimada: \${score}% (\${val.length} caracteres)\`;

  console.log('Entropia atual:', score + '%');
});
`,
      },
    ],
  },
  {
    id: 'tpl-python-hash',
    title: 'Python 3 · Auditoria & Hash',
    subtitle: 'Script Python real via WebAssembly (Pyodide)',
    runtimeId: 'python',
    iconClass: 'fa-brands fa-python',
    accentColor: '#3b82f6',
    activeFile: 'auditoria.py',
    files: [
      {
        path: 'auditoria.py',
        content: RUNTIME_PACKS.find((r) => r.id === 'python')!.sampleCode,
      },
    ],
  },
  {
    id: 'tpl-php-dashboard',
    title: 'PHP 8.4 · Página Dinâmica',
    subtitle: 'Servidor PHP em WebAssembly com Preview HTML ao vivo',
    runtimeId: 'php',
    iconClass: 'fa-brands fa-php',
    accentColor: '#a78bfa',
    activeFile: 'index.php',
    files: [
      {
        path: 'index.php',
        content: RUNTIME_PACKS.find((r) => r.id === 'php')!.sampleCode,
      },
    ],
  },
  {
    id: 'tpl-sql-sqlite',
    title: 'SQLite 3 · Consultas SQL',
    subtitle: 'Crie tabelas e visualize resultados em tabela HTML',
    runtimeId: 'sql',
    iconClass: 'fa-solid fa-database',
    accentColor: '#34d399',
    activeFile: 'consulta.sql',
    files: [
      {
        path: 'consulta.sql',
        content: RUNTIME_PACKS.find((r) => r.id === 'sql')!.sampleCode,
      },
    ],
  },
  {
    id: 'tpl-ts-audit',
    title: 'TypeScript · Scanner Tipado',
    subtitle: 'Compilação instantânea TS -> JS no navegador',
    runtimeId: 'typescript',
    iconClass: 'fa-solid fa-code',
    accentColor: '#38bdf8',
    activeFile: 'scanner.ts',
    files: [
      {
        path: 'scanner.ts',
        content: RUNTIME_PACKS.find((r) => r.id === 'typescript')!.sampleCode,
      },
    ],
  },
  {
    id: 'tpl-cpp-algo',
    title: 'C++ · Algoritmo & Segurança',
    subtitle: 'Código C/C++ com funções, loops e entrada stdin',
    runtimeId: 'cpp',
    iconClass: 'fa-solid fa-microchip',
    accentColor: '#f43f5e',
    activeFile: 'main.cpp',
    files: [
      {
        path: 'main.cpp',
        content: RUNTIME_PACKS.find((r) => r.id === 'cpp')!.sampleCode,
      },
    ],
  },
  {
    id: 'tpl-lua-probe',
    title: 'Lua 5.3 · Script de Rede',
    subtitle: 'Execução real na VM Fengari',
    runtimeId: 'lua',
    iconClass: 'fa-solid fa-moon',
    accentColor: '#60a5fa',
    activeFile: 'probe.lua',
    files: [
      {
        path: 'probe.lua',
        content: RUNTIME_PACKS.find((r) => r.id === 'lua')!.sampleCode,
      },
    ],
  },
  {
    id: 'tpl-bash-ops',
    title: 'Shell / Bash · Automação',
    subtitle: 'Script POSIX operando sobre os arquivos do workspace',
    runtimeId: 'bash',
    iconClass: 'fa-solid fa-terminal',
    accentColor: '#4ade80',
    activeFile: 'deploy.sh',
    files: [
      {
        path: 'deploy.sh',
        content: RUNTIME_PACKS.find((r) => r.id === 'bash')!.sampleCode,
      },
      {
        path: 'notas.txt',
        content: 'Ambiente Solvex Studio\nHost: local-wasm\nStatus: pronto\n',
      },
    ],
  },
];

export interface FileLanguageMeta {
  ext: string;
  label: string;
  runtimeId: RuntimeId;
  iconClass: string;
  color: string;
}

export function detectFileMeta(filename: string): FileLanguageMeta {
  const clean = filename.trim().toLowerCase();
  const ext = clean.includes('.') ? clean.split('.').pop() || '' : '';

  switch (ext) {
    case 'html':
    case 'htm':
      return { ext, label: 'HTML', runtimeId: 'web', iconClass: 'fa-brands fa-html5', color: '#f97316' };
    case 'css':
      return { ext, label: 'CSS', runtimeId: 'web', iconClass: 'fa-brands fa-css3-alt', color: '#38bdf8' };
    case 'svg':
      return { ext, label: 'SVG', runtimeId: 'web', iconClass: 'fa-solid fa-bezier-curve', color: '#fb923c' };
    case 'js':
    case 'mjs':
    case 'cjs':
      return { ext, label: 'JavaScript', runtimeId: 'javascript', iconClass: 'fa-brands fa-js', color: '#facc15' };
    case 'ts':
    case 'tsx':
      return { ext, label: 'TypeScript', runtimeId: 'typescript', iconClass: 'fa-solid fa-code', color: '#38bdf8' };
    case 'py':
      return { ext, label: 'Python', runtimeId: 'python', iconClass: 'fa-brands fa-python', color: '#3b82f6' };
    case 'php':
      return { ext, label: 'PHP', runtimeId: 'php', iconClass: 'fa-brands fa-php', color: '#a78bfa' };
    case 'sql':
      return { ext, label: 'SQL', runtimeId: 'sql', iconClass: 'fa-solid fa-database', color: '#34d399' };
    case 'lua':
      return { ext, label: 'Lua', runtimeId: 'lua', iconClass: 'fa-solid fa-moon', color: '#60a5fa' };
    case 'sh':
    case 'bash':
      return { ext, label: 'Bash', runtimeId: 'bash', iconClass: 'fa-solid fa-terminal', color: '#4ade80' };
    case 'md':
    case 'markdown':
      return { ext, label: 'Markdown', runtimeId: 'markdown', iconClass: 'fa-brands fa-markdown', color: '#e2e8f0' };
    case 'json':
      return { ext, label: 'JSON', runtimeId: 'json', iconClass: 'fa-solid fa-brackets-curly', color: '#fbbf24' };
    case 'c':
    case 'cpp':
    case 'h':
      return { ext, label: 'C/C++', runtimeId: 'cpp', iconClass: 'fa-solid fa-microchip', color: '#f43f5e' };
    default:
      return { ext: ext || 'txt', label: 'Texto', runtimeId: 'plaintext', iconClass: 'fa-regular fa-file-lines', color: '#94a3b8' };
  }
}
