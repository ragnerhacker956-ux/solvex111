# Solvex Cybersecurity

Rede social técnica em português para hackers éticos, pentesters, AppSec e programadores.

## Stack de Produção

- **Frontend:** React 19, Vite, React Router, Bootstrap 5 + tema escuro Solvex
- **Backend/Auth/Storage:** Supabase (PostgreSQL + RLS + RPC + Storage `solvex-media` + Realtime)
- **Servidor Web:** Node.js + Express (`server.ts`) servindo o build SPA (`dist/client`) na porta `3000` (ou `PORT`)

## Checklist para Hospedagem

1. **Banco de Dados e Storage (Supabase):**
   - Crie um projeto no Supabase.
   - Abra o **SQL Editor** e execute o arquivo completo `supabase/schema.sql`.
   - Ele cria todas as tabelas, funções RPC, políticas de segurança RLS, índices e o bucket público `solvex-media`.

2. **Autenticação (Supabase Auth):**
   - Em **Authentication → URL Configuration**, defina `Site URL` com o domínio oficial da plataforma (ex.: `https://sua-comunidade.com`).
   - Em **Redirect URLs**, adicione `https://sua-comunidade.com/home` (e `http://localhost:3000/home` para testes locais).
   - Opcional: habilite **Google Provider** se quiser login social além de e-mail/senha.

3. **Variáveis de Ambiente no Host:**
   - `SUPABASE_URL`: Project URL do Supabase
   - `SUPABASE_PUBLISHABLE_KEY`: Publishable / anon key do Supabase
   - `SITE_NAME`: `Solvex Cybersecurity` (opcional)
   - `PORT`: `3000` (ou a porta fornecida pelo provedor)

4. **Build e Execução:**
   ```bash
   npm install
   npm run build
   npm start
   ```

5. **Primeiro Administrador:**
   - Crie sua conta normalmente pela plataforma e conclua o onboarding.
   - No Supabase SQL Editor, promova seu usuário para admin:
     ```sql
     UPDATE public.users SET type = 'admin' WHERE username = 'seu_username';
     ```
