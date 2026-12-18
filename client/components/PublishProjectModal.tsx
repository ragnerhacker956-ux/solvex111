import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { IdeProject, IdeProjectVisibility } from '../lib/ideTemplates';
import {
  getShareModeFromProject,
  IDE_COLLAB_MIGRATION_SQL,
  type ProjectShareMode,
} from '../lib/ideProjectMeta';
import { verifyIdeCollabSchema } from '../lib/solvexApi';
import { VALID_CATEGORIES } from '../lib/validation';
import type { PostCategory } from '../types/solvex';

interface PublishProjectModalProps {
  open: boolean;
  project: IdeProject;
  activeFilePath: string;
  collabSupported: boolean | null;
  onCollabSchemaDetected?: (ready: boolean) => void;
  onClose: () => void;
  onPublish: (params: {
    description: string;
    category: PostCategory;
    visibility: IdeProjectVisibility;
    allowCollabEdit: boolean;
    includeCodeSnippet: boolean;
  }) => Promise<{ postId: string; collabSchemaReady: boolean }>;
  onSavePermissionsOnly: (params: {
    description: string;
    visibility: IdeProjectVisibility;
    allowCollabEdit: boolean;
  }) => Promise<void>;
}

const SHARE_OPTIONS: {
  id: ProjectShareMode;
  icon: string;
  title: string;
  subtitle: string;
  visibility: IdeProjectVisibility;
  allowCollabEdit: boolean;
}[] = [
  {
    id: 'private',
    icon: 'fa-lock',
    title: 'Privado (Somente eu)',
    subtitle:
      'Publica o resumo no Feed, mas o código completo continua bloqueado para outros membros.',
    visibility: 'private',
    allowCollabEdit: false,
  },
  {
    id: 'public-read',
    icon: 'fa-eye',
    title: 'Público (Leitura e cópia)',
    subtitle:
      'Outros membros podem abrir, executar, baixar e copiar sem alterar seu original.',
    visibility: 'public',
    allowCollabEdit: false,
  },
  {
    id: 'public-collab',
    icon: 'fa-users-gear',
    title: 'Público (Edição colaborativa)',
    subtitle:
      'Outros membros podem abrir, editar e salvar alterações diretamente neste projeto.',
    visibility: 'public',
    allowCollabEdit: true,
  },
];

