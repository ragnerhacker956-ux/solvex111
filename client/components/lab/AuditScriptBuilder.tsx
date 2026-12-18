import React, { useMemo, useState } from 'react';

interface ScriptTemplate {
  id: string;
  filename: string;
  title: string;
  level: 'Iniciante' | 'Intermediário';
  goal: string;
  paramLabel: string;
  paramOptions: string[];
  buildCode: (param: string) => string;
  simulateOutput: (param: string) => string[];
  takeaways: string[];
}

const SCRIPT_TEMPLATES: ScriptTemplate[] = [
  {
    id: 'headers-audit',
    filename: 'audit_headers.py',
    title: 'Auditor de Cabeçalhos HTTP (Blue Team)',
    level: 'Iniciante',
    goal: 'Verificar automaticamente se um portal corporativo envia cabeçalhos essenciais de proteção do navegador.',
    paramLabel: 'Endpoint de treino',
    paramOptions: ['https://10.10.30.5/portal', 'https://10.10.30.5/api/dados'],
    buildCode: (param) =>
      `# Script defensivo educativo · Verificação de cabeçalhos\n` +
      `import urllib.request\n\n` +
      `TARGET = "${param}"\n` +
      `REQUIRED = [\n` +
      `    "Strict-Transport-Security",\n` +
      `    "Content-Security-Policy",\n` +
      `    "X-Content-Type-Options",\n` +
      `    "X-Frame-Options",\n` +
      `]\n\n` +
      `def check_headers(url):\n` +
      `    req = urllib.request.Request(url, method="HEAD")\n` +
      `    with urllib.request.urlopen(req, timeout=5) as resp:\n` +
      `        headers = dict(resp.headers)\n` +
      `    for key in REQUIRED:\n` +
      `        status = "OK" if key in headers else "AUSENTE"\n` +
      `        print(f"[AUDIT] {key:28s}: {status}")\n\n` +
      `check_headers(TARGET)`,
    simulateOutput: (param) =>
      param.includes('/api/')
        ? [
            `aluno@kali:~/scripts$ python3 audit_headers.py`,
            `[AUDIT] Consultando ${param} (timeout=5s)...`,
            `[AUDIT] Strict-Transport-Security   : OK`,
            `[AUDIT] Content-Security-Policy     : AUSENTE`,
            `[AUDIT] X-Content-Type-Options      : OK`,
            `[AUDIT] X-Frame-Options             : AUSENTE`,
            `[RESUMO] 2 controles ausentes — recomendar adição no reverse proxy.`,
          ]
        : [
            `aluno@kali:~/scripts$ python3 audit_headers.py`,
            `[AUDIT] Consultando ${param} (timeout=5s)...`,
            `[AUDIT] Strict-Transport-Security   : OK`,
            `[AUDIT] Content-Security-Policy     : AUSENTE`,
            `[AUDIT] X-Content-Type-Options      : OK`,
            `[AUDIT] X-Frame-Options             : OK`,
            `[RESUMO] 1 controle ausente — recomendar configurar CSP restritiva.`,
          ],
    takeaways: [
      'Sempre defina timeout explícito em requisições de auditoria.',
      'Prefira métodos leves (HEAD) ao checar apenas cabeçalhos.',
      'Padronize a saída para facilitar integração com esteiras CI/CD.',
    ],
  },
  {
    id: 'log-detector',
    filename: 'detect_bruteforce.py',
    title: 'Analisador de Logs de Autenticação',
    level: 'Iniciante',
    goal: 'Ler um arquivo auth.log simulado, contar tentativas falhadas por IP e apontar possíveis origens de força bruta.',
    paramLabel: 'Limite mínimo de alertas',
    paramOptions: ['2', '3'],
    buildCode: (param) =>
      `# Script defensivo educativo · Triagem de logs\n` +
      `from collections import Counter\nimport re\n\n` +
      `THRESHOLD = ${param}\n` +
      `ips = Counter()\n\n` +
      `with open("auth.log", "r", encoding="utf-8") as f:\n` +
      `    for line in f:\n` +
      `        if "Failed password" in line:\n` +
      `            match = re.search(r"from (\\d+\\.\\d+\\.\\d+\\.\\d+)", line)\n` +
      `            if match:\n` +
      `                ips[match.group(1)] += 1\n\n` +
      `for ip, total in ips.items():\n` +
      `    if total >= THRESHOLD:\n` +
      `        print(f"[ALERTA SOC] IP {ip} com {total} falhas de login")`,
    simulateOutput: (param) => [
      `aluno@kali:~/scripts$ python3 detect_bruteforce.py`,
      `[LOG] Lendo auth.log (limite de alerta = ${param})...`,
      `[ALERTA SOC] IP 10.10.30.99 com 3 falhas de login`,
      Number(param) <= 2
        ? `[INFO] IP 10.10.20.44 registrou 1 falha (abaixo do limite).`
        : `[INFO] Nenhum outro IP atingiu ${param} falhas.`,
      `[AÇÃO] Revisar regra de bloqueio temporário / Fail2ban.`,
    ],
    takeaways: [
      'Counter() em Python simplifica agregação rápida de eventos por IP.',
      'Defina limiares calibrados para evitar falsos positivos em horários normais.',
      'Logs estruturados aceleram a resposta de Blue Team.',
    ],
  },
  {
    id: 'osint-dns-check',
    filename: 'osint_hygiene.py',
    title: 'Auditor de Higiene DNS & OSINT',
    level: 'Intermediário',
    goal: 'Validar se um domínio corporativo possui SPF/DMARC configurados e alertar sobre registros de teste expostos.',
    paramLabel: 'Domínio de treino',
    paramOptions: ['treino-solvex.local', 'portal-treino.local'],
    buildCode: (param) =>
      `# Script educativo · Higiene OSINT e DNS público\n` +
      `DOMAIN = "${param}"\n` +
      `txt_records = fetch_lab_txt(DOMAIN)\n\n` +
      `has_spf = any(r.startswith("v=spf1") for r in txt_records)\n` +
      `leaks = [r for r in txt_records if "dev-" in r or "staging" in r]\n\n` +
      `print(f"Domínio: {DOMAIN}")\n` +
      `print(f"SPF configurado: {'SIM' if has_spf else 'NÃO'}")\n` +
      `for item in leaks:\n` +
      `    print(f"[ATENÇÃO OSINT] Registro interno visível: {item}")`,
    simulateOutput: (param) =>
      param === 'treino-solvex.local'
        ? [
            `aluno@kali:~/scripts$ python3 osint_hygiene.py`,
            `Domínio: treino-solvex.local`,
            `SPF configurado: SIM`,
            `[ATENÇÃO OSINT] Registro interno visível: dev-host=staging-api.treino-solvex.local`,
            `[RECOMENDAÇÃO] Remover registro TXT de desenvolvimento da zona pública.`,
          ]
        : [
            `aluno@kali:~/scripts$ python3 osint_hygiene.py`,
            `Domínio: portal-treino.local`,
            `SPF configurado: NÃO`,
            `[RECOMENDAÇÃO] Configurar registros SPF e DMARC para mitigar spoofing.`,
          ],
    takeaways: [
      'A própria equipe de defesa usa técnicas de OSINT para fechar exposições antes de atacantes.',
      'Registros TXT públicos não devem conter URLs de homologação ou tokens.',
    ],
  },
  {
    id: 'password-policy',
    filename: 'check_hash_policy.py',
    title: 'Auditor de Política de Hashes',
    level: 'Iniciante',
    goal: 'Identificar formatos fracos de hash (ex: MD5 sem salt) em configurações legadas e recomendar Argon2id/bcrypt.',
    paramLabel: 'Amostra de formato',
    paramOptions: ['25d55ad283aa400af464c76d713c07ad', '$2b$12$eImiTXuWVxfM37uY4JANjQ=='],
    buildCode: (param) =>
      `# Auditoria de conformidade criptográfica\n` +
      `SAMPLE_HASH = "${param}"\n\n` +
      `if len(SAMPLE_HASH) == 32 and not SAMPLE_HASH.startswith("$"):\n` +
      `    print("[FALHA CRÍTICA] Formato compatível com MD5 sem salt.")\n` +
      `    print("[CORREÇÃO] Migrar para Argon2id ou bcrypt com salt exclusivo.")\n` +
      `elif SAMPLE_HASH.startswith(("$2b$", "$argon2")):\n` +
      `    print("[OK] Algoritmo moderno com salt e fator de custo identificado.")`,
    simulateOutput: (param) =>
      param.startsWith('$')
        ? [
            `aluno@kali:~/scripts$ python3 check_hash_policy.py`,
            `[OK] Algoritmo moderno com salt e fator de custo identificado.`,
          ]
        : [
            `aluno@kali:~/scripts$ python3 check_hash_policy.py`,
            `[FALHA CRÍTICA] Formato compatível com MD5 sem salt.`,
            `[CORREÇÃO] Migrar para Argon2id ou bcrypt com salt exclusivo.`,
          ],
    takeaways: [
      'Hashes modernos incluem prefixo de algoritmo, custo e salt aleatório.',
      'Auditorias de código e schema detectam algoritmos legados rapidamente.',
    ],
  },
];

