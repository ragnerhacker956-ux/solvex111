export interface LabGuide {
  t: string;
  level: 'Iniciante' | 'Intermediário' | 'Avançado';
  p: string;
  li: string[];
  defense: string;
}

export interface LabMission {
  id: number;
  n: string;
  track: string;
  level: 'Iniciante' | 'Intermediário' | 'Avançado';
  guia: keyof typeof LAB_GUIDES;
  obj: string;
  d: string;
  h: string;
  accept?: string[];
  win?: {
    cmd: string;
    out: string;
  };
  quickCommands: string[];
  c: Record<string, string>;
}

export interface LabCategory {
  id: string;
  nome: string;
  subtitle: string;
  ids: number[];
}

export interface VulnCatalogItem {
  id: string;
  code: string;
  name: string;
  category: 'Web & API' | 'OSINT & Exposição' | 'Autenticação & Acesso' | 'Infraestrutura & Linux';
  severity: 'Crítica' | 'Alta' | 'Média';
  summary: string;
  howToIdentify: string;
  mitigation: string;
  keywords: string[];
}

export const LAB_GUIDES = {
  recon: {
    t: 'Reconhecimento de Rede Local',
    level: 'Iniciante',
    p: 'Antes de auditar qualquer ambiente autorizado, o analista identifica a própria interface de rede, sub-rede e máscara para compreender o escopo.',
    li: [
      'Confirme o seu endereço local com ip a ou ifconfig.',
      'Identifique a faixa CIDR da sub-rede (ex: /24) autorizada no escopo.',
      'Documente os endereços ativos antes de iniciar testes de serviços.',
    ],
    defense: 'Segmentar redes internas com VLANs e limitar visibilidade lateral entre estações de trabalho e servidores.',
  },
  scan: {
    t: 'Varrimento de Portas e Serviços',
    level: 'Iniciante',
    p: 'Um mapeamento controlado revela quais portas TCP/UDP estão abertas e quais banners de serviço respondem no alvo de treino.',
    li: [
      'O comando nmap seguido do IP de laboratório lista as portas abertas.',
      'A flag -sV consulta os banners para identificar versões de software.',
      'Serviços desatualizados ou desnecessários aumentam a superfície de exposição.',
    ],
    defense: 'Fechar portas não utilizadas, desativar banners verbosos e manter serviços atualizados.',
  },
  osint_dns: {
    t: 'OSINT: DNS e Infraestrutura Pública',
    level: 'Iniciante',
    p: 'OSINT (Open Source Intelligence) analisa apenas informações publicamente acessíveis, como registros DNS, TXT, MX e servidores de nomes, sem tocar diretamente em sistemas privados.',
    li: [
      'Use dig ou nslookup para inspecionar registros A, MX e TXT de um domínio.',
      'Registros TXT frequentemente revelam provedores de e-mail, SPF e integrações SaaS.',
      'Mapear registros públicos ajuda empresas a descobrir subdomínios esquecidos.',
    ],
    defense: 'Auditar periodicamente zonas DNS, remover registros órfãos (prevenindo subdomain takeover) e configurar SPF/DMARC.',
  },
  osint_meta: {
    t: 'OSINT: WHOIS e Metadados Públicos',
    level: 'Intermediário',
    p: 'Documentos PDF, imagens publicadas e registros WHOIS muitas vezes contêm metadados como nomes de autores, softwares internos, datas e caminhos de servidor.',
    li: [
      'WHOIS consulta informações públicas de registro e contato técnico de um domínio.',
      'Exiftool inspeciona metadados embutidos em imagens e documentos públicos.',
      'Esses dados ajudam a avaliar o risco de exposição involuntária de informações internas.',
    ],
    defense: 'Remover metadados EXIF/XMP antes de publicar arquivos e ativar proteção de privacidade no WHOIS.',
  },
  osint_files: {
    t: 'OSINT: Arquivos Públicos e Superfície Web',
    level: 'Iniciante',
    p: 'Arquivos padrão da web como robots.txt e /.well-known/security.txt oferecem pistas legítimas sobre rotas existentes e políticas de divulgação responsável.',
    li: [
      'Consulte /robots.txt para verificar diretórios listados como não indexáveis.',
      'Verifique /.well-known/security.txt para localizar o canal oficial de contato de segurança.',
      'Nunca confie em robots.txt para esconder painéis administrativos — ele é público.',
    ],
    defense: 'Proteger rotas sensíveis com autenticação forte e controle de acesso no servidor, nunca apenas por ocultação.',
  },
  phishing: {
    t: 'Phishing e Engenharia Social',
    level: 'Iniciante',
    p: 'A técnica explora urgência psicológica e domínios parecidos (typosquatting) para induzir pessoas a revelar credenciais.',
    li: [
      'Verifique o domínio exato do remetente e dos links, letra por letra.',
      'Desconfie de prazos curtos e ameaças de bloqueio imediato.',
      'Valide solicitações sensíveis por um segundo canal oficial antes de agir.',
    ],
    defense: 'Treinamento contínuo, autenticação multifator resistente a phishing (FIDO2/WebAuthn) e DMARC em modo reject.',
  },
  bruteforce: {
    t: 'Força Bruta e Política de Senhas',
    level: 'Iniciante',
    p: 'Testes automatizados de senhas comuns só têm sucesso quando serviços permitem tentativas ilimitadas e aceitam senhas previsíveis.',
    li: [
      'Ferramentas de auditoria avaliam se contas aceitam senhas de dicionário.',
      'A ausência de bloqueio temporário por tentativas falhadas viabiliza o ataque.',
      'Audite sempre contas de serviço e acesso remoto SSH.',
    ],
    defense: 'Exigir chaves SSH em vez de senha, aplicar rate limiting / Fail2ban e habilitar MFA.',
  },
  sqli: {
    t: 'SQL Injection (Injeção SQL)',
    level: 'Intermediário',
    p: 'Ocorre quando entradas do usuário são concatenadas diretamente em instruções SQL, alterando a lógica original da consulta no banco de dados.',
    li: [
      'Identifique entradas que geram erros de sintaxe SQL ou alteram o retorno de autenticação.',
      'Compreenda como condições booleanas alteram a cláusula WHERE sem verificação adequada.',
      'Em auditorias, documente o parâmetro vulnerável e o trecho de consulta insegura.',
    ],
    defense: 'Utilizar exclusivamente consultas parametrizadas (Prepared Statements / Bind Parameters) e princípio do menor privilégio no banco.',
  },
  idor: {
    t: 'IDOR (Controlo de Acesso Quebrado)',
    level: 'Intermediário',
    p: 'Acontece quando a aplicação confia em um identificador enviado pelo cliente (como ?id=7) sem verificar no servidor se o usuário autenticado tem autorização sobre aquele recurso.',
    li: [
      'Observe IDs sequenciais em URLs, APIs REST e formulários.',
      'Verifique se a troca de identificador retorna dados pertencentes a outra conta.',
      'Testes de autorização devem validar tanto leitura quanto edição e exclusão.',
    ],
    defense: 'Aplicar verificação de posse/autorização no servidor em toda rota e preferir UUIDs aliados a políticas RLS.',
  },
  xss: {
    t: 'Cross-Site Scripting (XSS)',
    level: 'Intermediário',
    p: 'Surge quando a aplicação renderiza dados fornecidos pelo usuário no navegador sem codificação contextual, permitindo execução de scripts no contexto da página.',
    li: [
      'Verifique onde parâmetros de busca, perfil ou comentários são refletidos no HTML.',
      'Analise se caracteres especiais (<, >, ", \') são escapados antes da renderização.',
      'XSS pode comprometer sessões se cookies não estiverem protegidos.',
    ],
    defense: 'Realizar Output Encoding automático no framework, validar entradas, usar HttpOnly em cookies e configurar Content-Security-Policy (CSP).',
  },
  headers_cors: {
    t: 'Cabeçalhos de Segurança e CORS',
    level: 'Intermediário',
    p: 'Cabeçalhos HTTP mal configurados — como Access-Control-Allow-Origin permissivo ou ausência de CSP e HSTS — enfraquecem a proteção do navegador.',
    li: [
      'Use curl -I para inspecionar os cabeçalhos retornados por uma rota de API.',
      'Observe se origens arbitrárias são aceitas com credenciais habilitadas.',
      'Confirme presença de X-Content-Type-Options, CSP e Strict-Transport-Security.',
    ],
    defense: 'Definir lista restrita de origens confiáveis no CORS e aplicar cabeçalhos de segurança padrão em todas as respostas.',
  },
  jwt_audit: {
    t: 'Auditoria de Tokens JWT',
    level: 'Avançado',
    p: 'JSON Web Tokens transportam declarações assinadas entre cliente e servidor. Falhas ocorrem quando o servidor aceita algoritmos fracos ou não valida a assinatura corretamente.',
    li: [
      'Inspecione o cabeçalho (alg) e o payload decodificados em Base64URL.',
      'Nunca armazene segredos sensíveis no payload do JWT — ele é apenas codificado, não cifrado.',
      'Valide se o backend rejeita tokens com alg=none ou chaves fracas.',
    ],
    defense: 'Fixar algoritmos permitidos no servidor (ex: RS256/HS256 com chave forte), validar exp/iss/aud e rotacionar chaves.',
  },
  path_traversal: {
    t: 'Path Traversal e Leitura de Ficheiros',
    level: 'Avançado',
    p: 'Ocorre quando um parâmetro de nome de ficheiro é unido diretamente a um caminho do sistema operacional sem normalização, permitindo sair do diretório previsto.',
    li: [
      'Identifique endpoints de download ou visualização que recebem nomes de arquivos por query string.',
      'Verifique se o servidor valida o caminho canônico resolvido antes de abrir o arquivo.',
      'Analise mensagens de erro que exponham estrutura real de diretórios.',
    ],
    defense: 'Mapear IDs opacos para arquivos permitidos (allowlist) e validar que o caminho canônico inicia dentro do diretório base.',
  },
  hash: {
    t: 'Auditoria de Hashes e Armazenamento',
    level: 'Intermediário',
    p: 'Funções antigas como MD5 ou SHA-1 sem salt permitem que senhas comuns sejam identificadas em segundos por comparação com dicionários.',
    li: [
      'Verifique o comprimento e formato da hash para identificar algoritmos legados.',
      'Senhas curtas são vulneráveis mesmo após hashing rápido.',
      'Avalie a política de complexidade e o algoritmo usado pela aplicação.',
    ],
    defense: 'Substituir MD5/SHA-1 por Argon2id ou bcrypt com custo adequado e salt único por senha.',
  },
  audit_script: {
    t: 'Automação Defensiva em Python',
    level: 'Intermediário',
    p: 'Analistas de segurança escrevem scripts defensivos simples para automatizar verificações repetitivas de higiene: cabeçalhos HTTP, certificados e registros de erro.',
    li: [
      'Automatize validações de conformidade em vez de checar manualmente dezenas de endpoints.',
      'Mantenha scripts seguros com timeout definido, logs claros e tratamento de exceções.',
      'Gere relatórios objetivos indicando quais controles passaram ou falharam.',
    ],
    defense: 'Integrar scripts de auditoria defensiva em pipelines CI/CD para detectar regressões antes da publicação.',
  },
  privesc: {
    t: 'Escalada de Privilégios em Linux',
    level: 'Avançado',
    p: 'Após acesso inicial de baixo privilégio, configurações excessivas no sudoers ou scripts graváveis com permissão elevada permitem assumir controle administrativo.',
    li: [
      'Execute sudo -l para revisar comandos permitidos ao usuário atual.',
      'Verifique se entradas NOPASSWD apontam para scripts editáveis ou binários perigosos.',
      'Revise permissões SUID e serviços rodando como root sem necessidade.',
    ],
    defense: 'Aplicar o princípio do menor privilégio, evitar NOPASSWD amplo e restringir escrita em scripts administrativos.',
  },
  logs: {
    t: 'Análise de Registos (Blue Team)',
    level: 'Iniciante',
    p: 'A detecção de incidentes depende da leitura estruturada de logs de autenticação, web e firewall para correlacionar origens suspeitas.',
    li: [
      'Use cat, less e grep para isolar eventos de falha repetida.',
      'Observe picos de requisições vindos do mesmo IP em curtos intervalos.',
      'Correlacione horários entre logs de aplicação e de sistema.',
    ],
    defense: 'Centralizar logs em SIEM, configurar alertas automáticos de anomalia e proteger logs contra alteração.',
  },
  firewall: {
    t: 'Contenção e Bloqueio por Firewall',
    level: 'Iniciante',
    p: 'Após confirmar tráfego malicioso ou varredura abusiva em logs, a contenção inicial interrompe a origem antes da investigação aprofundada.',
    li: [
      'Consulte regras ativas com ufw status.',
      'Adicione regras específicas para bloquear o endereço de origem confirmado.',
      'Documente a justificativa e duração do bloqueio no registro de incidentes.',
    ],
    defense: 'Combinar firewall com proteção automatizada contra força bruta e revisão periódica de regras.',
  },
  perms: {
    t: 'Permissões de Ficheiros e Chaves',
    level: 'Iniciante',
    p: 'Chaves privadas, tokens e arquivos de ambiente expostos com leitura global comprometem todo o sistema caso qualquer conta local seja acessada.',
    li: [
      'Use ls -l para inspecionar bits rwx de dono, grupo e outros.',
      'Chaves privadas (.pem, id_rsa) exigem permissão 600 (-rw-------).',
      'Audite diretórios de configuração regularmente.',
    ],
    defense: 'Aplicar chmod 600 em segredos privados e armazenar credenciais fora do código-fonte em cofres seguros.',
  },
  incident_hardening: {
    t: 'Auditoria de Portas Ativas e Hardening',
    level: 'Avançado',
    p: 'Para fechar o ciclo ofensivo-defensivo, o analista verifica quais sockets estão escutando localmente e confirma se serviços internos não estão expostos à rede externa.',
    li: [
      'Use ss -tulpn para listar processos escutando em portas TCP/UDP.',
      'Serviços como bancos de dados (3306, 5432) devem escutar apenas em 127.0.0.1 quando locais.',
      'Confirme que serviços de contenção como fail2ban estão ativos.',
    ],
    defense: 'Bind exclusivo em loopback para bancos internos, firewall restritivo padrão-deny e verificação contínua de superfície.',
  },
} satisfies Record<string, LabGuide>;