export const PublishProjectModal: React.FC<PublishProjectModalProps> = ({
  open,
  project,
  activeFilePath,
  collabSupported,
  onCollabSchemaDetected,
  onClose,
  onPublish,
  onSavePermissionsOnly,
}) => {
  const [shareMode, setShareMode] = useState<ProjectShareMode>(() =>
    getShareModeFromProject(project.visibility, project.allowCollabEdit)
  );
  const [description, setDescription] = useState(project.description || '');
  const [category, setCategory] = useState<PostCategory>('AppSec & Código');
  const [includeCodeSnippet, setIncludeCodeSnippet] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishedPostId, setPublishedPostId] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [checkingSchema, setCheckingSchema] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const recheckSchema = async () => {
    setCheckingSchema(true);
    const res = await verifyIdeCollabSchema();
    setCheckingSchema(false);
    if (res.ready) {
      setSchemaMissing(false);
      onCollabSchemaDetected?.(true);
    } else if (res.missingSchema) {
      setSchemaMissing(true);
      onCollabSchemaDetected?.(false);
    }
  };

  const copyMigrationSql = async () => {
    try {
      await navigator.clipboard.writeText(IDE_COLLAB_MIGRATION_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2600);
    } catch {
      setError('Não foi possível copiar automaticamente. Use o arquivo supabase/ide_collab_patch.sql.');
    }
  };

  useEffect(() => {
    if (!open) return;
    setShareMode(getShareModeFromProject(project.visibility, project.allowCollabEdit));
    setDescription(project.description || '');
    setError(null);
    setPublishedPostId(null);
    setSchemaMissing(collabSupported === false);
    void recheckSchema();
  }, [open, project.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !savingPerms) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, savingPerms, submitting]);

  if (!open) return null;

  const selectedOpt = SHARE_OPTIONS.find((opt) => opt.id === shareMode) || SHARE_OPTIONS[0];

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await onPublish({
        description: description.trim(),
        category,
        visibility: selectedOpt.visibility,
        allowCollabEdit: selectedOpt.allowCollabEdit,
        includeCodeSnippet,
      });
      setPublishedPostId(res.postId);
      setSchemaMissing(!res.collabSchemaReady);
      onCollabSchemaDetected?.(res.collabSchemaReady);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível publicar o projeto agora.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePermissions = async () => {
    setError(null);
    setSavingPerms(true);
    try {
      await onSavePermissionsOnly({
        description: description.trim(),
        visibility: selectedOpt.visibility,
        allowCollabEdit: selectedOpt.allowCollabEdit,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível atualizar as permissões.'
      );
    } finally {
      setSavingPerms(false);
    }
  };

  return (
    <div
      className="sx-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sx-publish-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting && !savingPerms) onClose();
      }}
    >
      <div className="sx-publish-modal">
        <div className="sx-publish-modal-head">
          <div className="min-w-0">
            <h2 id="sx-publish-modal-title" className="h6 mb-1 fw-bold text-light">
              Publicar Projeto
            </h2>
            <div className="small text-secondary text-truncate">
              {project.name} · {project.files.length}{' '}
              {project.files.length === 1 ? 'arquivo' : 'arquivos'}
            </div>
          </div>
          <button
            type="button"
            className="sx-ide-mini-btn"
            aria-label="Fechar janela"
            onClick={onClose}
            disabled={submitting || savingPerms}
          >
            <i className="fa fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="sx-publish-modal-body">
          {publishedPostId ? (
            <div className="text-center py-3">
              <div className="mb-3" style={{ fontSize: 38, color: '#22c55e' }}>
                <i className="fa fa-circle-check" aria-hidden="true" />
              </div>
              <h3 className="h5 fw-bold text-light mb-2">Projeto publicado no Feed!</h3>
              <p className="small text-secondary mb-3">
                Permissão atual:{' '}
                <strong className="text-light">{selectedOpt.title}</strong>. Você pode mudar a
                privacidade a qualquer momento clicando em <strong>Publicar</strong>.
              </p>
              {schemaMissing && (
                <div className="alert alert-warning py-2 px-3 small text-start mb-3">
                  <div className="mb-2">
                    <i className="fa fa-database me-2" aria-hidden="true" />
                    Faltam as colunas de colaboração no Supabase. Copie o patch rápido, execute no
                    SQL Editor e clique em <strong>Verificar novamente</strong>.
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-warning btn-sm fw-semibold text-dark"
                      onClick={() => void copyMigrationSql()}
                    >
                      <i
                        className={`fa ${copiedSql ? 'fa-check' : 'fa-copy'} me-1`}
                        aria-hidden="true"
                      />
                      {copiedSql ? 'SQL copiado!' : 'Copiar SQL'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={checkingSchema}
                      onClick={() => void recheckSchema()}
                    >
                      {checkingSchema ? 'Verificando...' : 'Verificar novamente'}
                    </button>
                  </div>
                </div>
              )}
              <div className="sx-publish-actions justify-content-center">
                <Link
                  to={`/post/view/${publishedPostId}`}
                  className="btn btn-primary px-3"
                  onClick={onClose}
                >
                  <i className="fa fa-arrow-up-right-from-square me-2" aria-hidden="true" />
                  Ver Publicação
                </Link>
                <button type="button" className="btn btn-secondary px-3" onClick={onClose}>
                  Voltar ao Editor
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePublishSubmit}>
              {error && (
                <div className="alert alert-danger py-2 px-3 small mb-3" role="alert">
                  <i className="fa fa-triangle-exclamation me-2" aria-hidden="true" />
                  {error}
                </div>
              )}

              {schemaMissing && (
                <div className="alert alert-warning py-2 px-3 small mb-3">
                  <div className="mb-2">
                    <i className="fa fa-circle-info me-2" aria-hidden="true" />
                    Faltam as colunas de colaboração no Supabase (<code>ide_projects</code> e{' '}
                    <code>posts.project_id</code>). Você já pode publicar normalmente e ativar a
                    edição em conjunto rodando o patch rápido no SQL Editor.
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-warning btn-sm fw-semibold text-dark"
                      onClick={() => void copyMigrationSql()}
                    >
                      <i
                        className={`fa ${copiedSql ? 'fa-check' : 'fa-copy'} me-1`}
                        aria-hidden="true"
                      />
                      {copiedSql ? 'SQL copiado!' : 'Copiar SQL'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={checkingSchema}
                      onClick={() => void recheckSchema()}
                    >
                      {checkingSchema ? 'Verificando...' : 'Verificar'}
                    </button>
                  </div>
                </div>
              )}

              <fieldset className="mb-3">
                <legend className="form-label small fw-semibold text-light mb-2">
                  Quem pode acessar e editar?
                </legend>
                <div className="sx-share-options">
                  {SHARE_OPTIONS.map((opt) => {
                    const selected = shareMode === opt.id;
                    return (
                      <label
                        key={opt.id}
                        className={`sx-share-option ${selected ? 'selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="project-share-mode"
                          value={opt.id}
                          checked={selected}
                          onChange={() => setShareMode(opt.id)}
                          className="visually-hidden"
                        />
                        <i
                          className={`fa ${opt.icon} sx-share-option-icon`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="fw-semibold text-light small">{opt.title}</div>
                          <div className="sx-share-option-sub">{opt.subtitle}</div>
                        </div>
                        <span
                          className={`sx-share-radio-dot ${selected ? 'checked' : ''}`}
                          aria-hidden="true"
                        />
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="mb-3">
                <label htmlFor="sx-publish-desc" className="form-label small text-secondary">
                  Descrição (aparece no Feed)
                </label>
                <textarea
                  id="sx-publish-desc"
                  className="form-control sx-auth-input"
                  rows={2}
                  maxLength={280}
                  placeholder="Explique o que seu código faz ou que ajuda procura..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <div className="d-flex justify-content-end small text-secondary mt-1">
                  {description.length}/280
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-sm-6">
                  <label htmlFor="sx-publish-cat" className="form-label small text-secondary">
                    Categoria no Feed
                  </label>
                  <select
                    id="sx-publish-cat"
                    className="form-select sx-auth-input"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PostCategory)}
                  >
                    {VALID_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-sm-6 d-flex align-items-end">
                  <label className="sx-auth-consent mb-2">
                    <input
                      type="checkbox"
                      checked={includeCodeSnippet}
                      onChange={(e) => setIncludeCodeSnippet(e.target.checked)}
                    />
                    <span>
                      Mostrar prévia de <strong className="text-light">{activeFilePath}</strong>
                    </span>
                  </label>
                </div>
              </div>

              <div className="sx-publish-actions pt-3 border-top border-secondary border-opacity-25">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting || savingPerms}
                  onClick={handleSavePermissions}
                >
                  {savingPerms ? 'Salvando...' : 'Só Salvar Permissões'}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary fw-semibold"
                  disabled={submitting || savingPerms}
                >
                  <i
                    className={`fa ${submitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'} me-2`}
                    aria-hidden="true"
                  />
                  {submitting ? 'Publicando...' : 'Publicar no Feed'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