export const AuditScriptBuilder: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string>(SCRIPT_TEMPLATES[0].id);
  const template = useMemo(
    () => SCRIPT_TEMPLATES.find((t) => t.id === selectedId) || SCRIPT_TEMPLATES[0],
    [selectedId]
  );

  const [paramValue, setParamValue] = useState<string>(template.paramOptions[0]);
  const [customScript, setCustomScript] = useState<string>(() =>
    template.buildCode(template.paramOptions[0])
  );
  const [outputLines, setOutputLines] = useState<string[]>([
    'Selecione um modelo defensivo acima e clique em "Executar no Terminal".',
  ]);
  const [copied, setCopied] = useState(false);

  const handleSelectTemplate = (nextId: string) => {
    const next = SCRIPT_TEMPLATES.find((t) => t.id === nextId) || SCRIPT_TEMPLATES[0];
    setSelectedId(next.id);
    setParamValue(next.paramOptions[0]);
    setCustomScript(next.buildCode(next.paramOptions[0]));
    setOutputLines([`Modelo "${next.filename}" carregado. Clique em "Executar no Terminal".`]);
  };

  const handleSelectParam = (nextParam: string) => {
    setParamValue(nextParam);
    setCustomScript(template.buildCode(nextParam));
  };

  const handleRun = () => {
    setOutputLines(template.simulateOutput(paramValue));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(customScript);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="row g-3 g-lg-4 align-items-start">
      <div className="col-12 col-lg-4">
        <div className="sx-card sticky-lg-top" style={{ top: 76 }}>
          <div className="sx-card-header">Modelos de Scripts Defensivos</div>
          <div className="sx-card-body d-flex flex-column gap-2">
            {SCRIPT_TEMPLATES.map((t, idx) => (
              <button
                key={t.id}
                type="button"
                className={`sx-lab-mission-btn ${t.id === template.id ? 'active' : ''}`}
                onClick={() => handleSelectTemplate(t.id)}
              >
                <span className="sx-lab-mission-num tabular-nums">{idx + 1}</span>
                <span className="min-w-0">
                  <span className="d-block text-truncate">{t.title}</span>
                  <span className="d-block sx-mono" style={{ fontSize: 11, color: '#94a3b8' }}>
                    {t.filename} · {t.level}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="col-12 col-lg-8">
        <div className="sx-card mb-3">
          <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span>{template.title}</span>
            <span className="small sx-mono text-secondary">{template.filename}</span>
          </div>
          <div className="sx-card-body">
            <p className="small mb-3" style={{ color: '#cbd5e1' }}>
              {template.goal}
            </p>

            <div className="mb-3">
              <label htmlFor="script-param-select" className="form-label small text-secondary">
                {template.paramLabel}:
              </label>
              <select
                id="script-param-select"
                className="form-select form-select-sm sx-mono"
                value={paramValue}
                onChange={(e) => handleSelectParam(e.target.value)}
              >
                {template.paramOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <label htmlFor="script-editor-area" className="form-label small text-secondary">
              Editor Python Educativo (leitura e prática segura):
            </label>
            <textarea
              id="script-editor-area"
              className="form-control sx-mono mb-3"
              rows={11}
              value={customScript}
              onChange={(e) => setCustomScript(e.target.value)}
              spellCheck={false}
            />

            <div className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary btn-sm fw-semibold" onClick={handleRun}>
                <i className="fa fa-play me-2" />
                Executar no Terminal
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
                <i className={`fa ${copied ? 'fa-check' : 'fa-copy'} me-1`} />
                {copied ? 'Copiado!' : 'Copiar Código'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCustomScript(template.buildCode(paramValue))}
              >
                Restaurar Modelo
              </button>
            </div>
          </div>
        </div>

        <div className="sx-lab-term mb-3" style={{ height: 'auto', minHeight: 190 }}>
          <div className="sx-lab-term-bar">
            <div className="d-flex align-items-center gap-2">
              <span className="sx-lab-dot sx-lab-dot--r" />
              <span className="sx-lab-dot sx-lab-dot--y" />
              <span className="sx-lab-dot sx-lab-dot--g" />
              <span className="sx-lab-term-title">Execução Simulada · Python 3</span>
            </div>
          </div>
          <pre className="sx-lab-term-out">{outputLines.join('\n')}</pre>
        </div>

        <div className="sx-card">
          <div className="sx-card-header">Boas Práticas Aprendidas</div>
          <div className="sx-card-body">
            <ul className="mb-0 ps-3 small d-flex flex-column gap-1" style={{ color: '#cbd5e1' }}>
              {template.takeaways.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