export const LAB_CATEGORIES: LabCategory[] = [
  {
    id: 'fundamentos',
    nome: '1 · Fundamentos & Rede',
    subtitle: 'Comece do zero',
    ids: [0, 1, 14],
  },
  {
    id: 'osint',
    nome: '2 · OSINT (Fontes Abertas)',
    subtitle: 'Inteligência pública',
    ids: [12, 13],
  },
  {
    id: 'social',
    nome: '3 · Engenharia Social',
    subtitle: 'Fator humano',
    ids: [2],
  },
  {
    id: 'web_api',
    nome: '4 · Exploração Web & API',
    subtitle: 'Falhas em aplicações',
    ids: [4, 5, 6, 15, 16, 17],
  },
  {
    id: 'cred_post',
    nome: '5 · Credenciais, Scripts & Pós',
    subtitle: 'Acesso e auditoria',
    ids: [3, 7, 18, 8],
  },
  {
    id: 'defesa',
    nome: '6 · Blue Team & Defesa',
    subtitle: 'Deteção e hardening',
    ids: [9, 10, 11, 19],
  },
];

export const LAB_MISSIONS: LabMission[] = [
  // 0
  {
    id: 0,
    n: 'Descobrir o seu posto',
    track: '1 · Fundamentos & Rede',
    level: 'Iniciante',
    guia: 'recon',
    obj: 'Saber identificar a sua posição na rede antes de iniciar qualquer auditoria.',
    d: 'Descubra o endereço IP da sua máquina de treino.',
    h: 'Experimente ifconfig ou ip a.',
    accept: ['10.10.20.15'],
    quickCommands: ['ifconfig', 'ip a'],
    c: {
      ifconfig: 'eth0: inet 10.10.20.15  netmask 255.255.255.0',
      'ip a': '2: eth0: inet 10.10.20.15/24',
    },
  },
  // 1
  {
    id: 1,
    n: 'Mapear o alvo',
    track: '1 · Fundamentos & Rede',
    level: 'Iniciante',
    guia: 'scan',
    obj: 'Aprender a descobrir que serviços um sistema expõe usando o Nmap.',
    d: 'No servidor de treino 10.10.30.5, que porta serve páginas web?',
    h: 'Execute nmap -sV 10.10.30.5 e observe a porta HTTP.',
    accept: ['80'],
    quickCommands: ['nmap 10.10.30.5', 'nmap -sV 10.10.30.5'],
    c: {
      'nmap 10.10.30.5':
        'PORT     STATE SERVICE\n22/tcp   open  ssh\n80/tcp   open  http\n3306/tcp open  mysql',
      'nmap -sv 10.10.30.5':
        'PORT     STATE SERVICE VERSION\n22/tcp   open  ssh    OpenSSH 8.9\n80/tcp   open  http   Apache httpd 2.4\n3306/tcp open  mysql  MySQL 8.0',
    },
  },
  // 2
  {
    id: 2,
    n: 'Reconhecer um phishing',
    track: '3 · Engenharia Social',
    level: 'Iniciante',
    guia: 'phishing',
    obj: 'Identificar um e-mail de engenharia social antes de clicar em qualquer link.',
    d: 'Leia email.txt: "Assunto: Ação urgente — a sua conta Solvex será bloqueada. Confirme a senha em solvex-suporte-ao.com/login nas próximas 2 horas." Escreva responder phishing ou responder legitimo.',
    h: 'O domínio solvex-suporte-ao.com não é o domínio oficial e a urgência artificial é típica de phishing.',
    accept: ['phishing'],
    quickCommands: ['cat email.txt'],
    c: {
      'cat email.txt':
        'Assunto: Ação urgente - a sua conta Solvex será bloqueada.\nConfirme a senha em solvex-suporte-ao.com/login nas próximas 2 horas.',
    },
  },
  // 3
  {
    id: 3,
    n: 'Força bruta de login',
    track: '5 · Credenciais, Scripts & Pós',
    level: 'Iniciante',
    guia: 'bruteforce',
    obj: 'Perceber o risco de senhas fracas e logins sem limite de tentativas.',
    d: 'Audite a conta admin no servidor de treino 10.10.30.5 por SSH com uma wordlist. Qual senha foi identificada?',
    h: 'hydra -l admin -P wordlist.txt 10.10.30.5 ssh',
    accept: ['admin123'],
    quickCommands: ['hydra -l admin -P wordlist.txt 10.10.30.5 ssh'],
    c: {
      'hydra -l admin -P wordlist.txt 10.10.30.5 ssh':
        'Tentando senhas da wordlist...\n[22][ssh] host: 10.10.30.5   login: admin   password: admin123',
    },
  },
  // 4
  {
    id: 4,
    n: 'Contornar um login (SQL injection)',
    track: '4 · Exploração Web & API',
    level: 'Intermediário',
    guia: 'sqli',
    obj: 'Entender como uma consulta SQL mal construída altera a lógica de autenticação.',
    d: 'O formulário de /login do alvo concatena o campo utilizador diretamente no SQL. Qual entrada de teste fecha a aspa e torna a condição sempre verdadeira?',
    h: 'Uma aspa fecha o texto esperado; "or 1=1" torna a condição verdadeira; "--" comenta o resto da consulta.',
    accept: ["'or1=1--", "'or'1'='1", "'or'1'='1'--", "'or1=1#"],
    quickCommands: ['curl 10.10.30.5/login'],
    c: {
      'curl 10.10.30.5/login':
        'Formulário espera: utilizador e senha\nConsulta do servidor: SELECT * FROM users WHERE user=(utilizador) AND pass=(senha)',
    },
  },
  // 5
  {
    id: 5,
    n: 'Aceder a dados de outro utilizador (IDOR)',
    track: '4 · Exploração Web & API',
    level: 'Intermediário',
    guia: 'idor',
    obj: 'Perceber como um controlo de acesso quebrado expõe registros sem autorização.',
    d: 'O seu perfil aparece em /perfil?id=7. Consulte outros IDs no servidor de treino e descubra o ID do administrador.',
    h: 'Teste IDs pequenos como curl 10.10.30.5/perfil?id=1.',
    accept: ['1'],
    quickCommands: ['curl 10.10.30.5/perfil?id=7', 'curl 10.10.30.5/perfil?id=1'],
    c: {
      'curl 10.10.30.5/perfil?id=7': 'Perfil de: você (id 7)',
      'curl 10.10.30.5/perfil?id=1':
        'Perfil de: admin (id 1) - email: admin@solvex.ao - cartão: termina em 4471',
    },
  },
  // 6
  {
    id: 6,
    n: 'Encontrar um XSS',
    track: '4 · Exploração Web & API',
    level: 'Intermediário',
    guia: 'xss',
    obj: 'Perceber como um campo sem sanitização reflete scripts na página.',
    d: 'O campo de busca da loja de treino reflete o termo pesquisado sem escapar HTML. Escreva o teste clássico com alert(1) para comprovar a falha.',
    h: 'O teste clássico envolve uma tag de script executando alert(1).',
    accept: ['<script>alert(1)</script>'],
    quickCommands: ["curl '10.10.30.5/busca?q=teste'"],
    c: {
      "curl '10.10.30.5/busca?q=teste'": '<div>Resultados para: teste</div>',
    },
  },
  // 7
  {
    id: 7,
    n: 'Quebrar uma hash',
    track: '5 · Credenciais, Scripts & Pós',
    level: 'Intermediário',
    guia: 'hash',
    obj: 'Compreender porque hashes rápidas sem salt e senhas comuns são vulneráveis.',
    d: 'Você analisou um vazamento de treino com a hash MD5: 25d55ad283aa400af464c76d713c07ad. Qual é a senha correspondente?',
    h: 'Use hashcat hash.txt ou john hash.txt no terminal simulado.',
    accept: ['12345678'],
    quickCommands: ['cat hash.txt', 'hashcat hash.txt', 'john hash.txt'],
    c: {
      'cat hash.txt': '25d55ad283aa400af464c76d713c07ad',
      'hashcat hash.txt':
        'Carregando wordlist rockyou.txt...\n25d55ad283aa400af464c76d713c07ad:12345678',
      'john hash.txt':
        'Carregando wordlist rockyou.txt...\n25d55ad283aa400af464c76d713c07ad:12345678',
    },
  },
  // 8
  {
    id: 8,
    n: 'Escalar privilégios',
    track: '5 · Credenciais, Scripts & Pós',
    level: 'Avançado',
    guia: 'privesc',
    obj: 'Identificar configurações indevidas de sudo que permitem elevação de privilégio.',
    d: 'Você está conectado como aluno. Qual caminho de script este utilizador pode executar como root sem senha?',
    h: 'Execute sudo -l para listar permissões delegadas ao utilizador.',
    accept: ['/usr/bin/backup.sh'],
    quickCommands: ['whoami', 'sudo -l'],
    c: {
      whoami: 'aluno',
      'sudo -l':
        'User aluno may run the following commands:\n    (root) NOPASSWD: /usr/bin/backup.sh',
    },
  },
  // 9
  {
    id: 9,
    n: 'Detetar o ataque nos registos',
    track: '6 · Blue Team & Defesa',
    level: 'Iniciante',
    guia: 'logs',
    obj: 'Localizar a origem de tentativas de invasão em arquivos de log.',
    d: 'Analise auth.log para identificar qual IP realizou múltiplas tentativas de login falhadas.',
    h: 'Use grep failed auth.log ou cat auth.log.',
    accept: ['10.10.30.99'],
    quickCommands: ['ls', 'cat auth.log', 'grep failed auth.log'],
    c: {
      ls: 'auth.log',
      'cat auth.log':
        '10:01 Accepted password for ana from 10.10.20.11\n10:02 Failed password for root from 10.10.30.99\n10:02 Failed password for root from 10.10.30.99\n10:03 Failed password for admin from 10.10.30.99',
      'grep failed auth.log':
        '10:02 Failed password for root from 10.10.30.99\n10:02 Failed password for root from 10.10.30.99\n10:03 Failed password for admin from 10.10.30.99',
    },
  },
  // 10
  {
    id: 10,
    n: 'Bloquear o atacante',
    track: '6 · Blue Team & Defesa',
    level: 'Iniciante',
    guia: 'firewall',
    obj: 'Aplicar contenção imediata por firewall após confirmar IP malicioso.',
    d: 'O IP 10.10.30.99 foi confirmado nos registos. Adicione a regra no UFW para bloqueá-lo.',
    h: 'ufw deny from 10.10.30.99',
    win: {
      cmd: 'ufw deny from 10.10.30.99',
      out: 'Regra adicionada: deny from 10.10.30.99',
    },
    quickCommands: ['ufw status'],
    c: {
      'ufw status': 'Status: active\nNenhuma regra para 10.10.30.99 ainda',
    },
  },
  // 11
  {
    id: 11,
    n: 'Proteger um ficheiro',
    track: '6 · Blue Team & Defesa',
    level: 'Iniciante',
    guia: 'perms',
    obj: 'Corrigir permissões excessivas em chaves privadas no Linux.',
    d: 'O arquivo chave.pem permite leitura por todos os utilizadores. Ajuste a permissão para que apenas o dono possa ler e escrever.',
    h: 'Consulte ls -l; chmod 600 chave.pem restringe leitura e escrita ao proprietário.',
    win: {
      cmd: 'chmod 600 chave.pem',
      out: 'Permissões agora: -rw------- 1 aluno aluno 1679 chave.pem',
    },
    quickCommands: ['ls', 'ls -l'],
    c: {
      ls: 'chave.pem',
      'ls -l': '-rw-r--r-- 1 aluno aluno 1679 chave.pem',
    },
  },
  // 12 (OSINT Track entry)
  {
    id: 12,
    n: 'OSINT: Mapear DNS e registros TXT',
    track: '2 · OSINT (Fontes Abertas)',
    level: 'Iniciante',
    guia: 'osint_dns',
    obj: 'Aprender a coletar informações públicas de DNS sem enviar tráfego intrusivo ao alvo.',
    d: 'Consulte os registros DNS do domínio fictício treino-solvex.local. Qual subdomínio interno foi exposto por acidente nos registros públicos?',
    h: 'Use dig treino-solvex.local any ou nslookup -type=txt treino-solvex.local.',
    accept: ['staging-api.treino-solvex.local'],
    quickCommands: [
      'dig treino-solvex.local any',
      'nslookup -type=txt treino-solvex.local',
    ],
    c: {
      'dig treino-solvex.local any':
        ';; ANSWER SECTION:\ntreino-solvex.local.     300 IN A     10.10.30.5\ntreino-solvex.local.     300 IN MX    10 mail.treino-solvex.local.\ntreino-solvex.local.     300 IN TXT   "v=spf1 include:mail.treino-solvex.local ~all"\ntreino-solvex.local.     300 IN TXT   "dev-host=staging-api.treino-solvex.local"',
      'nslookup -type=txt treino-solvex.local':
        'treino-solvex.local text = "v=spf1 include:mail.treino-solvex.local ~all"\ntreino-solvex.local text = "dev-host=staging-api.treino-solvex.local"',
    },
  },
  // 13
  {
    id: 13,
    n: 'OSINT: WHOIS e Metadados de Arquivo',
    track: '2 · OSINT (Fontes Abertas)',
    level: 'Intermediário',
    guia: 'osint_meta',
    obj: 'Descobrir informações vazadas involuntariamente em metadados de documentos públicos.',
    d: 'Um PDF público (relatorio.pdf) foi baixado do portal de treino. Analise os metadados e descubra qual nome de usuário interno gerou o documento.',
    h: 'Execute exiftool relatorio.pdf ou whois treino-solvex.local.',
    accept: ['carlos.sec'],
    quickCommands: ['ls', 'whois treino-solvex.local', 'exiftool relatorio.pdf'],
    c: {
      ls: 'relatorio.pdf',
      'whois treino-solvex.local':
        'Domain Name: TREINO-SOLVEX.LOCAL\nRegistrar: LabNIC\nTech Contact Email: secops@treino-solvex.local',
      'exiftool relatorio.pdf':
        'File Name      : relatorio.pdf\nCreator Tool   : LibreOffice 7.5\nAuthor         : carlos.sec\nInternal Path  : /home/carlos.sec/docs/r1.odt',
    },
  },
  // 14
  {
    id: 14,
    n: 'Auditar robots.txt e Cabeçalhos',
    track: '1 · Fundamentos & Rede',
    level: 'Iniciante',
    guia: 'osint_files',
    obj: 'Identificar rotas administrativas expostas em arquivos públicos de indexação.',
    d: 'Consulte o arquivo robots.txt do servidor 10.10.30.5. Qual diretório oculto dos buscadores foi listado lá?',
    h: 'Execute curl 10.10.30.5/robots.txt.',
    accept: ['/painel-backup-interno'],
    quickCommands: ['curl 10.10.30.5/robots.txt', 'curl 10.10.30.5/.well-known/security.txt'],
    c: {
      'curl 10.10.30.5/robots.txt':
        'User-agent: *\nDisallow: /painel-backup-interno\nDisallow: /tmp-logs',
      'curl 10.10.30.5/.well-known/security.txt':
        'Contact: mailto:security@treino-solvex.local\nPolicy: https://treino-solvex.local/etica',
    },
  },
  // 15
  {
    id: 15,
    n: 'Auditar Política CORS Insegura',
    track: '4 · Exploração Web & API',
    level: 'Intermediário',
    guia: 'headers_cors',
    obj: 'Identificar configurações permissivas de CORS que permitem leitura cross-origin indevida.',
    d: 'Inspecione os cabeçalhos HTTP de 10.10.30.5/api/dados. Qual valor no cabeçalho Access-Control-Allow-Origin combinada com Allow-Credentials: true indica falha crítica?',
    h: 'Execute curl -I 10.10.30.5/api/dados e observe o valor retornado em Access-Control-Allow-Origin.',
    accept: ['*'],
    quickCommands: ['curl -I 10.10.30.5/api/dados'],
    c: {
      'curl -i 10.10.30.5/api/dados':
        'HTTP/1.1 200 OK\nContent-Type: application/json\nAccess-Control-Allow-Origin: *\nAccess-Control-Allow-Credentials: true\nX-Frame-Options: MISSING',
    },
  },
  // 16
  {
    id: 16,
    n: 'Inspecionar Token JWT Exposto',
    track: '4 · Exploração Web & API',
    level: 'Avançado',
    guia: 'jwt_audit',
    obj: 'Aprender a decodificar tokens JWT e reconhecer riscos de algoritmo não verificado.',
    d: 'Um token de sessão de treino foi capturado em token.jwt. Decodifique-o para descobrir qual algoritmo inseguro está definido no cabeçalho.',
    h: 'Use cat token.jwt e depois jwt-decode token.jwt.',
    accept: ['none'],
    quickCommands: ['cat token.jwt', 'jwt-decode token.jwt'],
    c: {
      'cat token.jwt': 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJ1c2VyIjoiYWRtaW4iLCJyb2xlIjoiYWRtaW4ifQ.',
      'jwt-decode token.jwt':
        'HEADER : {"alg": "none", "typ": "JWT"}\nPAYLOAD: {"user": "admin", "role": "admin"}\nALERTA : Assinatura ausente (alg=none aceito sem validação!).',
    },
  },
  // 17
  {
    id: 17,
    n: 'Path Traversal em Download',
    track: '4 · Exploração Web & API',
    level: 'Avançado',
    guia: 'path_traversal',
    obj: 'Compreender como a falta de normalização de caminhos expõe arquivos do sistema.',
    d: 'O endpoint /download?file=manual.pdf não valida ".." no nome do arquivo. Consulte o arquivo /etc/passwd simulado e informe qual usuário de serviço aparece na última linha.',
    h: 'Teste curl "10.10.30.5/download?file=../../etc/passwd".',
    accept: ['solvex_app'],
    quickCommands: [
      'curl 10.10.30.5/download?file=manual.pdf',
      'curl 10.10.30.5/download?file=../../etc/passwd',
    ],
    c: {
      'curl 10.10.30.5/download?file=manual.pdf': '[PDF 24KB] Manual do Usuário Solvex',
      'curl 10.10.30.5/download?file=../../etc/passwd':
        'root:x:0:0:root:/root:/bin/bash\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nsolvex_app:x:1001:1001::/home/solvex_app:/bin/bash',
    },
  },
  // 18
  {
    id: 18,
    n: 'Executar Script de Auditoria Python',
    track: '5 · Credenciais, Scripts & Pós',
    level: 'Intermediário',
    guia: 'audit_script',
    obj: 'Aprender a rodar scripts defensivos de auditoria para validar cabeçalhos de segurança automaticamente.',
    d: 'Inspecione o script audit_headers.py e execute-o no terminal para descobrir qual cabeçalho obrigatório de proteção XSS/CSP está ausente no alvo.',
    h: 'Use cat audit_headers.py e depois python3 audit_headers.py.',
    accept: ['content-security-policy', 'csp'],
    quickCommands: ['cat audit_headers.py', 'python3 audit_headers.py'],
    c: {
      'cat audit_headers.py':
        'import http_check\nheaders = http_check.get_headers("10.10.30.5")\nfor h in ["Strict-Transport-Security", "Content-Security-Policy", "X-Content-Type-Options"]:\n    print(h, "OK" if h in headers else "AUSENTE")',
      'python3 audit_headers.py':
        '[AUDIT] Analisando 10.10.30.5...\nStrict-Transport-Security : OK\nContent-Security-Policy   : AUSENTE\nX-Content-Type-Options    : OK',
    },
  },
  // 19
  {
    id: 19,
    n: 'Hardening: Auditar Portas Locais',
    track: '6 · Blue Team & Defesa',
    level: 'Avançado',
    guia: 'incident_hardening',
    obj: 'Verificar sockets expostos em todas as interfaces (0.0.0.0) que deveriam estar restritos ao loopback.',
    d: 'Execute ss -tulpn para auditar os serviços locais. Qual porta de banco de dados está exposta publicamente em 0.0.0.0 em vez de 127.0.0.1?',
    h: 'Execute ss -tulpn e verifique qual serviço escuta em 0.0.0.0.',
    accept: ['3306'],
    quickCommands: ['ss -tulpn', 'fail2ban-client status'],
    c: {
      'ss -tulpn':
        'Netid State  Local Address:Port   Process\ntcp   LISTEN 127.0.0.1:5432       postgres\ntcp   LISTEN 0.0.0.0:3306         mysqld\ntcp   LISTEN 0.0.0.0:80           apache2',
      'fail2ban-client status': 'Status: active\nJail list: sshd',
    },
  },
];

