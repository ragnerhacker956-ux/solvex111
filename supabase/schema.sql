-- ============================================================================
-- Solvex Cybersecurity · Script Completo para o Supabase SQL Editor
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em "Run".
-- ============================================================================

-- 1. TABELAS PRINCIPAIS
CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL DEFAULT '',
  birthdate TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  fullname TEXT NOT NULL,
  specialty TEXT NOT NULL DEFAULT 'Pesquisador de Segurança',
  gender TEXT NOT NULL DEFAULT 'other',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public',
  xp INTEGER NOT NULL DEFAULT 0,
  auth_provider TEXT NOT NULL DEFAULT 'supabase',
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  moderation_note TEXT NOT NULL DEFAULT '',
  last_activity TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS moderation_note TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.moderation_logs (
  id SERIAL PRIMARY KEY,
  actor_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  target_label TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.xp_events (
  id SERIAL PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  action TEXT NOT NULL,
  points INTEGER NOT NULL,
  label TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.site_settings (
  id TEXT PRIMARY KEY,
  site_name TEXT NOT NULL DEFAULT 'Solvex Cybersecurity',
  language TEXT NOT NULL DEFAULT 'pt-BR',
  site_version TEXT NOT NULL DEFAULT '1.0',
  owner_email TEXT NOT NULL DEFAULT 'ragnerhacker956@gmail.com',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.site_settings (id, site_name, language, site_version, owner_email)
VALUES ('main', 'Solvex Cybersecurity', 'pt-BR', '1.0', 'ragnerhacker956@gmail.com')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.posts (
  id SERIAL PRIMARY KEY,
  author_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  owner_uid TEXT NOT NULL,
  wall_type TEXT NOT NULL DEFAULT 'user',
  category TEXT NOT NULL DEFAULT 'Geral',
  text TEXT NOT NULL DEFAULT '',
  code_snippet TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  tagged_uids JSONB NOT NULL DEFAULT '[]'::jsonb,
  access INTEGER NOT NULL DEFAULT 2,
  likes_count INTEGER NOT NULL DEFAULT 0,
  comments_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.post_comments (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  parent_comment_id INTEGER REFERENCES public.post_comments(id) ON DELETE CASCADE,
  author_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.post_comments ADD COLUMN IF NOT EXISTS parent_comment_id INTEGER REFERENCES public.post_comments(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS public.comment_reactions (
  id SERIAL PRIMARY KEY,
  comment_id INTEGER NOT NULL REFERENCES public.post_comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  subtype TEXT NOT NULL DEFAULT 'like',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.post_reactions (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  subtype TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.friend_requests (
  id SERIAL PRIMARY KEY,
  from_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  to_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (from_uid, to_uid)
);

CREATE TABLE IF NOT EXISTS public.friends (
  id SERIAL PRIMARY KEY,
  user_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  friend_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_uid, friend_uid)
);

CREATE TABLE IF NOT EXISTS public.groups (
  id SERIAL PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  privacy INTEGER NOT NULL DEFAULT 3,
  who_can_message TEXT NOT NULL DEFAULT 'all',
  cover_url TEXT NOT NULL DEFAULT '',
  members_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_members (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, uid)
);

CREATE TABLE IF NOT EXISTS public.group_invites (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  invited_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  invited_by_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, invited_uid)
);

CREATE TABLE IF NOT EXISTS public.group_messages (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  author_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_polls (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  creator_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  question TEXT NOT NULL,
  options JSONB NOT NULL,
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_poll_votes (
  id SERIAL PRIMARY KEY,
  poll_id INTEGER NOT NULL REFERENCES public.group_polls(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  option_index INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (poll_id, uid)
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id TEXT PRIMARY KEY,
  participant_a TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  participant_b TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  last_message TEXT NOT NULL DEFAULT '',
  last_sender_uid TEXT NOT NULL,
  unread_by_a INTEGER NOT NULL DEFAULT 0,
  unread_by_b INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.direct_messages (
  id SERIAL PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  from_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  to_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  text TEXT NOT NULL,
  viewed BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.direct_messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.expired_media_queue (
  id SERIAL PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expired_media_queue_owner ON public.expired_media_queue (owner_uid, id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id SERIAL PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  actor_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  text TEXT NOT NULL,
  url TEXT NOT NULL,
  viewed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.training_environments (
  id SERIAL PRIMARY KEY,
  instructor_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  cover_url TEXT NOT NULL DEFAULT '',
  estimated_minutes INTEGER NOT NULL DEFAULT 60,
  visibility TEXT NOT NULL DEFAULT 'published',
  lessons_count INTEGER NOT NULL DEFAULT 0,
  students_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.training_lessons (
  id SERIAL PRIMARY KEY,
  env_id INTEGER NOT NULL REFERENCES public.training_environments(id) ON DELETE CASCADE,
  instructor_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 1,
  module_name TEXT NOT NULL DEFAULT 'Módulo 1',
  title TEXT NOT NULL,
  lesson_type TEXT NOT NULL DEFAULT 'theory',
  content TEXT NOT NULL,
  code_lab TEXT NOT NULL DEFAULT '',
  resource_url TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  challenge_prompt TEXT NOT NULL DEFAULT '',
  challenge_answer TEXT NOT NULL DEFAULT '',
  xp_reward INTEGER NOT NULL DEFAULT 15,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.training_enrollments (
  id SERIAL PRIMARY KEY,
  env_id INTEGER NOT NULL REFERENCES public.training_environments(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  completed_lesson_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_count INTEGER NOT NULL DEFAULT 0,
  progress_pct INTEGER NOT NULL DEFAULT 0,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (env_id, uid)
);

CREATE TABLE IF NOT EXISTS public.reports (
  id SERIAL PRIMARY KEY,
  reporter_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  target_type TEXT NOT NULL DEFAULT 'post',
  target_id TEXT NOT NULL,
  target_uid TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  resolution_note TEXT NOT NULL DEFAULT '',
  resolved_by_uid TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created ON public.reports (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.group_bans (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  banned_by_uid TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, uid)
);

CREATE TABLE IF NOT EXISTS public.site_access_logs (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  access_date DATE NOT NULL DEFAULT CURRENT_DATE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  hit_count INTEGER NOT NULL DEFAULT 1,
  UNIQUE (uid, access_date)
);

CREATE INDEX IF NOT EXISTS idx_site_access_logs_date ON public.site_access_logs (access_date DESC, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS public.ide_projects (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  files JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_file TEXT NOT NULL DEFAULT 'index.html',
  open_tabs JSONB NOT NULL DEFAULT '[]'::jsonb,
  visibility TEXT NOT NULL DEFAULT 'private',
  allow_collab_edit BOOLEAN NOT NULL DEFAULT FALSE,
  post_id INTEGER REFERENCES public.posts(id) ON DELETE SET NULL,
  last_edited_by_uid TEXT DEFAULT '',
  last_edited_by_name TEXT DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS project_id TEXT;
ALTER TABLE public.ide_projects ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE public.ide_projects ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private';
ALTER TABLE public.ide_projects ADD COLUMN IF NOT EXISTS allow_collab_edit BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.ide_projects ADD COLUMN IF NOT EXISTS post_id INTEGER REFERENCES public.posts(id) ON DELETE SET NULL;
ALTER TABLE public.ide_projects ADD COLUMN IF NOT EXISTS last_edited_by_uid TEXT DEFAULT '';
ALTER TABLE public.ide_projects ADD COLUMN IF NOT EXISTS last_edited_by_name TEXT DEFAULT '';
ALTER TABLE public.ide_projects ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_ide_projects_uid_updated ON public.ide_projects (uid, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ide_projects_visibility_updated ON public.ide_projects (visibility, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_project_id ON public.posts (project_id) WHERE project_id IS NOT NULL;

-- 2. FUNÇÕES AUXILIARES E SEGURANÇA (RLS)
CREATE OR REPLACE FUNCTION public.is_solvex_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    LOWER(COALESCE(auth.jwt() ->> 'email', '')) IN ('ragnerhacker956@gmail.com', 'biscato310@gmail.com')
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.uid = auth.uid()::text
        AND u.is_admin = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.is_group_member(gid INTEGER)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = gid
      AND gm.uid = auth.uid()::text
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_admin(gid INTEGER)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = gid
      AND gm.uid = auth.uid()::text
      AND gm.role IN ('owner', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.check_username_available(p_username TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    LOWER(TRIM(COALESCE(p_username, ''))) ~ '^[a-z0-9_-]{3,32}$'
    AND NOT EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.username_lower = LOWER(TRIM(p_username))
    );
$$;

GRANT EXECUTE ON FUNCTION public.check_username_available(TEXT) TO anon, authenticated;

-- 3. FUNÇÕES RPC ATÔMICAS
CREATE OR REPLACE FUNCTION public.award_xp(
  p_target_uid TEXT,
  p_action TEXT,
  p_points INTEGER,
  p_label TEXT,
  p_ref_id TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_key TEXT;
  v_inserted INTEGER;
  v_capped_points INTEGER;
  v_daily_limit INTEGER := NULL;
  v_daily_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  IF p_target_uid <> auth.uid()::text AND NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Sem permissão para conceder XP a outro usuário.';
  END IF;

  IF p_points <= 0 THEN
    RETURN FALSE;
  END IF;

  -- Regras anti-farm e limites rigorosos por tipo de atividade
  v_capped_points := CASE p_action
    WHEN 'comment' THEN LEAST(p_points, 2)
    WHEN 'post' THEN LEAST(p_points, 8)
    WHEN 'friend' THEN LEAST(p_points, 5)
    WHEN 'course_create' THEN LEAST(p_points, 25)
    WHEN 'lesson_create' THEN LEAST(p_points, 15)
    WHEN 'lab_mission' THEN LEAST(p_points, 20)
    WHEN 'lesson_complete' THEN LEAST(GREATEST(p_points, 5), 150)
    WHEN 'course_complete' THEN LEAST(p_points, 40)
    ELSE LEAST(p_points, 20)
  END;

  v_daily_limit := CASE p_action
    WHEN 'comment' THEN 5
    WHEN 'post' THEN 4
    WHEN 'friend' THEN 5
    WHEN 'course_create' THEN 2
    WHEN 'lesson_create' THEN 5
    ELSE NULL
  END;

  IF v_daily_limit IS NOT NULL THEN
    SELECT COUNT(*) INTO v_daily_count
    FROM public.xp_events xe
    WHERE xe.uid = p_target_uid
      AND xe.action = p_action
      AND xe.created_at >= NOW() - INTERVAL '24 hours';

    IF v_daily_count >= v_daily_limit THEN
      RETURN FALSE;
    END IF;
  END IF;

  v_event_key := p_target_uid || ':' || p_action || ':' || p_ref_id;

  INSERT INTO public.xp_events (event_key, uid, action, points, label, ref_id)
  VALUES (v_event_key, p_target_uid, p_action, v_capped_points, LEFT(p_label, 120), p_ref_id)
  ON CONFLICT (event_key) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted > 0 THEN
    UPDATE public.users
    SET xp = GREATEST(0, xp + v_capped_points), updated_at = NOW()
    WHERE uid = p_target_uid;
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.award_xp(TEXT, TEXT, INTEGER, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_grant_xp_rpc(
  p_target_uid TEXT,
  p_points INTEGER,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_key TEXT;
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  IF p_points <= 0 OR p_points > 5000 THEN
    RAISE EXCEPTION 'Quantidade de XP inválida (1 a 5000).';
  END IF;

  v_event_key := p_target_uid || ':admin_award:' || EXTRACT(EPOCH FROM clock_timestamp())::TEXT || ':' || floor(random() * 10000)::TEXT;

  INSERT INTO public.xp_events (event_key, uid, action, points, label, ref_id)
  VALUES (v_event_key, p_target_uid, 'admin_award', p_points, COALESCE(NULLIF(TRIM(p_reason), ''), 'Reconhecimento administrativo'), 'admin');

  UPDATE public.users
  SET xp = GREATEST(0, xp + p_points), updated_at = NOW()
  WHERE uid = p_target_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_grant_xp_rpc(TEXT, INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_adjust_xp_rpc(
  p_target_uid TEXT,
  p_points INTEGER,
  p_reason TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_key TEXT;
  v_new_xp INTEGER;
  v_target_label TEXT;
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  IF p_points = 0 OR p_points < -5000 OR p_points > 5000 THEN
    RAISE EXCEPTION 'Quantidade de XP inválida (-5000 a 5000, exceto 0).';
  END IF;

  v_event_key := p_target_uid || ':admin_award:' || EXTRACT(EPOCH FROM clock_timestamp())::TEXT || ':' || floor(random() * 10000)::TEXT;

  INSERT INTO public.xp_events (event_key, uid, action, points, label, ref_id)
  VALUES (
    v_event_key,
    p_target_uid,
    'admin_award',
    p_points,
    LEFT(COALESCE(NULLIF(TRIM(p_reason), ''), CASE WHEN p_points > 0 THEN 'Reconhecimento administrativo' ELSE 'Ajuste disciplinar de XP' END), 120),
    'admin'
  );

  UPDATE public.users
  SET xp = GREATEST(0, xp + p_points), updated_at = NOW()
  WHERE uid = p_target_uid
  RETURNING xp, fullname || ' (@' || username || ')' INTO v_new_xp, v_target_label;

  IF v_target_label IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado.';
  END IF;

  INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
  VALUES (
    auth.uid()::text,
    CASE WHEN p_points > 0 THEN 'xp_grant' ELSE 'xp_deduct' END,
    'user',
    p_target_uid,
    v_target_label,
    (CASE WHEN p_points > 0 THEN '+' ELSE '' END) || p_points::TEXT || ' XP · ' || LEFT(COALESCE(NULLIF(TRIM(p_reason), ''), 'Ajuste administrativo'), 160)
  );

  RETURN COALESCE(v_new_xp, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_adjust_xp_rpc(TEXT, INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_user_admin_rpc(
  p_target_uid TEXT,
  p_is_admin BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_email TEXT;
  v_target_label TEXT;
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  SELECT LOWER(COALESCE(email, '')), fullname || ' (@' || username || ')'
  INTO v_target_email, v_target_label
  FROM public.users
  WHERE uid = p_target_uid;

  IF v_target_label IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado.';
  END IF;

  IF NOT p_is_admin AND (
    v_target_email IN ('ragnerhacker956@gmail.com', 'biscato310@gmail.com')
    OR p_target_uid = auth.uid()::text
  ) THEN
    RAISE EXCEPTION 'Não é possível remover o privilégio do administrador principal ou da própria conta.';
  END IF;

  UPDATE public.users
  SET is_admin = p_is_admin, updated_at = NOW()
  WHERE uid = p_target_uid;

  INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
  VALUES (
    auth.uid()::text,
    CASE WHEN p_is_admin THEN 'promote_admin' ELSE 'revoke_admin' END,
    'user',
    p_target_uid,
    v_target_label,
    CASE WHEN p_is_admin THEN 'Privilégio administrativo concedido' ELSE 'Privilégio administrativo revogado' END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_user_admin_rpc(TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_user_suspended_rpc(
  p_target_uid TEXT,
  p_suspended BOOLEAN,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_email TEXT;
  v_target_label TEXT;
  v_clean_reason TEXT := LEFT(TRIM(COALESCE(p_reason, '')), 240);
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  SELECT LOWER(COALESCE(email, '')), fullname || ' (@' || username || ')'
  INTO v_target_email, v_target_label
  FROM public.users
  WHERE uid = p_target_uid;

  IF v_target_label IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado.';
  END IF;

  IF p_suspended AND (
    v_target_email IN ('ragnerhacker956@gmail.com', 'biscato310@gmail.com')
    OR p_target_uid = auth.uid()::text
  ) THEN
    RAISE EXCEPTION 'Não é possível suspender o administrador principal ou a própria conta.';
  END IF;

  UPDATE public.users
  SET
    is_suspended = p_suspended,
    moderation_note = CASE WHEN p_suspended THEN v_clean_reason ELSE '' END,
    updated_at = NOW()
  WHERE uid = p_target_uid;

  INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
  VALUES (
    auth.uid()::text,
    CASE WHEN p_suspended THEN 'suspend_user' ELSE 'unsuspend_user' END,
    'user',
    p_target_uid,
    v_target_label,
    CASE WHEN p_suspended THEN COALESCE(NULLIF(v_clean_reason, ''), 'Conta suspensa pela moderação') ELSE 'Conta reativada pela moderação' END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_user_suspended_rpc(TEXT, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_log_moderation_rpc(
  p_action TEXT,
  p_target_type TEXT,
  p_target_id TEXT,
  p_target_label TEXT,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
  VALUES (
    auth.uid()::text,
    LEFT(TRIM(COALESCE(p_action, 'moderation')), 60),
    LEFT(TRIM(COALESCE(p_target_type, 'system')), 40),
    LEFT(TRIM(COALESCE(p_target_id, '')), 120),
    LEFT(TRIM(COALESCE(p_target_label, '')), 180),
    LEFT(TRIM(COALESCE(p_reason, '')), 240)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_log_moderation_rpc(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_site_access_rpc()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.users
  SET last_activity = NOW()
  WHERE uid = v_me;

  INSERT INTO public.site_access_logs (uid, access_date, last_seen_at, hit_count)
  VALUES (v_me, v_today, NOW(), 1)
  ON CONFLICT (uid, access_date)
  DO UPDATE SET
    last_seen_at = NOW(),
    hit_count = public.site_access_logs.hit_count + 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_site_access_rpc() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_send_support_notification_rpc(
  p_target_mode TEXT,
  p_target_uid TEXT,
  p_title TEXT,
  p_message TEXT,
  p_url TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor TEXT := auth.uid()::text;
  v_title TEXT := LEFT(TRIM(COALESCE(p_title, '')), 90);
  v_msg TEXT := LEFT(TRIM(COALESCE(p_message, '')), 500);
  v_url TEXT := COALESCE(NULLIF(LEFT(TRIM(COALESCE(p_url, '')), 240), ''), '/notifications/all');
  v_full_text TEXT;
  v_sent INTEGER := 0;
  v_target_label TEXT;
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  IF v_msg = '' THEN
    RAISE EXCEPTION 'Escreva a mensagem oficial do Suporte Solvex.';
  END IF;

  v_full_text := CASE
    WHEN v_title <> '' THEN '[Suporte Solvex] ' || v_title || ' — ' || v_msg
    ELSE '[Suporte Solvex] ' || v_msg
  END;

  IF p_target_mode = 'all' THEN
    INSERT INTO public.notifications (owner_uid, actor_uid, type, subject_id, text, url)
    SELECT u.uid, v_actor, 'support:solvex', 'support', v_full_text, v_url
    FROM public.users u
    WHERE u.is_suspended = FALSE;
    GET DIAGNOSTICS v_sent = ROW_COUNT;
    v_target_label := 'Todos os membros (' || v_sent::TEXT || ')';
  ELSIF p_target_mode = 'online' THEN
    INSERT INTO public.notifications (owner_uid, actor_uid, type, subject_id, text, url)
    SELECT u.uid, v_actor, 'support:solvex', 'support', v_full_text, v_url
    FROM public.users u
    WHERE u.is_suspended = FALSE
      AND u.last_activity >= NOW() - INTERVAL '10 minutes';
    GET DIAGNOSTICS v_sent = ROW_COUNT;
    v_target_label := 'Membros online (' || v_sent::TEXT || ')';
  ELSE
    SELECT fullname || ' (@' || username || ')'
    INTO v_target_label
    FROM public.users
    WHERE uid = p_target_uid;

    IF v_target_label IS NULL THEN
      RAISE EXCEPTION 'Usuário destinatário não encontrado.';
    END IF;

    INSERT INTO public.notifications (owner_uid, actor_uid, type, subject_id, text, url)
    VALUES (p_target_uid, v_actor, 'support:solvex', 'support', v_full_text, v_url);
    v_sent := 1;
  END IF;

  INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
  VALUES (
    v_actor,
    'support_notification',
    COALESCE(NULLIF(p_target_mode, ''), 'single'),
    COALESCE(NULLIF(p_target_uid, ''), p_target_mode),
    COALESCE(v_target_label, 'Suporte Solvex'),
    LEFT(v_full_text, 240)
  );

  RETURN v_sent;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_send_support_notification_rpc(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_resolve_report_rpc(
  p_report_id INTEGER,
  p_status TEXT,
  p_note TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_status TEXT := CASE WHEN p_status IN ('pending', 'resolved', 'dismissed') THEN p_status ELSE 'resolved' END;
  v_clean_note TEXT := LEFT(TRIM(COALESCE(p_note, '')), 240);
  v_report RECORD;
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  SELECT * INTO v_report FROM public.reports WHERE id = p_report_id;
  IF v_report IS NULL THEN
    RAISE EXCEPTION 'Denúncia não encontrada.';
  END IF;

  UPDATE public.reports
  SET
    status = v_clean_status,
    resolution_note = v_clean_note,
    resolved_by_uid = auth.uid()::text,
    updated_at = NOW()
  WHERE id = p_report_id;

  INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
  VALUES (
    auth.uid()::text,
    'resolve_report',
    v_report.target_type,
    v_report.target_id,
    'Denúncia #' || p_report_id::TEXT || ' (' || v_clean_status || ')',
    COALESCE(NULLIF(v_clean_note, ''), v_report.reason)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_resolve_report_rpc(INTEGER, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_user_account_rpc(
  p_target_uid TEXT,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_email TEXT;
  v_target_label TEXT;
  v_clean_reason TEXT := LEFT(TRIM(COALESCE(p_reason, '')), 240);
BEGIN
  IF NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.';
  END IF;

  SELECT LOWER(COALESCE(email, '')), fullname || ' (@' || username || ')'
  INTO v_target_email, v_target_label
  FROM public.users
  WHERE uid = p_target_uid;

  IF v_target_label IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado.';
  END IF;

  IF v_target_email IN ('ragnerhacker956@gmail.com', 'biscato310@gmail.com') OR p_target_uid = auth.uid()::text THEN
    RAISE EXCEPTION 'Não é possível remover a conta do administrador principal ou a própria conta.';
  END IF;

  INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
  VALUES (
    auth.uid()::text,
    'delete_user',
    'user',
    p_target_uid,
    v_target_label,
    COALESCE(NULLIF(v_clean_reason, ''), 'Membro removido definitivamente da plataforma')
  );

  DELETE FROM public.users WHERE uid = p_target_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_user_account_rpc(TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_own_account_rpc(
  p_confirm_username TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_email TEXT;
  v_username TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Faça login para continuar.';
  END IF;

  SELECT LOWER(COALESCE(email, '')), LOWER(username)
  INTO v_email, v_username
  FROM public.users
  WHERE uid = v_me;

  IF v_username IS NULL THEN
    RAISE EXCEPTION 'Perfil não encontrado.';
  END IF;

  IF v_email IN ('ragnerhacker956@gmail.com', 'biscato310@gmail.com') THEN
    RAISE EXCEPTION 'A conta do administrador raiz não pode ser autoexcluída.';
  END IF;

  IF LOWER(TRIM(COALESCE(p_confirm_username, ''))) <> v_username THEN
    RAISE EXCEPTION 'Confirmação inválida: digite exatamente o seu nome de usuário.';
  END IF;

  DELETE FROM public.users WHERE uid = v_me;

  BEGIN
    DELETE FROM auth.users WHERE id = auth.uid();
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_own_account_rpc(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_friend_request_rpc(p_from_uid TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_me_name TEXT;
  v_pair_ref TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  UPDATE public.friend_requests
  SET status = 'accepted', updated_at = NOW()
  WHERE from_uid = p_from_uid AND to_uid = v_me AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitação de conexão não encontrada.';
  END IF;

  INSERT INTO public.friends (user_uid, friend_uid)
  VALUES (v_me, p_from_uid), (p_from_uid, v_me)
  ON CONFLICT (user_uid, friend_uid) DO NOTHING;

  SELECT fullname INTO v_me_name FROM public.users WHERE uid = v_me;

  INSERT INTO public.notifications (owner_uid, actor_uid, type, subject_id, text, url)
  VALUES (
    p_from_uid,
    v_me,
    'friend:accept',
    v_me,
    COALESCE(v_me_name, 'Um pesquisador') || ' aceitou sua solicitação de conexão.',
    '/friends'
  );

  v_pair_ref := LEAST(v_me, p_from_uid) || '_' || GREATEST(v_me, p_from_uid);

  -- Limite anti-farm: máximo 5 conexões recompensadas por XP a cada 24h por operador
  IF (SELECT COUNT(*) FROM public.xp_events WHERE uid = v_me AND action = 'friend' AND created_at >= NOW() - INTERVAL '24 hours') < 5 THEN
    INSERT INTO public.xp_events (event_key, uid, action, points, label, ref_id)
    VALUES (v_me || ':friend:' || v_pair_ref, v_me, 'friend', 5, 'Nova conexão técnica', v_pair_ref)
    ON CONFLICT (event_key) DO NOTHING;

    UPDATE public.users SET xp = xp + 5, updated_at = NOW()
    WHERE uid = v_me
      AND EXISTS (
        SELECT 1 FROM public.xp_events xe
        WHERE xe.uid = v_me AND xe.action = 'friend' AND xe.ref_id = v_pair_ref
          AND xe.created_at > NOW() - INTERVAL '5 seconds'
      );
  END IF;

  IF (SELECT COUNT(*) FROM public.xp_events WHERE uid = p_from_uid AND action = 'friend' AND created_at >= NOW() - INTERVAL '24 hours') < 5 THEN
    INSERT INTO public.xp_events (event_key, uid, action, points, label, ref_id)
    VALUES (p_from_uid || ':friend:' || v_pair_ref, p_from_uid, 'friend', 5, 'Nova conexão técnica', v_pair_ref)
    ON CONFLICT (event_key) DO NOTHING;

    UPDATE public.users SET xp = xp + 5, updated_at = NOW()
    WHERE uid = p_from_uid
      AND EXISTS (
        SELECT 1 FROM public.xp_events xe
        WHERE xe.uid = p_from_uid AND xe.action = 'friend' AND xe.ref_id = v_pair_ref
          AND xe.created_at > NOW() - INTERVAL '5 seconds'
      );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_friend_request_rpc(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_connection_rpc(p_partner_uid TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  DELETE FROM public.friends
  WHERE (user_uid = v_me AND friend_uid = p_partner_uid)
     OR (user_uid = p_partner_uid AND friend_uid = v_me);

  DELETE FROM public.friend_requests
  WHERE (from_uid = v_me AND to_uid = p_partner_uid)
     OR (from_uid = p_partner_uid AND to_uid = v_me);
END;
$$;

GRANT EXECUTE ON FUNCTION public.remove_connection_rpc(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.toggle_post_reaction_rpc(
  p_post_id INTEGER,
  p_subtype TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_existing TEXT;
  v_author TEXT;
  v_me_name TEXT;
  v_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT author_uid INTO v_author FROM public.posts WHERE id = p_post_id;
  IF v_author IS NULL THEN
    RAISE EXCEPTION 'Publicação não encontrada.';
  END IF;

  SELECT subtype INTO v_existing
  FROM public.post_reactions
  WHERE post_id = p_post_id AND user_id = v_me;

  IF v_existing = p_subtype THEN
    DELETE FROM public.post_reactions WHERE post_id = p_post_id AND user_id = v_me;
  ELSIF v_existing IS NOT NULL THEN
    UPDATE public.post_reactions
    SET subtype = p_subtype, updated_at = NOW()
    WHERE post_id = p_post_id AND user_id = v_me;
  ELSE
    INSERT INTO public.post_reactions (post_id, user_id, subtype)
    VALUES (p_post_id, v_me, p_subtype);

    IF v_author <> v_me THEN
      SELECT fullname INTO v_me_name FROM public.users WHERE uid = v_me;
      INSERT INTO public.notifications (owner_uid, actor_uid, type, subject_id, text, url)
      VALUES (
        v_author,
        v_me,
        'like:post',
        p_post_id::TEXT,
        COALESCE(v_me_name, 'Um pesquisador') || ' reagiu à sua publicação.',
        '/post/view/' || p_post_id::TEXT
      );
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.post_reactions WHERE post_id = p_post_id;
  UPDATE public.posts SET likes_count = v_count WHERE id = p_post_id;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_post_reaction_rpc(INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_post_reaction_rpc(INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.toggle_comment_reaction_rpc(
  p_comment_id INTEGER,
  p_subtype TEXT DEFAULT 'like'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_existing TEXT;
  v_author TEXT;
  v_post_id INTEGER;
  v_me_name TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT author_uid, post_id INTO v_author, v_post_id
  FROM public.post_comments
  WHERE id = p_comment_id;

  IF v_author IS NULL THEN
    RAISE EXCEPTION 'Comentário não encontrado.';
  END IF;

  SELECT subtype INTO v_existing
  FROM public.comment_reactions
  WHERE comment_id = p_comment_id AND user_id = v_me;

  IF v_existing = p_subtype THEN
    DELETE FROM public.comment_reactions WHERE comment_id = p_comment_id AND user_id = v_me;
  ELSIF v_existing IS NOT NULL THEN
    UPDATE public.comment_reactions
    SET subtype = p_subtype, updated_at = NOW()
    WHERE comment_id = p_comment_id AND user_id = v_me;
  ELSE
    INSERT INTO public.comment_reactions (comment_id, user_id, subtype)
    VALUES (p_comment_id, v_me, COALESCE(NULLIF(TRIM(p_subtype), ''), 'like'));

    IF v_author <> v_me THEN
      SELECT fullname INTO v_me_name FROM public.users WHERE uid = v_me;
      INSERT INTO public.notifications (owner_uid, actor_uid, type, subject_id, text, url)
      VALUES (
        v_author,
        v_me,
        'like:post',
        v_post_id::TEXT,
        COALESCE(v_me_name, 'Um pesquisador') || ' reagiu ao seu comentário.',
        '/post/view/' || v_post_id::TEXT
      );
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_comment_reaction_rpc(INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_comment_reaction_rpc(INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_group_rpc(
  p_title TEXT,
  p_description TEXT,
  p_privacy INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_gid INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  INSERT INTO public.groups (owner_uid, title, description, privacy, who_can_message, members_count)
  VALUES (v_me, LEFT(TRIM(p_title), 100), LEFT(TRIM(COALESCE(p_description, '')), 1000), CASE WHEN p_privacy = 2 THEN 2 ELSE 3 END, 'all', 1)
  RETURNING id INTO v_gid;

  INSERT INTO public.group_members (group_id, uid, role)
  VALUES (v_gid, v_me, 'owner')
  ON CONFLICT (group_id, uid) DO NOTHING;

  RETURN v_gid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_group_rpc(TEXT, TEXT, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_public_group_rpc(p_group_id INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_privacy INTEGER;
  v_cnt INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT privacy INTO v_privacy FROM public.groups WHERE id = p_group_id;
  IF v_privacy IS NULL THEN
    RAISE EXCEPTION 'Grupo não encontrado.';
  END IF;
  IF v_privacy <> 2 THEN
    RAISE EXCEPTION 'Esta comunidade é privada e exige convite.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.group_bans WHERE group_id = p_group_id AND uid = v_me) THEN
    RAISE EXCEPTION 'Você foi banido desta comunidade.';
  END IF;

  INSERT INTO public.group_members (group_id, uid, role)
  VALUES (p_group_id, v_me, 'member')
  ON CONFLICT (group_id, uid) DO NOTHING;

  DELETE FROM public.group_invites WHERE group_id = p_group_id AND invited_uid = v_me;

  SELECT COUNT(*) INTO v_cnt FROM public.group_members WHERE group_id = p_group_id;
  UPDATE public.groups SET members_count = v_cnt, updated_at = NOW() WHERE id = p_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.join_public_group_rpc(INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_group_invite_rpc(p_group_id INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_cnt INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.group_bans WHERE group_id = p_group_id AND uid = v_me) THEN
    RAISE EXCEPTION 'Você foi banido desta comunidade.';
  END IF;

  DELETE FROM public.group_invites
  WHERE group_id = p_group_id AND invited_uid = v_me;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite não encontrado.';
  END IF;

  INSERT INTO public.group_members (group_id, uid, role)
  VALUES (p_group_id, v_me, 'member')
  ON CONFLICT (group_id, uid) DO NOTHING;

  SELECT COUNT(*) INTO v_cnt FROM public.group_members WHERE group_id = p_group_id;
  UPDATE public.groups SET members_count = v_cnt, updated_at = NOW() WHERE id = p_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_group_invite_rpc(INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_group_rpc(p_group_id INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_owner TEXT;
  v_cnt INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT owner_uid INTO v_owner FROM public.groups WHERE id = p_group_id;
  IF v_owner = v_me THEN
    RAISE EXCEPTION 'O criador do grupo não pode sair sem transferir ou excluir o grupo.';
  END IF;

  DELETE FROM public.group_members WHERE group_id = p_group_id AND uid = v_me;
  SELECT COUNT(*) INTO v_cnt FROM public.group_members WHERE group_id = p_group_id;
  UPDATE public.groups SET members_count = v_cnt, updated_at = NOW() WHERE id = p_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.leave_group_rpc(INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_group_member_rpc(p_group_id INTEGER, p_target_uid TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner TEXT;
  v_cnt INTEGER;
BEGIN
  IF NOT public.is_group_admin(p_group_id) AND NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Sem permissão para remover membros.';
  END IF;

  SELECT owner_uid INTO v_owner FROM public.groups WHERE id = p_group_id;
  IF p_target_uid = v_owner THEN
    RAISE EXCEPTION 'Não é possível remover o proprietário do grupo.';
  END IF;

  DELETE FROM public.group_members WHERE group_id = p_group_id AND uid = p_target_uid;
  SELECT COUNT(*) INTO v_cnt FROM public.group_members WHERE group_id = p_group_id;
  UPDATE public.groups SET members_count = v_cnt, updated_at = NOW() WHERE id = p_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.remove_group_member_rpc(INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_ban_group_member_rpc(
  p_group_id INTEGER,
  p_target_uid TEXT,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner TEXT;
  v_group_title TEXT;
  v_target_label TEXT;
  v_cnt INTEGER;
  v_clean_reason TEXT := LEFT(TRIM(COALESCE(p_reason, '')), 240);
BEGIN
  IF NOT public.is_group_admin(p_group_id) AND NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Sem permissão para banir membros da comunidade.';
  END IF;

  SELECT owner_uid, title INTO v_owner, v_group_title FROM public.groups WHERE id = p_group_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Comunidade não encontrada.';
  END IF;
  IF p_target_uid = v_owner THEN
    RAISE EXCEPTION 'Não é possível banir o organizador da comunidade.';
  END IF;

  INSERT INTO public.group_bans (group_id, uid, banned_by_uid, reason)
  VALUES (p_group_id, p_target_uid, auth.uid()::text, v_clean_reason)
  ON CONFLICT (group_id, uid) DO UPDATE
    SET banned_by_uid = auth.uid()::text,
        reason = EXCLUDED.reason,
        created_at = NOW();

  DELETE FROM public.group_members WHERE group_id = p_group_id AND uid = p_target_uid;
  DELETE FROM public.group_invites WHERE group_id = p_group_id AND invited_uid = p_target_uid;

  SELECT COUNT(*) INTO v_cnt FROM public.group_members WHERE group_id = p_group_id;
  UPDATE public.groups SET members_count = v_cnt, updated_at = NOW() WHERE id = p_group_id;

  IF public.is_solvex_admin() THEN
    SELECT fullname || ' (@' || username || ')' INTO v_target_label FROM public.users WHERE uid = p_target_uid;
    INSERT INTO public.moderation_logs (actor_uid, action, target_type, target_id, target_label, reason)
    VALUES (
      auth.uid()::text,
      'ban_group_member',
      'group',
      p_group_id::TEXT,
      COALESCE(v_target_label, p_target_uid) || ' · ' || COALESCE(v_group_title, 'Comunidade'),
      COALESCE(NULLIF(v_clean_reason, ''), 'Banido da comunidade pela administração')
    );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_ban_group_member_rpc(INTEGER, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_unban_group_member_rpc(
  p_group_id INTEGER,
  p_target_uid TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_group_admin(p_group_id) AND NOT public.is_solvex_admin() THEN
    RAISE EXCEPTION 'Sem permissão para desbanir membros.';
  END IF;

  DELETE FROM public.group_bans WHERE group_id = p_group_id AND uid = p_target_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_unban_group_member_rpc(INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.send_direct_message_rpc(p_to_uid TEXT, p_text TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_conv_id TEXT;
  v_a TEXT;
  v_b TEXT;
  v_clean TEXT := LEFT(TRIM(COALESCE(p_text, '')), 4000);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;
  IF v_clean = '' OR p_to_uid = v_me THEN
    RAISE EXCEPTION 'Mensagem ou destinatário inválido.';
  END IF;

  v_a := LEAST(v_me, p_to_uid);
  v_b := GREATEST(v_me, p_to_uid);
  v_conv_id := v_a || '_' || v_b;

  INSERT INTO public.conversations (id, participant_a, participant_b, last_message, last_sender_uid, unread_by_a, unread_by_b, updated_at)
  VALUES (
    v_conv_id,
    v_a,
    v_b,
    LEFT(v_clean, 140),
    v_me,
    CASE WHEN v_a = p_to_uid THEN 1 ELSE 0 END,
    CASE WHEN v_b = p_to_uid THEN 1 ELSE 0 END,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    last_message = LEFT(v_clean, 140),
    last_sender_uid = v_me,
    unread_by_a = CASE WHEN conversations.participant_a = p_to_uid THEN conversations.unread_by_a + 1 ELSE conversations.unread_by_a END,
    unread_by_b = CASE WHEN conversations.participant_b = p_to_uid THEN conversations.unread_by_b + 1 ELSE conversations.unread_by_b END,
    updated_at = NOW();

  INSERT INTO public.direct_messages (conversation_id, from_uid, to_uid, text, viewed)
  VALUES (v_conv_id, v_me, p_to_uid, v_clean, FALSE);
END;
$$;

GRANT EXECUTE ON FUNCTION public.send_direct_message_rpc(TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.edit_direct_message_rpc(p_message_id INTEGER, p_text TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_clean TEXT := BTRIM(COALESCE(p_text, ''));
  v_conv_id TEXT;
  v_latest_id INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;
  IF CHAR_LENGTH(v_clean) = 0 OR CHAR_LENGTH(v_clean) > 4000 THEN
    RAISE EXCEPTION 'Mensagem inválida.';
  END IF;

  UPDATE public.direct_messages
  SET text = v_clean
  WHERE id = p_message_id
    AND from_uid = v_me
  RETURNING conversation_id INTO v_conv_id;

  IF v_conv_id IS NULL THEN
    RAISE EXCEPTION 'Mensagem não encontrada ou sem permissão para editar.';
  END IF;

  SELECT id INTO v_latest_id
  FROM public.direct_messages
  WHERE conversation_id = v_conv_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  IF v_latest_id = p_message_id THEN
    UPDATE public.conversations
    SET last_message = LEFT(v_clean, 140)
    WHERE id = v_conv_id;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.edit_direct_message_rpc(INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_conversation_read_rpc(p_conv_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  UPDATE public.conversations
  SET
    unread_by_a = CASE WHEN participant_a = v_me THEN 0 ELSE unread_by_a END,
    unread_by_b = CASE WHEN participant_b = v_me THEN 0 ELSE unread_by_b END
  WHERE id = p_conv_id
    AND (participant_a = v_me OR participant_b = v_me);

  UPDATE public.direct_messages
  SET
    viewed = TRUE,
    read_at = COALESCE(read_at, NOW())
  WHERE conversation_id = p_conv_id
    AND to_uid = v_me
    AND viewed = FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_conversation_read_rpc(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cleanup_expired_direct_messages_rpc(p_conv_id TEXT DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_deleted INTEGER := 0;
  v_conv TEXT;
  v_latest_msg TEXT;
  v_latest_sender TEXT;
  v_touched_convs TEXT[];
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 0;
  END IF;

  WITH deleted AS (
    DELETE FROM public.direct_messages dm
    WHERE (p_conv_id IS NULL OR dm.conversation_id = p_conv_id)
      AND (dm.from_uid = v_me OR dm.to_uid = v_me)
      AND dm.viewed = TRUE
      AND COALESCE(dm.read_at, dm.created_at) <= NOW() - INTERVAL '5 hours'
    RETURNING dm.conversation_id, dm.from_uid, dm.text
  ),
  queued_media AS (
    INSERT INTO public.expired_media_queue (owner_uid, storage_path)
    SELECT
      d.from_uid,
      (regexp_match(d.text, '/storage/v1/object/public/solvex-media/([^\]\s?]+)'))[1]
    FROM deleted d
    WHERE d.text LIKE '%/storage/v1/object/public/solvex-media/%'
      AND (regexp_match(d.text, '/storage/v1/object/public/solvex-media/([^\]\s?]+)'))[1] IS NOT NULL
  )
  SELECT
    COUNT(*)::INTEGER,
    ARRAY(SELECT DISTINCT conversation_id FROM deleted)
  INTO v_deleted, v_touched_convs
  FROM deleted;

  IF v_deleted > 0 AND v_touched_convs IS NOT NULL THEN
    FOREACH v_conv IN ARRAY v_touched_convs LOOP
      v_latest_msg := NULL;
      v_latest_sender := NULL;

      SELECT dm.text, dm.from_uid
      INTO v_latest_msg, v_latest_sender
      FROM public.direct_messages dm
      WHERE dm.conversation_id = v_conv
      ORDER BY dm.created_at DESC
      LIMIT 1;

      UPDATE public.conversations
      SET
        last_message = COALESCE(LEFT(v_latest_msg, 140), ''),
        last_sender_uid = COALESCE(v_latest_sender, last_sender_uid)
      WHERE id = v_conv
        AND (participant_a = v_me OR participant_b = v_me);
    END LOOP;
  END IF;

  RETURN COALESCE(v_deleted, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.cleanup_expired_direct_messages_rpc(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_training_lesson_rpc(
  p_env_id INTEGER,
  p_lesson_id INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me TEXT := auth.uid()::text;
  v_lesson_xp INTEGER;
  v_lesson_title TEXT;
  v_env_title TEXT;
  v_total_lessons INTEGER;
  v_completed JSONB;
  v_completed_cnt INTEGER;
  v_pct INTEGER;
  v_is_completed BOOLEAN;
  v_earned INTEGER := 0;
  v_course_bonus BOOLEAN := FALSE;
  v_lesson_str TEXT := p_lesson_id::TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT xp_reward, title INTO v_lesson_xp, v_lesson_title
  FROM public.training_lessons
  WHERE id = p_lesson_id AND env_id = p_env_id;

  IF v_lesson_title IS NULL THEN
    RAISE EXCEPTION 'Aula não encontrada neste ambiente.';
  END IF;

  SELECT title INTO v_env_title FROM public.training_environments WHERE id = p_env_id;
  SELECT COUNT(*) INTO v_total_lessons FROM public.training_lessons WHERE env_id = p_env_id;

  INSERT INTO public.training_enrollments (env_id, uid)
  VALUES (p_env_id, v_me)
  ON CONFLICT (env_id, uid) DO NOTHING;

  SELECT completed_lesson_ids, is_completed INTO v_completed, v_is_completed
  FROM public.training_enrollments
  WHERE env_id = p_env_id AND uid = v_me;

  IF NOT (v_completed ? v_lesson_str) THEN
    v_completed := v_completed || to_jsonb(v_lesson_str);
    IF public.award_xp(v_me, 'lesson_complete', COALESCE(v_lesson_xp, 15), 'Concluiu aula: ' || v_lesson_title, v_lesson_str) THEN
      v_earned := v_earned + LEAST(GREATEST(COALESCE(v_lesson_xp, 15), 5), 150);
    END IF;
  END IF;

  v_completed_cnt := jsonb_array_length(v_completed);
  v_pct := CASE WHEN v_total_lessons > 0 THEN LEAST(100, ROUND((v_completed_cnt::NUMERIC / v_total_lessons::NUMERIC) * 100)::INTEGER) ELSE 100 END;
  v_is_completed := (v_total_lessons > 0 AND v_completed_cnt >= v_total_lessons);

  IF v_is_completed THEN
    IF public.award_xp(v_me, 'course_complete', 40, 'Concluiu treinamento: ' || COALESCE(v_env_title, ''), p_env_id::TEXT) THEN
      v_earned := v_earned + 40;
      v_course_bonus := TRUE;
    END IF;
  END IF;

  UPDATE public.training_enrollments
  SET
    completed_lesson_ids = v_completed,
    completed_count = v_completed_cnt,
    progress_pct = v_pct,
    is_completed = v_is_completed,
    updated_at = NOW()
  WHERE env_id = p_env_id AND uid = v_me;

  RETURN jsonb_build_object('earnedXp', v_earned, 'completedCourseNow', v_course_bonus);
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_training_lesson_rpc(INTEGER, INTEGER) TO authenticated;

-- 4. TRIGGERS DE CONTAGEM AUTOMÁTICA
CREATE OR REPLACE FUNCTION public.sync_post_comments_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pid INTEGER := COALESCE(NEW.post_id, OLD.post_id);
BEGIN
  UPDATE public.posts
  SET comments_count = (SELECT COUNT(*) FROM public.post_comments WHERE post_id = v_pid)
  WHERE id = v_pid;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_post_comments_count ON public.post_comments;
CREATE TRIGGER trg_sync_post_comments_count
AFTER INSERT OR DELETE ON public.post_comments
FOR EACH ROW EXECUTE FUNCTION public.sync_post_comments_count();

CREATE OR REPLACE FUNCTION public.sync_training_counts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_eid INTEGER := COALESCE(NEW.env_id, OLD.env_id);
BEGIN
  UPDATE public.training_environments
  SET
    lessons_count = (SELECT COUNT(*) FROM public.training_lessons WHERE env_id = v_eid),
    students_count = (SELECT COUNT(*) FROM public.training_enrollments WHERE env_id = v_eid),
    updated_at = NOW()
  WHERE id = v_eid;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_training_lessons ON public.training_lessons;
CREATE TRIGGER trg_sync_training_lessons
AFTER INSERT OR DELETE ON public.training_lessons
FOR EACH ROW EXECUTE FUNCTION public.sync_training_counts();

DROP TRIGGER IF EXISTS trg_sync_training_enrollments ON public.training_enrollments;
CREATE TRIGGER trg_sync_training_enrollments
AFTER INSERT OR DELETE ON public.training_enrollments
FOR EACH ROW EXECUTE FUNCTION public.sync_training_counts();

CREATE OR REPLACE FUNCTION public.protect_users_sensitive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := (LOWER(COALESCE(auth.jwt() ->> 'email', '')) IN ('ragnerhacker956@gmail.com', 'biscato310@gmail.com'));
    NEW.is_suspended := FALSE;
    NEW.moderation_note := '';
    NEW.xp := 0;
  ELSIF TG_OP = 'UPDATE' THEN
    IF current_user IN ('authenticated', 'anon') AND NOT public.is_solvex_admin() THEN
      NEW.is_admin := OLD.is_admin;
      NEW.is_suspended := OLD.is_suspended;
      NEW.moderation_note := OLD.moderation_note;
      NEW.xp := OLD.xp;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_users_sensitive_fields ON public.users;
CREATE TRIGGER trg_protect_users_sensitive_fields
BEFORE INSERT OR UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.protect_users_sensitive_fields();

-- 5. ATIVAÇÃO DE RLS E POLÍTICAS DE ACESSO
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expired_media_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_environments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comment_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ide_projects ENABLE ROW LEVEL SECURITY;

-- Reports, Group Bans & Site Access Logs
DROP POLICY IF EXISTS "reports_select" ON public.reports;
CREATE POLICY "reports_select" ON public.reports FOR SELECT TO authenticated USING (reporter_uid = auth.uid()::text OR public.is_solvex_admin());
DROP POLICY IF EXISTS "reports_insert" ON public.reports;
CREATE POLICY "reports_insert" ON public.reports FOR INSERT TO authenticated WITH CHECK (reporter_uid = auth.uid()::text);
DROP POLICY IF EXISTS "reports_update" ON public.reports;
CREATE POLICY "reports_update" ON public.reports FOR UPDATE TO authenticated USING (public.is_solvex_admin());
DROP POLICY IF EXISTS "reports_delete" ON public.reports;
CREATE POLICY "reports_delete" ON public.reports FOR DELETE TO authenticated USING (public.is_solvex_admin());

DROP POLICY IF EXISTS "group_bans_select" ON public.group_bans;
CREATE POLICY "group_bans_select" ON public.group_bans FOR SELECT TO authenticated USING (uid = auth.uid()::text OR public.is_group_admin(group_id) OR public.is_solvex_admin());
DROP POLICY IF EXISTS "group_bans_write" ON public.group_bans;
CREATE POLICY "group_bans_write" ON public.group_bans FOR ALL TO authenticated USING (public.is_group_admin(group_id) OR public.is_solvex_admin()) WITH CHECK (public.is_group_admin(group_id) OR public.is_solvex_admin());

DROP POLICY IF EXISTS "site_access_logs_select" ON public.site_access_logs;
CREATE POLICY "site_access_logs_select" ON public.site_access_logs FOR SELECT TO authenticated USING (uid = auth.uid()::text OR public.is_solvex_admin());
DROP POLICY IF EXISTS "site_access_logs_insert" ON public.site_access_logs;
CREATE POLICY "site_access_logs_insert" ON public.site_access_logs FOR INSERT TO authenticated WITH CHECK (uid = auth.uid()::text);
DROP POLICY IF EXISTS "site_access_logs_update" ON public.site_access_logs;
CREATE POLICY "site_access_logs_update" ON public.site_access_logs FOR UPDATE TO authenticated USING (uid = auth.uid()::text);

-- Moderation logs
DROP POLICY IF EXISTS "moderation_logs_select" ON public.moderation_logs;
CREATE POLICY "moderation_logs_select" ON public.moderation_logs FOR SELECT TO authenticated USING (public.is_solvex_admin());
DROP POLICY IF EXISTS "moderation_logs_insert" ON public.moderation_logs;
CREATE POLICY "moderation_logs_insert" ON public.moderation_logs FOR INSERT TO authenticated WITH CHECK (public.is_solvex_admin());

-- Site settings
DROP POLICY IF EXISTS "site_settings_select" ON public.site_settings;
CREATE POLICY "site_settings_select" ON public.site_settings FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "site_settings_write" ON public.site_settings;
CREATE POLICY "site_settings_write" ON public.site_settings FOR ALL TO authenticated USING (public.is_solvex_admin()) WITH CHECK (public.is_solvex_admin());

-- Users
DROP POLICY IF EXISTS "users_select" ON public.users;
CREATE POLICY "users_select" ON public.users FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "users_insert" ON public.users;
CREATE POLICY "users_insert" ON public.users FOR INSERT TO authenticated WITH CHECK (uid = auth.uid()::text);
DROP POLICY IF EXISTS "users_update" ON public.users;
CREATE POLICY "users_update" ON public.users FOR UPDATE TO authenticated USING (uid = auth.uid()::text OR public.is_solvex_admin()) WITH CHECK (uid = auth.uid()::text OR public.is_solvex_admin());

-- XP Events
DROP POLICY IF EXISTS "xp_events_select" ON public.xp_events;
CREATE POLICY "xp_events_select" ON public.xp_events FOR SELECT TO authenticated USING (uid = auth.uid()::text OR public.is_solvex_admin());

-- Posts
DROP POLICY IF EXISTS "posts_select" ON public.posts;
CREATE POLICY "posts_select" ON public.posts FOR SELECT TO authenticated USING (
  wall_type = 'user'
  OR public.is_solvex_admin()
  OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id::text = owner_uid AND (g.privacy = 2 OR public.is_group_member(g.id)))
);
DROP POLICY IF EXISTS "posts_insert" ON public.posts;
CREATE POLICY "posts_insert" ON public.posts FOR INSERT TO authenticated WITH CHECK (author_uid = auth.uid()::text);
DROP POLICY IF EXISTS "posts_update" ON public.posts;
CREATE POLICY "posts_update" ON public.posts FOR UPDATE TO authenticated USING (author_uid = auth.uid()::text OR public.is_solvex_admin());
DROP POLICY IF EXISTS "posts_delete" ON public.posts;
CREATE POLICY "posts_delete" ON public.posts FOR DELETE TO authenticated USING (
  author_uid = auth.uid()::text
  OR public.is_solvex_admin()
  OR (wall_type = 'group' AND owner_uid ~ '^[0-9]+$' AND public.is_group_admin(owner_uid::INTEGER))
);

-- Comments & Reactions
DROP POLICY IF EXISTS "post_comments_select" ON public.post_comments;
CREATE POLICY "post_comments_select" ON public.post_comments FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "post_comments_insert" ON public.post_comments;
CREATE POLICY "post_comments_insert" ON public.post_comments FOR INSERT TO authenticated WITH CHECK (author_uid = auth.uid()::text);
DROP POLICY IF EXISTS "post_comments_delete" ON public.post_comments;
CREATE POLICY "post_comments_delete" ON public.post_comments FOR DELETE TO authenticated USING (author_uid = auth.uid()::text OR public.is_solvex_admin());

DROP POLICY IF EXISTS "post_reactions_select" ON public.post_reactions;
CREATE POLICY "post_reactions_select" ON public.post_reactions FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "post_reactions_write" ON public.post_reactions;
CREATE POLICY "post_reactions_write" ON public.post_reactions FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS "comment_reactions_select" ON public.comment_reactions;
CREATE POLICY "comment_reactions_select" ON public.comment_reactions FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "comment_reactions_write" ON public.comment_reactions;
CREATE POLICY "comment_reactions_write" ON public.comment_reactions FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

-- Friends & Requests
DROP POLICY IF EXISTS "friend_requests_select" ON public.friend_requests;
CREATE POLICY "friend_requests_select" ON public.friend_requests FOR SELECT TO authenticated USING (from_uid = auth.uid()::text OR to_uid = auth.uid()::text);
DROP POLICY IF EXISTS "friend_requests_insert" ON public.friend_requests;
CREATE POLICY "friend_requests_insert" ON public.friend_requests FOR INSERT TO authenticated WITH CHECK (from_uid = auth.uid()::text);
DROP POLICY IF EXISTS "friend_requests_update" ON public.friend_requests;
CREATE POLICY "friend_requests_update" ON public.friend_requests FOR UPDATE TO authenticated USING (from_uid = auth.uid()::text OR to_uid = auth.uid()::text);
DROP POLICY IF EXISTS "friend_requests_delete" ON public.friend_requests;
CREATE POLICY "friend_requests_delete" ON public.friend_requests FOR DELETE TO authenticated USING (from_uid = auth.uid()::text OR to_uid = auth.uid()::text);

DROP POLICY IF EXISTS "friends_select" ON public.friends;
CREATE POLICY "friends_select" ON public.friends FOR SELECT TO authenticated USING (TRUE);

-- Groups
DROP POLICY IF EXISTS "groups_select" ON public.groups;
CREATE POLICY "groups_select" ON public.groups FOR SELECT TO authenticated USING (privacy = 2 OR public.is_group_member(id) OR public.is_solvex_admin());
DROP POLICY IF EXISTS "groups_update" ON public.groups;
CREATE POLICY "groups_update" ON public.groups FOR UPDATE TO authenticated USING (public.is_group_admin(id) OR public.is_solvex_admin());
DROP POLICY IF EXISTS "groups_delete" ON public.groups;
CREATE POLICY "groups_delete" ON public.groups FOR DELETE TO authenticated USING (owner_uid = auth.uid()::text OR public.is_solvex_admin());

DROP POLICY IF EXISTS "group_members_select" ON public.group_members;
CREATE POLICY "group_members_select" ON public.group_members FOR SELECT TO authenticated USING (
  uid = auth.uid()::text
  OR public.is_group_member(group_id)
  OR public.is_solvex_admin()
  OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.privacy = 2)
);
DROP POLICY IF EXISTS "group_members_update" ON public.group_members;
CREATE POLICY "group_members_update" ON public.group_members FOR UPDATE TO authenticated USING (public.is_group_admin(group_id) OR public.is_solvex_admin());

DROP POLICY IF EXISTS "group_invites_select" ON public.group_invites;
CREATE POLICY "group_invites_select" ON public.group_invites FOR SELECT TO authenticated USING (invited_uid = auth.uid()::text OR public.is_group_admin(group_id));
DROP POLICY IF EXISTS "group_invites_insert" ON public.group_invites;
CREATE POLICY "group_invites_insert" ON public.group_invites FOR INSERT TO authenticated WITH CHECK (invited_by_uid = auth.uid()::text AND public.is_group_member(group_id));
DROP POLICY IF EXISTS "group_invites_update" ON public.group_invites;
CREATE POLICY "group_invites_update" ON public.group_invites FOR UPDATE TO authenticated USING (public.is_group_admin(group_id));
DROP POLICY IF EXISTS "group_invites_delete" ON public.group_invites;
CREATE POLICY "group_invites_delete" ON public.group_invites FOR DELETE TO authenticated USING (invited_uid = auth.uid()::text OR public.is_group_admin(group_id));

DROP POLICY IF EXISTS "group_messages_select" ON public.group_messages;
CREATE POLICY "group_messages_select" ON public.group_messages FOR SELECT TO authenticated USING (public.is_group_member(group_id));
DROP POLICY IF EXISTS "group_messages_insert" ON public.group_messages;
CREATE POLICY "group_messages_insert" ON public.group_messages FOR INSERT TO authenticated WITH CHECK (author_uid = auth.uid()::text AND public.is_group_member(group_id));
DROP POLICY IF EXISTS "group_messages_delete" ON public.group_messages;
CREATE POLICY "group_messages_delete" ON public.group_messages FOR DELETE TO authenticated USING (author_uid = auth.uid()::text OR public.is_group_admin(group_id) OR public.is_solvex_admin());

DROP POLICY IF EXISTS "group_polls_select" ON public.group_polls;
CREATE POLICY "group_polls_select" ON public.group_polls FOR SELECT TO authenticated USING (public.is_group_member(group_id));
DROP POLICY IF EXISTS "group_polls_insert" ON public.group_polls;
CREATE POLICY "group_polls_insert" ON public.group_polls FOR INSERT TO authenticated WITH CHECK (creator_uid = auth.uid()::text AND public.is_group_member(group_id));
DROP POLICY IF EXISTS "group_polls_update" ON public.group_polls;
CREATE POLICY "group_polls_update" ON public.group_polls FOR UPDATE TO authenticated USING (creator_uid = auth.uid()::text OR public.is_group_admin(group_id));

DROP POLICY IF EXISTS "group_poll_votes_select" ON public.group_poll_votes;
CREATE POLICY "group_poll_votes_select" ON public.group_poll_votes FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.group_polls gp WHERE gp.id = poll_id AND public.is_group_member(gp.group_id))
);
DROP POLICY IF EXISTS "group_poll_votes_write" ON public.group_poll_votes;
CREATE POLICY "group_poll_votes_write" ON public.group_poll_votes FOR ALL TO authenticated USING (uid = auth.uid()::text) WITH CHECK (uid = auth.uid()::text);

-- Conversations, Messages & Notifications
DROP POLICY IF EXISTS "conversations_select" ON public.conversations;
CREATE POLICY "conversations_select" ON public.conversations FOR SELECT TO authenticated USING (participant_a = auth.uid()::text OR participant_b = auth.uid()::text);

DROP POLICY IF EXISTS "direct_messages_select" ON public.direct_messages;
CREATE POLICY "direct_messages_select" ON public.direct_messages FOR SELECT TO authenticated USING (from_uid = auth.uid()::text OR to_uid = auth.uid()::text);
DROP POLICY IF EXISTS "direct_messages_update" ON public.direct_messages;
CREATE POLICY "direct_messages_update" ON public.direct_messages FOR UPDATE TO authenticated USING (from_uid = auth.uid()::text) WITH CHECK (from_uid = auth.uid()::text);
DROP POLICY IF EXISTS "direct_messages_delete" ON public.direct_messages;
CREATE POLICY "direct_messages_delete" ON public.direct_messages FOR DELETE TO authenticated USING (from_uid = auth.uid()::text OR to_uid = auth.uid()::text);

DROP POLICY IF EXISTS "expired_media_queue_select" ON public.expired_media_queue;
CREATE POLICY "expired_media_queue_select" ON public.expired_media_queue FOR SELECT TO authenticated USING (owner_uid = auth.uid()::text);
DROP POLICY IF EXISTS "expired_media_queue_delete" ON public.expired_media_queue;
CREATE POLICY "expired_media_queue_delete" ON public.expired_media_queue FOR DELETE TO authenticated USING (owner_uid = auth.uid()::text);

DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
CREATE POLICY "notifications_select" ON public.notifications FOR SELECT TO authenticated USING (owner_uid = auth.uid()::text);
DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
CREATE POLICY "notifications_insert" ON public.notifications FOR INSERT TO authenticated WITH CHECK (actor_uid = auth.uid()::text);
DROP POLICY IF EXISTS "notifications_update" ON public.notifications;
CREATE POLICY "notifications_update" ON public.notifications FOR UPDATE TO authenticated USING (owner_uid = auth.uid()::text);

-- Training
DROP POLICY IF EXISTS "training_environments_select" ON public.training_environments;
CREATE POLICY "training_environments_select" ON public.training_environments FOR SELECT TO authenticated USING (visibility = 'published' OR instructor_uid = auth.uid()::text OR public.is_solvex_admin());
DROP POLICY IF EXISTS "training_environments_insert" ON public.training_environments;
CREATE POLICY "training_environments_insert" ON public.training_environments FOR INSERT TO authenticated WITH CHECK (instructor_uid = auth.uid()::text);
DROP POLICY IF EXISTS "training_environments_update" ON public.training_environments;
CREATE POLICY "training_environments_update" ON public.training_environments FOR UPDATE TO authenticated USING (instructor_uid = auth.uid()::text OR public.is_solvex_admin());
DROP POLICY IF EXISTS "training_environments_delete" ON public.training_environments;
CREATE POLICY "training_environments_delete" ON public.training_environments FOR DELETE TO authenticated USING (instructor_uid = auth.uid()::text OR public.is_solvex_admin());

DROP POLICY IF EXISTS "training_lessons_select" ON public.training_lessons;
CREATE POLICY "training_lessons_select" ON public.training_lessons FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.training_environments te WHERE te.id = env_id AND (te.visibility = 'published' OR te.instructor_uid = auth.uid()::text OR public.is_solvex_admin()))
);
DROP POLICY IF EXISTS "training_lessons_write" ON public.training_lessons;
CREATE POLICY "training_lessons_write" ON public.training_lessons FOR ALL TO authenticated USING (instructor_uid = auth.uid()::text OR public.is_solvex_admin()) WITH CHECK (instructor_uid = auth.uid()::text OR public.is_solvex_admin());

DROP POLICY IF EXISTS "training_enrollments_select" ON public.training_enrollments;
CREATE POLICY "training_enrollments_select" ON public.training_enrollments FOR SELECT TO authenticated USING (uid = auth.uid()::text OR public.is_solvex_admin());
DROP POLICY IF EXISTS "training_enrollments_write" ON public.training_enrollments;
CREATE POLICY "training_enrollments_write" ON public.training_enrollments FOR ALL TO authenticated USING (uid = auth.uid()::text) WITH CHECK (uid = auth.uid()::text);

-- 6. STORAGE PARA IMAGENS (AVATARES, CAPAS, POSTS E TREINAMENTOS)
INSERT INTO storage.buckets (id, name, public)
VALUES ('solvex-media', 'solvex-media', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "solvex_media_public_read" ON storage.objects;
CREATE POLICY "solvex_media_public_read"
ON storage.objects FOR SELECT
USING (bucket_id = 'solvex-media');

DROP POLICY IF EXISTS "solvex_media_auth_upload" ON storage.objects;
CREATE POLICY "solvex_media_auth_upload"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'solvex-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE OR REPLACE FUNCTION public.protect_ide_project_ownership()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.uid <> OLD.uid THEN
    RAISE EXCEPTION 'Não é permitido transferir a propriedade do projeto.';
  END IF;

  IF OLD.uid <> auth.uid()::text AND NOT public.is_solvex_admin() THEN
    -- Collaborators can only edit project files/content, never visibility, name, or permissions
    IF OLD.visibility <> 'public' OR OLD.allow_collab_edit IS NOT TRUE THEN
      RAISE EXCEPTION 'Este projeto não permite edição colaborativa.';
    END IF;
    NEW.visibility := OLD.visibility;
    NEW.allow_collab_edit := OLD.allow_collab_edit;
    NEW.post_id := OLD.post_id;
    NEW.name := OLD.name;
    NEW.description := OLD.description;
  END IF;

  IF NEW.visibility NOT IN ('private', 'public') THEN
    NEW.visibility := 'private';
  END IF;
  IF NEW.visibility = 'private' THEN
    NEW.allow_collab_edit := FALSE;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_ide_project_ownership ON public.ide_projects;
CREATE TRIGGER trg_protect_ide_project_ownership
BEFORE UPDATE ON public.ide_projects
FOR EACH ROW
EXECUTE FUNCTION public.protect_ide_project_ownership();

DROP POLICY IF EXISTS "ide_projects_owner" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_select" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_insert" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_update" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_delete" ON public.ide_projects;

CREATE POLICY "ide_projects_select"
ON public.ide_projects FOR SELECT TO authenticated
USING (
  uid = auth.uid()::text
  OR visibility = 'public'
  OR public.is_solvex_admin()
);

CREATE POLICY "ide_projects_insert"
ON public.ide_projects FOR INSERT TO authenticated
WITH CHECK (uid = auth.uid()::text);

CREATE POLICY "ide_projects_update"
ON public.ide_projects FOR UPDATE TO authenticated
USING (
  uid = auth.uid()::text
  OR (visibility = 'public' AND allow_collab_edit = TRUE)
  OR public.is_solvex_admin()
)
WITH CHECK (
  uid = auth.uid()::text
  OR (visibility = 'public' AND allow_collab_edit = TRUE)
  OR public.is_solvex_admin()
);

CREATE POLICY "ide_projects_delete"
ON public.ide_projects FOR DELETE TO authenticated
USING (
  uid = auth.uid()::text
  OR public.is_solvex_admin()
);

DROP POLICY IF EXISTS "solvex_media_auth_delete" ON storage.objects;
CREATE POLICY "solvex_media_auth_delete"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'solvex-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 7. LIMPEZA AUTOMÁTICA EM SEGUNDO PLANO (MÍDIAS TEMPORÁRIAS DE 5H)
CREATE OR REPLACE FUNCTION public.system_cleanup_expired_direct_messages()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INTEGER := 0;
  v_conv TEXT;
  v_latest_msg TEXT;
  v_latest_sender TEXT;
  v_touched_convs TEXT[];
BEGIN
  WITH deleted AS (
    DELETE FROM public.direct_messages dm
    WHERE dm.viewed = TRUE
      AND COALESCE(dm.read_at, dm.created_at) <= NOW() - INTERVAL '5 hours'
    RETURNING dm.conversation_id, dm.from_uid, dm.text
  ),
  queued_media AS (
    INSERT INTO public.expired_media_queue (owner_uid, storage_path)
    SELECT
      d.from_uid,
      (regexp_match(d.text, '/storage/v1/object/public/solvex-media/([^\]\s?]+)'))[1]
    FROM deleted d
    WHERE d.text LIKE '%/storage/v1/object/public/solvex-media/%'
      AND (regexp_match(d.text, '/storage/v1/object/public/solvex-media/([^\]\s?]+)'))[1] IS NOT NULL
  )
  SELECT
    COUNT(*)::INTEGER,
    ARRAY(SELECT DISTINCT conversation_id FROM deleted)
  INTO v_deleted, v_touched_convs
  FROM deleted;

  IF v_deleted > 0 AND v_touched_convs IS NOT NULL THEN
    FOREACH v_conv IN ARRAY v_touched_convs LOOP
      v_latest_msg := NULL;
      v_latest_sender := NULL;

      SELECT dm.text, dm.from_uid
      INTO v_latest_msg, v_latest_sender
      FROM public.direct_messages dm
      WHERE dm.conversation_id = v_conv
      ORDER BY dm.created_at DESC
      LIMIT 1;

      UPDATE public.conversations
      SET
        last_message = COALESCE(LEFT(v_latest_msg, 140), ''),
        last_sender_uid = COALESCE(v_latest_sender, last_sender_uid)
      WHERE id = v_conv;
    END LOOP;
  END IF;

  RETURN COALESCE(v_deleted, 0);
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('solvex_cleanup_expired_dm');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
    PERFORM cron.schedule(
      'solvex_cleanup_expired_dm',
      '*/15 * * * *',
      'SELECT public.system_cleanup_expired_direct_messages();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;

-- 7B. LIVES ONLINE (TRANSMISSÕES EM TEMPO REAL)
CREATE TABLE IF NOT EXISTS public.live_streams (
  id SERIAL PRIMARY KEY,
  room_id TEXT NOT NULL UNIQUE,
  host_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Geral',
  quality_preset TEXT NOT NULL DEFAULT '1080p30',
  source_mode TEXT NOT NULL DEFAULT 'camera',
  status TEXT NOT NULL DEFAULT 'live',
  viewer_count INTEGER NOT NULL DEFAULT 1,
  likes_count INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_live_streams_status_started ON public.live_streams (status, started_at DESC);

CREATE TABLE IF NOT EXISTS public.live_stream_messages (
  id SERIAL PRIMARY KEY,
  room_id TEXT NOT NULL,
  author_uid TEXT NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_stream_messages_room_created ON public.live_stream_messages (room_id, created_at ASC);

ALTER TABLE public.live_streams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_stream_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "live_streams_select" ON public.live_streams;
CREATE POLICY "live_streams_select" ON public.live_streams FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "live_streams_insert" ON public.live_streams;
CREATE POLICY "live_streams_insert" ON public.live_streams FOR INSERT TO authenticated WITH CHECK (host_uid = auth.uid()::text);
DROP POLICY IF EXISTS "live_streams_update" ON public.live_streams;
CREATE POLICY "live_streams_update" ON public.live_streams FOR UPDATE TO authenticated USING (host_uid = auth.uid()::text OR public.is_solvex_admin());
DROP POLICY IF EXISTS "live_streams_delete" ON public.live_streams;
CREATE POLICY "live_streams_delete" ON public.live_streams FOR DELETE TO authenticated USING (host_uid = auth.uid()::text OR public.is_solvex_admin());

DROP POLICY IF EXISTS "live_stream_messages_select" ON public.live_stream_messages;
CREATE POLICY "live_stream_messages_select" ON public.live_stream_messages FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "live_stream_messages_insert" ON public.live_stream_messages;
CREATE POLICY "live_stream_messages_insert" ON public.live_stream_messages FOR INSERT TO authenticated WITH CHECK (author_uid = auth.uid()::text);
DROP POLICY IF EXISTS "live_stream_messages_delete" ON public.live_stream_messages;
CREATE POLICY "live_stream_messages_delete" ON public.live_stream_messages FOR DELETE TO authenticated USING (
  author_uid = auth.uid()::text
  OR public.is_solvex_admin()
  OR EXISTS (
    SELECT 1 FROM public.live_streams ls
    WHERE ls.room_id = live_stream_messages.room_id
      AND ls.host_uid = auth.uid()::text
  )
);

CREATE OR REPLACE FUNCTION public.increment_live_likes_rpc(p_room_id TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_likes INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  UPDATE public.live_streams
  SET likes_count = likes_count + 1
  WHERE room_id = p_room_id
  RETURNING likes_count INTO v_likes;

  RETURN COALESCE(v_likes, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_live_likes_rpc(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.end_live_stream_rpc(p_room_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  UPDATE public.live_streams
  SET status = 'ended', ended_at = NOW(), viewer_count = 0
  WHERE room_id = p_room_id
    AND (host_uid = auth.uid()::text OR public.is_solvex_admin());
END;
$$;

GRANT EXECUTE ON FUNCTION public.end_live_stream_rpc(TEXT) TO authenticated;

-- 8. RECARREGAR CACHE DO ESQUEMA POSTGREST
NOTIFY pgrst, 'reload schema';
