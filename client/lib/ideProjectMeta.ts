export type ProjectShareMode = 'private' | 'public-read' | 'public-collab';

export interface PostProjectMeta {
  projectId: string;
  modeHint?: ProjectShareMode;
  nameHint?: string;
  cleanText: string;
}

const MARKER_REGEX = /\n?\[\[sx_proj:([a-zA-Z0-9_-]{3,80})(?:\|([a-z-]+))?(?:\|([^\]]{0,80}))?\]\]\s*$/;

export function getShareModeFromProject(
  visibility?: 'private' | 'public',
  allowCollabEdit?: boolean
): ProjectShareMode {
  if (visibility !== 'public') return 'private';
  return allowCollabEdit ? 'public-collab' : 'public-read';
}

export function getShareModeLabel(mode: ProjectShareMode): string {
  switch (mode) {
    case 'public-collab':
      return 'Público · Edição colaborativa';
    case 'public-read':
      return 'Público · Leitura e cópia';
    default:
      return 'Privado · Somente autor';
  }
}

export function encodeProjectMarker(
  projectId: string,
  mode: ProjectShareMode,
  projectName: string
): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  const safeName = projectName.replace(/[\[\]|]/g, '').trim().slice(0, 70);
  return `[[sx_proj:${safeId}|${mode}|${safeName}]]`;
}

export function extractProjectMetaFromPost(post: {
  projectId?: string;
  text: string;
}): PostProjectMeta | null {
  const rawText = post.text || '';
  const match = rawText.match(MARKER_REGEX);
  const cleanText = match ? rawText.replace(MARKER_REGEX, '').trimEnd() : rawText;

  if (post.projectId && post.projectId.trim()) {
    const modeRaw = match?.[2];
    const modeHint: ProjectShareMode | undefined =
      modeRaw === 'private' || modeRaw === 'public-read' || modeRaw === 'public-collab'
        ? modeRaw
        : undefined;
    return {
      projectId: post.projectId.trim(),
      modeHint,
      nameHint: match?.[3]?.trim() || undefined,
      cleanText,
    };
  }

  if (match && match[1]) {
    const modeRaw = match[2];
    const modeHint: ProjectShareMode | undefined =
      modeRaw === 'private' || modeRaw === 'public-read' || modeRaw === 'public-collab'
        ? modeRaw
        : undefined;
    return {
      projectId: match[1],
      modeHint,
      nameHint: match[3]?.trim() || undefined,
      cleanText,
    };
  }

  return null;
}

export function stripProjectMarker(text: string): string {
  return (text || '').replace(MARKER_REGEX, '').trimEnd();
}

export const IDE_COLLAB_MIGRATION_SQL = `-- Solvex: Ativar projetos públicos, publicação no Feed e edição colaborativa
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

ALTER TABLE public.ide_projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ide_projects_owner" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_select" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_insert" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_update" ON public.ide_projects;
DROP POLICY IF EXISTS "ide_projects_delete" ON public.ide_projects;

CREATE POLICY "ide_projects_select"
ON public.ide_projects FOR SELECT TO authenticated
USING (uid = auth.uid()::text OR visibility = 'public' OR public.is_solvex_admin());

CREATE POLICY "ide_projects_insert"
ON public.ide_projects FOR INSERT TO authenticated
WITH CHECK (uid = auth.uid()::text);

CREATE POLICY "ide_projects_update"
ON public.ide_projects FOR UPDATE TO authenticated
USING (uid = auth.uid()::text OR (visibility = 'public' AND allow_collab_edit = TRUE) OR public.is_solvex_admin())
WITH CHECK (uid = auth.uid()::text OR (visibility = 'public' AND allow_collab_edit = TRUE) OR public.is_solvex_admin());

CREATE POLICY "ide_projects_delete"
ON public.ide_projects FOR DELETE TO authenticated
USING (uid = auth.uid()::text OR public.is_solvex_admin());

NOTIFY pgrst, 'reload schema';`;