export const VULNERABILITY_CATALOG: VulnCatalogItem[] = [
  {
    id: 'a01-idor',
    code: 'OWASP A01',
    name: 'Broken Access Control / IDOR',
    category: 'Autenticação & Acesso',
    severity: 'Crítica',
    summary:
      'A aplicação expõe registros de outros usuários ao alterar um identificador numérico ou chave na requisição sem validar a posse no servidor.',
    howToIdentify:
      'Compare respostas de endpoints como /api/perfil?id=7 alterando para id=1 usando a mesma sessão autenticada.',
    mitigation:
      'Validar sempre `owner_uid == auth.uid()` no backend/RLS, rejeitar acessos não autorizados com HTTP 403 e evitar IDs previsíveis.',
    keywords: ['idor', 'acesso', 'autorizacao', 'perfil', 'api', 'owasp a01'],
  },
  {
    id: 'a03-sqli',
    code: 'OWASP A03',
    name: 'SQL Injection (SQLi)',
    category: 'Web & API',
    severity: 'Crítica',
    summary:
      'Concatenação direta de entrada do usuário em consultas SQL permite manipular a estrutura lógica da query, vazar tabelas ou contornar login.',
    howToIdentify:
      'Observe consultas montadas por string templating ou erros de banco retornados ao enviar apóstrofos em formulários.',
    mitigation:
      'Usar exclusivamente queries parametrizadas (Prepared Statements), ORMs tipados e menor privilégio na conta do banco.',
    keywords: ['sql', 'sqli', 'injection', 'banco', 'login', 'query'],
  },
  {
    id: 'a03-xss',
    code: 'OWASP A03',
    name: 'Cross-Site Scripting (XSS)',
    category: 'Web & API',
    severity: 'Alta',
    summary:
      'Inserção de marcação ou script não sanitizado no DOM permite execução de código no navegador da vítima.',
    howToIdentify:
      'Verifique campos de pesquisa, comentários e perfis que devolvem texto do usuário diretamente no HTML sem escaping.',
    mitigation:
      'Aplicar escaping automático contextual (React/DOMPurify), usar cookies HttpOnly e configurar Content-Security-Policy (CSP).',
    keywords: ['xss', 'script', 'dom', 'html', 'csp', 'sanitizacao'],
  },
  {
    id: 'osint-exposure',
    code: 'OSINT / RECON',
    name: 'Vazamento por DNS, Metadados & Arquivos Públicos',
    category: 'OSINT & Exposição',
    severity: 'Média',
    summary:
      'Registros DNS TXT esquecidos, arquivos robots.txt revelando rotas internas e metadados EXIF em PDFs expõem arquitetura e usuários internos.',
    howToIdentify:
      'Consulte DNS (dig/nslookup), WHOIS, arquivos /.well-known e metadados de documentos públicos da organização.',
    mitigation:
      'Remover metadados antes da publicação, limpar registros DNS órfãos e proteger painéis administrativos por autenticação real.',
    keywords: ['osint', 'dns', 'whois', 'exif', 'metadados', 'robots.txt', 'subdominio'],
  },
  {
    id: 'a05-cors',
    code: 'OWASP A05',
    name: 'CORS Permissivo e Cabeçalhos Ausentes',
    category: 'Web & API',
    severity: 'Alta',
    summary:
      'Aceitar qualquer origem (`*` ou reflexão cega de Origin) com credenciais habilita sites externos a consultar APIs autenticadas.',
    howToIdentify:
      'Audite respostas HTTP com curl -I verificando Access-Control-Allow-Origin, CSP, HSTS e X-Frame-Options.',
    mitigation:
      'Restringir origens CORS a domínios explícitos confiáveis e configurar cabeçalhos defensivos padrão no gateway.',
    keywords: ['cors', 'headers', 'cabecalhos', 'csp', 'hsts', 'api'],
  },
  {
    id: 'a07-jwt',
    code: 'OWASP A07',
    name: 'Falha de Validação de Token JWT',
    category: 'Autenticação & Acesso',
    severity: 'Crítica',
    summary:
      'Servidores que aceitam algoritmo `none` ou chaves secretas fracas permitem falsificação de identidade e escalação de função.',
    howToIdentify:
      'Inspecione cabeçalhos `alg` e claims no token JWT e verifique se o servidor valida assinatura e expiração (`exp`).',
    mitigation:
      'Fixar algoritmo assimétrico/simétrico seguro no código de verificação, rejeitar `alg=none` e validar `exp`, `iss` e `aud`.',
    keywords: ['jwt', 'token', 'alg none', 'sessao', 'autenticacao'],
  },
  {
    id: 'a01-traversal',
    code: 'OWASP A01',
    name: 'Path Traversal (Travessia de Diretórios)',
    category: 'Web & API',
    severity: 'Alta',
    summary:
      'Concatenação de caminhos de arquivo enviados pelo usuário permite ler configurações sensíveis fora da pasta pública.',
    howToIdentify:
      'Endpoints de download ou templates que recebem nomes de arquivo via query string sem validação de diretório base.',
    mitigation:
      'Usar IDs mapeados no servidor (allowlist) e validar que `path.resolve()` permanece dentro da pasta permitida.',
    keywords: ['path traversal', 'lfi', 'arquivos', 'download', 'diretorio'],
  },
  {
    id: 'a02-hashes',
    code: 'OWASP A02',
    name: 'Armazenamento Fraco de Senhas (MD5 / SHA1)',
    category: 'Autenticação & Acesso',
    severity: 'Alta',
    summary:
      'Hashes rápidos sem salt permitem descoberta acelerada de senhas comuns através de dicionários e tabelas pré-computadas.',
    howToIdentify:
      'Audite o esquema de armazenamento de credenciais para verificar uso de MD5, SHA-1 ou texto claro.',
    mitigation:
      'Migrar para Argon2id ou bcrypt com salt aleatório exclusivo e custo computacional adequado.',
    keywords: ['hash', 'md5', 'bcrypt', 'argon2', 'senha', 'criptografia'],
  },
  {
    id: 'linux-privesc',
    code: 'HARDENING',
    name: 'Permissões Indevidas, Sudoers & Bind Público',
    category: 'Infraestrutura & Linux',
    severity: 'Crítica',
    summary:
      'Chaves privadas com leitura global, regras sudoers NOPASSWD para scripts e bancos escutando em 0.0.0.0 ampliam o impacto de qualquer incidente.',
    howToIdentify:
      'Revise permissões com `ls -l`, privilégios com `sudo -l` e portas abertas com `ss -tulpn`.',
    mitigation:
      'Aplicar `chmod 600` em chaves, remover NOPASSWD desnecessário e restringir bancos internos para `127.0.0.1` + firewall.',
    keywords: ['linux', 'sudo', 'chmod', 'privesc', 'firewall', 'portas', 'ss'],
  },
];
