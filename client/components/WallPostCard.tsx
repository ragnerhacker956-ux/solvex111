import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  addPostComment,
  deletePostComment,
  deleteWallPost,
  fetchIdeProjectById,
  toggleCommentReaction,
  togglePostReaction,
  updateWallPost,
} from '../lib/solvexApi';
import {
  extractProjectMetaFromPost,
  getShareModeFromProject,
  getShareModeLabel,
  type ProjectShareMode,
} from '../lib/ideProjectMeta';
import { getRankInfo } from '../lib/ranks';
import {
  formatReadableError,
  friendlyTime,
  LIMITS,
  REACTION_META,
  REACTION_PICKER_ORDER,
} from '../lib/validation';
import { RankBadge, RankStars, UserAvatar } from './UserIdentity';
import { ReactionIcon } from './ReactionIcons';
import { ReportModal } from './ReportModal';
import type { EnrichedComment, EnrichedPost, ReactionType } from '../types/solvex';

interface LinkedProjectStatus {
  name: string;
  filesCount: number;
  mode: ProjectShareMode;
  isOwner: boolean;
  canOpen: boolean;
}

const linkedProjectCache = new Map<
  string,
  { value: LinkedProjectStatus | null; ts: number }
>();
const LINKED_PROJECT_TTL_MS = 15_000;

interface WallPostCardProps {
  item: EnrichedPost;
  canModerate?: boolean;
  defaultExpanded?: boolean;
  onRefresh: () => Promise<void> | void;
}

interface ReplyTargetState {
  rootCommentId: string;
  mentionUsername: string;
  authorName: string;
}

export const WallPostCard: React.FC<WallPostCardProps> = ({
  item,
  canModerate = false,
  defaultExpanded = false,
  onRefresh,
}) => {
  const { profile, isAdmin } = useAuth();
  const {
    post,
    author,
    targetOwner,
    targetGroup,
    taggedFriends,
    comments,
    reactionCounts,
    viewerReaction,
  } = item;

  const commentInputRef = useRef<HTMLInputElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const reactionRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const [replyTarget, setReplyTarget] = useState<ReplyTargetState | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const [showAllComments, setShowAllComments] = useState(defaultExpanded);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [commentsOpen, setCommentsOpen] = useState(defaultExpanded);

  const [reacting, setReacting] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [optReaction, setOptReaction] = useState<ReactionType | null | undefined>(undefined);
  const [optCounts, setOptCounts] = useState<Partial<Record<ReactionType, number>> | null>(null);

  const [commentLikeOverrides, setCommentLikeOverrides] = useState<
    Record<string, { liked: boolean; delta: number }>
  >({});

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [codeExpanded, setCodeExpanded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.text);
  const [editCode, setEditCode] = useState(post.codeSnippet);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [linkedProject, setLinkedProject] = useState<LinkedProjectStatus | null>(null);

  const projectMeta = useMemo(
    () => extractProjectMetaFromPost({ projectId: post.projectId, text: post.text }),
    [post.projectId, post.text]
  );

  useEffect(() => {
    if (!projectMeta?.projectId) {
      setLinkedProject(null);
      return;
    }
    const cacheKey = `${profile?.uid || 'anon'}:${projectMeta.projectId}`;
    const cached = linkedProjectCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < LINKED_PROJECT_TTL_MS) {
      setLinkedProject(cached.value);
      return;
    }
    let active = true;
    void fetchIdeProjectById(projectMeta.projectId).then((res) => {
      if (!active) return;
      if (!res) {
        const fallbackStatus: LinkedProjectStatus = {
          name: projectMeta.nameHint || 'Projeto Solvex Studio',
          filesCount: 0,
          mode: projectMeta.modeHint || 'private',
          isOwner: profile?.uid === post.authorUid,
          canOpen: profile?.uid === post.authorUid,
        };
        linkedProjectCache.set(cacheKey, { value: fallbackStatus, ts: Date.now() });
        setLinkedProject(fallbackStatus);
        return;
      }
      const nextStatus: LinkedProjectStatus = {
        name: res.project.name,
        filesCount: res.project.files.length,
        mode: getShareModeFromProject(res.project.visibility, res.project.allowCollabEdit),
        isOwner: res.isOwner,
        canOpen: res.isOwner || res.project.visibility === 'public',
      };
      linkedProjectCache.set(cacheKey, { value: nextStatus, ts: Date.now() });
      setLinkedProject(nextStatus);
    });
    return () => {
      active = false;
    };
  }, [projectMeta, post.authorUid, profile?.uid]);

  // Sync optimistic overrides when fresh server data arrives
  useEffect(() => {
    setOptReaction(undefined);
    setOptCounts(null);
  }, [viewerReaction, reactionCounts]);

  useEffect(() => {
    setCommentLikeOverrides({});
  }, [comments]);

  useEffect(() => {
    if (!reactionsOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (reactionRef.current && !reactionRef.current.contains(e.target as Node)) {
        setReactionsOpen(false);
      }
    };
    document.addEventListener('click', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('click', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [reactionsOpen]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  useEffect(() => {
    if (replyTarget) {
      window.setTimeout(() => {
        replyInputRef.current?.focus();
      }, 30);
    }
  }, [replyTarget]);

  const { rootComments, repliesByRootId } = useMemo(() => {
    const idSet = new Set(comments.map((c) => c.id));
    const roots: EnrichedComment[] = [];
    const repliesMap = new Map<string, EnrichedComment[]>();

    for (const c of comments) {
      if (c.parentCommentId && idSet.has(c.parentCommentId)) {
        const list = repliesMap.get(c.parentCommentId) || [];
        list.push(c);
        repliesMap.set(c.parentCommentId, list);
      } else {
        roots.push(c);
      }
    }
    return { rootComments: roots, repliesByRootId: repliesMap };
  }, [comments]);

  if (!profile) return null;

  const canManage =
    profile.uid === post.authorUid || profile.uid === post.ownerUid || canModerate || isAdmin;

  const activeViewerReaction = optReaction !== undefined ? optReaction : viewerReaction;
  const activeReactionCounts = optCounts || reactionCounts;

  const activeReactionEntries = (
    Object.entries(activeReactionCounts) as [ReactionType, number][]
  )
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  const totalReactions = activeReactionEntries.reduce((acc, [, count]) => acc + count, 0);

  const visibleRootComments =
    showAllComments || rootComments.length <= 2
      ? rootComments
      : rootComments.slice(rootComments.length - 2);
  const hiddenRootCount = Math.max(0, rootComments.length - visibleRootComments.length);

  const handleReact = async (subtype: ReactionType) => {
    if (reacting) return;

    const prevReaction = activeViewerReaction;
    const nextReaction: ReactionType | null = prevReaction === subtype ? null : subtype;
    const nextCounts: Partial<Record<ReactionType, number>> = { ...activeReactionCounts };
    if (prevReaction) {
      nextCounts[prevReaction] = Math.max(0, (nextCounts[prevReaction] || 1) - 1);
    }
    if (nextReaction) {
      nextCounts[nextReaction] = (nextCounts[nextReaction] || 0) + 1;
    }

    setOptReaction(nextReaction);
    setOptCounts(nextCounts);
    setReacting(true);
    setErrorMsg(null);
    try {
      await togglePostReaction(post.id, subtype);
    } catch (err) {
      setOptReaction(undefined);
      setOptCounts(null);
      setErrorMsg(formatReadableError(err));
    } finally {
      setReacting(false);
    }
  };

  const handleToggleCommentLike = async (comment: EnrichedComment) => {
    const currentlyLiked = commentLikeOverrides[comment.id]
      ? commentLikeOverrides[comment.id].liked
      : Boolean(comment.viewerReaction);

    const nextLiked = !currentlyLiked;
    setCommentLikeOverrides((prev) => ({
      ...prev,
      [comment.id]: {
        liked: nextLiked,
        delta: nextLiked
          ? comment.viewerReaction
            ? 0
            : 1
          : comment.viewerReaction
            ? -1
            : 0,
      },
    }));

    setErrorMsg(null);
    try {
      await toggleCommentReaction(comment.id, 'like');
    } catch (err) {
      setCommentLikeOverrides((prev) => {
        const clone = { ...prev };
        delete clone[comment.id];
        return clone;
      });
      setErrorMsg(formatReadableError(err));
    }
  };

  const handleOpenReply = (rootId: string, targetComment: EnrichedComment) => {
    setCommentsOpen(true);
    setExpandedThreads((prev) => ({ ...prev, [rootId]: true }));
    const isChild = targetComment.id !== rootId;
    setReplyTarget({
      rootCommentId: rootId,
      mentionUsername: targetComment.author.username,
      authorName: targetComment.author.fullname,
    });
    setReplyText(isChild ? `@${targetComment.author.username} ` : '');
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    setErrorMsg(null);
    try {
      await addPostComment(post.id, commentText, null);
      setCommentText('');
      setShowAllComments(true);
      await onRefresh();
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget || !replyText.trim() || submittingReply) return;
    setSubmittingReply(true);
    setErrorMsg(null);
    const rootId = replyTarget.rootCommentId;
    try {
      await addPostComment(post.id, replyText, rootId);
      setReplyText('');
      setReplyTarget(null);
      setExpandedThreads((prev) => ({ ...prev, [rootId]: true }));
      await onRefresh();
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setErrorMsg(null);
    try {
      await deletePostComment(post.id, commentId);
      await onRefresh();
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    }
  };

  const handleDeletePost = async () => {
    setErrorMsg(null);
    try {
      await deleteWallPost(post.id);
      setConfirmDeletePost(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      await updateWallPost(post.id, editText, editCode);
      setEditing(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCopyPermalink = async () => {
    const url = `${window.location.origin}/post/view/${post.id}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = url;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        document.body.removeChild(tmp);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setErrorMsg('Não foi possível copiar o link automaticamente.');
    }
  };

  const handleCopyCode = async () => {
    if (!post.codeSnippet) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(post.codeSnippet);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = post.codeSnippet;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        document.body.removeChild(tmp);
      }
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setErrorMsg('Não foi possível copiar o trecho de código.');
    }
  };

  const handleFocusComment = () => {
    setCommentsOpen(true);
    window.setTimeout(() => {
      commentInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      commentInputRef.current?.focus();
    }, 40);
  };

  const renderCommentNode = (c: EnrichedComment, rootId: string, isReply: boolean) => {
    const override = commentLikeOverrides[c.id];
    const isLiked = override ? override.liked : Boolean(c.viewerReaction);
    const totalLikes = Math.max(0, c.totalReactions + (override ? override.delta : 0));
    const canDeleteComment =
      profile.uid === c.authorUid || profile.uid === post.authorUid || canModerate || isAdmin;

    return (
      <div key={c.id} className="sx-comment-row">
        <UserAvatar
          user={c.author}
          size={isReply ? 26 : 32}
          className="rounded-circle object-fit-cover flex-shrink-0 mt-1"
        />
        <div className="sx-comment-body-wrap">
          <div className="sx-comment-bubble">
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <Link to={`/u/${c.author.username}`} className="fw-semibold small text-light">
                {c.author.fullname}
              </Link>
              <RankBadge xp={c.author.xp} compact />
            </div>
            <div className="sx-comment-text">
              {c.text}
              {totalLikes > 0 && (
                <span className="sx-comment-react-chip tabular-nums" title="Curtidas no comentário">
                  <span>👍</span>
                  <span>{totalLikes}</span>
                </span>
              )}
            </div>
          </div>

          <div className="sx-comment-actions">
            <button
              type="button"
              className={`sx-comment-action-link ${isLiked ? 'reacted' : ''}`}
              onClick={() => handleToggleCommentLike(c)}
            >
              {isLiked ? 'Curtiu' : 'Curtir'}
            </button>
            <button
              type="button"
              className="sx-comment-action-link"
              onClick={() => handleOpenReply(rootId, c)}
            >
              Responder
            </button>
            <span className="sx-mono" style={{ fontSize: 11 }}>
              {friendlyTime(c.createdAt)}
            </span>
            {canDeleteComment && (
              <button
                type="button"
                className="sx-comment-action-link text-danger"
                onClick={() => handleDeleteComment(c.id)}
              >
                Excluir
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <article className="sx-card sx-post-card mb-3">
        <div className="sx-card-body pb-3">
          {/* Crisp 2-Line Post Header */}
          <div className="d-flex align-items-center justify-content-between gap-2">
            <div className="d-flex align-items-center gap-2 gap-sm-3 flex-grow-1 min-w-0">
              <UserAvatar
                user={author}
                size={44}
                className="rounded-circle object-fit-cover flex-shrink-0"
              />
              <div className="min-w-0 flex-grow-1">
                <div className="d-flex align-items-center gap-2 min-w-0">
                  <Link
                    to={`/u/${author.username}`}
                    className="fw-bold text-light text-truncate"
                    style={{ fontSize: 15.5, lineHeight: 1.25 }}
                  >
                    {author.fullname}
                  </Link>
                  <span
                    className="flex-shrink-0 d-inline-flex align-items-center"
                    title={getRankInfo(author.xp).current.title}
                  >
                    <RankStars rank={getRankInfo(author.xp).current} size={13} />
                  </span>
                </div>
                <div className="sx-svx-post-meta mt-0">
                  <span className="text-truncate" style={{ maxWidth: 180 }}>
                    {targetGroup ? targetGroup.title : getRankInfo(author.xp).current.title}
                  </span>
                  <span aria-hidden="true">·</span>
                  <Link to={`/post/view/${post.id}`} className="text-secondary text-nowrap">
                    {friendlyTime(post.createdAt)}
                  </Link>
                  <span aria-hidden="true">·</span>
                  <span
                    className="flex-shrink-0"
                    title={post.access === 2 ? 'Público' : 'Apenas Conexões'}
                    aria-label={post.access === 2 ? 'Público' : 'Apenas Conexões'}
                  >
                    <i
                      className={`fa ${
                        post.access === 2 ? 'fa-globe-americas' : 'fa-user-friends'
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </div>
            </div>

            {(canManage || post.authorUid !== profile.uid) && (
              <div className="dropdown flex-shrink-0">
                <button
                  type="button"
                  className="sx-icon-btn sx-svx-ellipsis-btn"
                  data-bs-toggle="dropdown"
                  aria-expanded="false"
                  aria-label="Opções da publicação"
                >
                  <i className="fa fa-ellipsis" />
                </button>
                <ul className="dropdown-menu dropdown-menu-end">
                  {canManage && (
                    <>
                      <li>
                        <button
                          type="button"
                          className="dropdown-item"
                          onClick={() => {
                            setEditText(post.text);
                            setEditCode(post.codeSnippet);
                            setEditing(true);
                            setConfirmDeletePost(false);
                          }}
                        >
                          <i className="fa fa-pen me-2" />
                          Editar publicação
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          className="dropdown-item text-danger"
                          onClick={() => setConfirmDeletePost(true)}
                        >
                          <i className="fa fa-trash me-2" />
                          Excluir publicação
                        </button>
                      </li>
                    </>
                  )}
                  {post.authorUid !== profile.uid && (
                    <li>
                      <button
                        type="button"
                        className="dropdown-item text-warning"
                        onClick={() => setReportOpen(true)}
                      >
                        <i className="fa fa-flag me-2" />
                        Denunciar publicação
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {confirmDeletePost && (
            <div
              className="mt-3 p-3 rounded-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
              style={{
                background: 'rgba(220,38,38,0.1)',
                border: '1px solid rgba(220,38,38,0.35)',
              }}
            >
              <span className="small text-light">Confirmar exclusão definitiva desta publicação?</span>
              <div className="d-flex gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmDeletePost(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleDeletePost}
                >
                  Excluir
                </button>
              </div>
            </div>
          )}

          {errorMsg && <div className="alert alert-danger py-2 small mt-3 mb-0">{errorMsg}</div>}

          {/* Post Body or Edit Mode */}
          {editing ? (
            <form
              onSubmit={handleSaveEdit}
              className="mt-3 p-3 rounded-3"
              style={{ background: '#0d1118', border: '1px solid rgba(226,232,240,0.12)' }}
            >
              <div className="mb-2">
                <label className="form-label small text-secondary">Texto</label>
                <textarea
                  className="form-control"
                  rows={3}
                  maxLength={LIMITS.POST_TEXT_MAX}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                />
              </div>
              <div className="mb-3">
                <label className="form-label small text-secondary">Trecho de Código</label>
                <textarea
                  className="form-control sx-mono"
                  rows={3}
                  maxLength={LIMITS.POST_CODE_MAX}
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                />
              </div>
              <div className="d-flex gap-2 justify-content-end">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditing(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingEdit}>
                  {savingEdit ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-3">
              {(projectMeta ? projectMeta.cleanText : post.text) && (
                <p
                  className="mb-0 sx-svx-post-text"
                  style={{ whiteSpace: 'pre-line', fontSize: 15, lineHeight: 1.55 }}
                >
                  {(projectMeta ? projectMeta.cleanText : post.text)
                    .split(/(#[A-Za-zÀ-ÿ0-9_]+)/g)
                    .map((part, i) =>
                      /^#[A-Za-zÀ-ÿ0-9_]+$/.test(part) ? (
                        <Link
                          key={i}
                          to={`/search?q=${encodeURIComponent(part)}`}
                          className="sx-svx-hashtag"
                        >
                          {part}
                        </Link>
                      ) : (
                        <React.Fragment key={i}>{part}</React.Fragment>
                      )
                    )}
                </p>
              )}
              {projectMeta && (
                <div
                  className={`sx-post-project-card ${
                    (linkedProject?.mode || projectMeta.modeHint) === 'public-collab'
                      ? 'collab'
                      : ''
                  }`}
                >
                  <div className="d-flex align-items-center gap-3 min-w-0">
                    <span className="sx-post-project-icon" aria-hidden="true">
                      <i
                        className={`fa ${
                          (linkedProject?.mode || projectMeta.modeHint) === 'public-collab'
                            ? 'fa-users-gear'
                            : (linkedProject?.mode || projectMeta.modeHint) === 'public-read'
                            ? 'fa-code'
                            : 'fa-lock'
                        }`}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="fw-semibold text-light text-truncate">
                        {linkedProject?.name || projectMeta.nameHint || 'Projeto Solvex Studio'}
                      </div>
                      <div className="small text-secondary">
                        {getShareModeLabel(linkedProject?.mode || projectMeta.modeHint || 'private')}
                        {linkedProject && linkedProject.filesCount > 0 && (
                          <>
                            {' '}
                            · {linkedProject.filesCount}{' '}
                            {linkedProject.filesCount === 1 ? 'arquivo' : 'arquivos'}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex-shrink-0">
                    {linkedProject?.canOpen || profile.uid === post.authorUid ? (
                      <Link
                        to={`/editor?project=${encodeURIComponent(projectMeta.projectId)}`}
                        className={`btn btn-sm fw-semibold ${
                          (linkedProject?.mode || projectMeta.modeHint) === 'public-collab'
                            ? 'btn-success'
                            : 'btn-primary'
                        }`}
                      >
                        <i
                          className={`fa ${
                            (linkedProject?.mode || projectMeta.modeHint) === 'public-collab' &&
                            profile.uid !== post.authorUid
                              ? 'fa-pen-to-square'
                              : 'fa-up-right-from-square'
                          } me-1`}
                          aria-hidden="true"
                        />
                        {profile.uid === post.authorUid
                          ? 'Abrir no Editor'
                          : (linkedProject?.mode || projectMeta.modeHint) === 'public-collab'
                          ? 'Editar em Conjunto'
                          : 'Abrir e Copiar'}
                      </Link>
                    ) : (
                      <span className="small text-secondary">
                        <i className="fa fa-lock me-1" aria-hidden="true" />
                        Privado do autor
                      </span>
                    )}
                  </div>
                </div>
              )}
              {post.codeSnippet &&
                (() => {
                  const lineCount = post.codeSnippet.split('\n').length;
                  const isLongCode = lineCount > 8 || post.codeSnippet.length > 420;
                  const isCollapsed = isLongCode && !codeExpanded;
                  return (
                    <div className="sx-code-wrap mt-3">
                      <div className="sx-code-bar">
                        <span className="small text-secondary sx-mono">
                          Código{isLongCode ? ` · ${lineCount} linhas` : ''}
                        </span>
                        <button
                          type="button"
                          className="sx-code-copy-btn"
                          onClick={handleCopyCode}
                        >
                          <i
                            className={`fa ${copiedCode ? 'fa-check text-success' : 'fa-copy'} me-1`}
                          />
                          <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                        </button>
                      </div>
                      <div
                        className={`sx-code-preview-area ${
                          isCollapsed ? 'collapsed' : isLongCode ? 'expanded' : ''
                        }`}
                      >
                        <pre className="sx-code-block mb-0 mt-0 border-0 rounded-0">
                          <code>{post.codeSnippet}</code>
                        </pre>
                        {isCollapsed && <div className="sx-code-fade" aria-hidden="true" />}
                      </div>
                      {isLongCode && (
                        <button
                          type="button"
                          className="sx-code-toggle-btn"
                          onClick={() => setCodeExpanded((prev) => !prev)}
                          aria-expanded={codeExpanded}
                        >
                          <i
                            className={`fa ${
                              codeExpanded ? 'fa-chevron-up' : 'fa-chevron-down'
                            } me-2`}
                            aria-hidden="true"
                          />
                          {codeExpanded
                            ? 'Recolher código'
                            : `Ver código completo (${lineCount} linhas)`}
                        </button>
                      )}
                    </div>
                  );
                })()}
              {taggedFriends.length > 0 && (
                <div className="small mt-2" style={{ color: '#94a3b8' }}>
                  Com:{' '}
                  {taggedFriends.map((f, idx) => (
                    <React.Fragment key={f.uid}>
                      <Link to={`/u/${f.username}`} className="text-light fw-medium">
                        {f.fullname}
                      </Link>
                      {idx < taggedFriends.length - 1 ? ', ' : ''}
                    </React.Fragment>
                  ))}
                </div>
              )}
              {post.imageUrl && (
                <div
                  className="sx-post-image-frame"
                  onClick={() => setLightboxOpen(true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setLightboxOpen(true);
                    }
                  }}
                  aria-label="Ampliar imagem da publicação"
                >
                  <img
                    src={post.imageUrl}
                    loading="lazy"
                    decoding="async"
                    alt="Evidência ou anexo da publicação"
                  />
                </div>
              )}
            </div>
          )}

          {/* Reactions & Comments Summary Bar */}
          {(totalReactions > 0 || comments.length > 0) && (
            <div className="sx-post-counts">
              <div className="d-flex align-items-center gap-2">
                {totalReactions > 0 && (
                  <>
                    <span className="sx-reaction-stack">
                      {activeReactionEntries.slice(0, 3).map(([key]) => (
                        <span
                          key={key}
                          className={`sx-reaction-dot sx-reaction-dot--${key}`}
                          aria-hidden="true"
                        >
                          <ReactionIcon type={key} size={18} />
                        </span>
                      ))}
                    </span>
                    <span className="tabular-nums">
                      {totalReactions} {totalReactions === 1 ? 'reação' : 'reações'}
                    </span>
                  </>
                )}
              </div>
              <div>
                {comments.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-secondary text-decoration-none tabular-nums"
                    onClick={() => setCommentsOpen((v) => !v)}
                  >
                    {comments.length} comentário{comments.length === 1 ? '' : 's'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Symmetrical 3-Button Action Dock */}
          <div className="sx-post-actions mt-2">
            <div
              ref={reactionRef}
              className="sx-reaction-wrapper"
              onMouseEnter={() => {
                if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
                hoverTimerRef.current = window.setTimeout(() => {
                  setReactionsOpen(true);
                }, 260);
              }}
              onMouseLeave={() => {
                if (hoverTimerRef.current) {
                  window.clearTimeout(hoverTimerRef.current);
                  hoverTimerRef.current = null;
                }
                setReactionsOpen(false);
              }}
              onTouchStart={() => {
                longPressTimerRef.current = window.setTimeout(() => {
                  setReactionsOpen(true);
                  longPressTimerRef.current = null;
                }, 380);
              }}
              onTouchEnd={() => {
                if (longPressTimerRef.current) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
              }}
              onTouchMove={() => {
                if (longPressTimerRef.current) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
              }}
            >
              <div
                className={`sx-reactions-panel ${reactionsOpen ? 'open' : ''}`}
                role="menu"
                aria-label="Reações disponíveis"
              >
                {REACTION_PICKER_ORDER.map((rk) => {
                  const meta = REACTION_META[rk];
                  return (
                    <button
                      key={rk}
                      type="button"
                      role="menuitem"
                      className={`sx-reaction-choice sx-reaction-choice--${rk} ${
                        activeViewerReaction === rk ? 'active' : ''
                      }`}
                      onClick={() => {
                        setReactionsOpen(false);
                        handleReact(rk);
                      }}
                      disabled={reacting}
                      title={meta.label}
                      aria-label={meta.label}
                    >
                      <span className="sx-reaction-choice-icon" aria-hidden="true">
                        <ReactionIcon type={rk} size={34} />
                      </span>
                      <span className="sx-reaction-choice-label">{meta.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className={`sx-post-action-btn post-control-like ${
                  activeViewerReaction ? 'reacted' : ''
                }`}
                onClick={() => {
                  if (reactionsOpen) {
                    setReactionsOpen(false);
                    return;
                  }
                  handleReact(activeViewerReaction || 'like');
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setReactionsOpen(true);
                }}
                disabled={reacting}
                aria-label={
                  activeViewerReaction && REACTION_META[activeViewerReaction]
                    ? REACTION_META[activeViewerReaction].label
                    : 'Curtir (segure ou passe o mouse para mais reações)'
                }
              >
                {activeViewerReaction && REACTION_META[activeViewerReaction] ? (
                  <>
                    <span className="d-inline-flex align-items-center" aria-hidden="true">
                      <ReactionIcon type={activeViewerReaction} size={20} />
                    </span>
                    <span>{REACTION_META[activeViewerReaction].label}</span>
                  </>
                ) : (
                  <>
                    <i className="fa-regular fa-thumbs-up" />
                    <span>Curtir</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              className="sx-post-action-btn sx-svx-action-sep"
              onClick={handleFocusComment}
            >
              <i className="fa-regular fa-comment-dots" />
              <span>Comentar</span>
            </button>

            <button
              type="button"
              className={`sx-post-action-btn sx-svx-action-sep ${copiedLink ? 'reacted' : ''}`}
              onClick={handleCopyPermalink}
            >
              <i className={`fa ${copiedLink ? 'fa-check' : 'fa-share'}`} />
              <span>{copiedLink ? 'Copiado!' : 'Partilhar'}</span>
            </button>
          </div>

          {/* Compact Comment Teaser when collapsed */}
          {!commentsOpen && comments.length > 0 && (
            <button
              type="button"
              className="sx-comment-preview"
              onClick={() => setCommentsOpen(true)}
            >
              <UserAvatar
                user={comments[comments.length - 1].author}
                size={22}
                className="rounded-circle object-fit-cover flex-shrink-0"
              />
              <span className="text-truncate">
                <strong className="text-light me-1">
                  {comments[comments.length - 1].author.fullname}:
                </strong>
                <span>{comments[comments.length - 1].text}</span>
              </span>
              <span className="text-danger fw-semibold flex-shrink-0 ms-auto">
                Ver ({comments.length})
              </span>
            </button>
          )}

          {/* Threaded Comments Section */}
          {commentsOpen && (
            <div className="sx-comments-section">
              {hiddenRootCount > 0 && (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 mb-2 text-secondary fw-semibold text-decoration-none"
                  onClick={() => setShowAllComments(true)}
                >
                  Ver mais {hiddenRootCount} comentário{hiddenRootCount === 1 ? '' : 's'}
                </button>
              )}

              {visibleRootComments.map((root) => {
                const replies = repliesByRootId.get(root.id) || [];
                const threadOpen = expandedThreads[root.id] ?? replies.length <= 1;
                const isReplyingHere = replyTarget?.rootCommentId === root.id;

                return (
                  <div key={root.id}>
                    {renderCommentNode(root, root.id, false)}

                    {(replies.length > 0 || isReplyingHere) && (
                      <div className="sx-comment-thread">
                        {replies.length > 1 && !threadOpen ? (
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 mb-2 text-secondary fw-semibold text-decoration-none"
                            onClick={() =>
                              setExpandedThreads((prev) => ({ ...prev, [root.id]: true }))
                            }
                          >
                            <i className="fa fa-reply fa-flip-horizontal me-1" />
                            Ver {replies.length} resposta{replies.length === 1 ? '' : 's'}
                          </button>
                        ) : (
                          replies.map((reply) => renderCommentNode(reply, root.id, true))
                        )}

                        {isReplyingHere && (
                          <form onSubmit={handleReplySubmit} className="mt-2 mb-1">
                            <div className="d-flex justify-content-between align-items-center mb-1 px-1">
                              <span className="small text-secondary" style={{ fontSize: 11.5 }}>
                                Respondendo a{' '}
                                <strong className="text-light">{replyTarget.authorName}</strong>
                              </span>
                              <button
                                type="button"
                                className="btn btn-link btn-sm p-0 text-secondary text-decoration-none"
                                style={{ fontSize: 11.5 }}
                                onClick={() => {
                                  setReplyTarget(null);
                                  setReplyText('');
                                }}
                              >
                                Cancelar
                              </button>
                            </div>
                            <div className="sx-comment-input-bar">
                              <UserAvatar
                                user={profile}
                                size={26}
                                className="rounded-circle object-fit-cover flex-shrink-0"
                              />
                              <div className="sx-comment-input-pill">
                                <input
                                  ref={replyInputRef}
                                  type="text"
                                  maxLength={LIMITS.COMMENT_TEXT_MAX}
                                  placeholder={`Responder @${replyTarget.mentionUsername}...`}
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                  required
                                />
                                <button
                                  type="submit"
                                  className="sx-comment-send-btn"
                                  style={{ width: 30, height: 30 }}
                                  disabled={submittingReply || !replyText.trim()}
                                  aria-label="Enviar resposta"
                                >
                                  <i
                                    className={`fa ${submittingReply ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}
                                    style={{ fontSize: 12 }}
                                  />
                                </button>
                              </div>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Main Facebook-style Pill Comment Input */}
              <form onSubmit={handleCommentSubmit} className="sx-comment-input-bar pt-1">
                <UserAvatar
                  user={profile}
                  size={32}
                  className="rounded-circle object-fit-cover flex-shrink-0"
                />
                <div className="sx-comment-input-pill">
                  <input
                    ref={commentInputRef}
                    type="text"
                    maxLength={LIMITS.COMMENT_TEXT_MAX}
                    placeholder="Escreva um comentário..."
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    required
                  />
                  <button
                    type="submit"
                    className="sx-comment-send-btn"
                    disabled={submittingComment || !commentText.trim()}
                    aria-label="Enviar comentário"
                  >
                    <i
                      className={`fa ${submittingComment ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}
                      style={{ fontSize: 13 }}
                    />
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </article>

      {lightboxOpen && post.imageUrl && (
        <div
          className="sx-lightbox-backdrop"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Visualização da imagem"
        >
          <button
            type="button"
            className="btn btn-secondary btn-sm position-fixed end-0 m-3"
            style={{
              top: 'max(12px, env(safe-area-inset-top, 12px))',
              zIndex: 20,
              minWidth: 44,
              minHeight: 44,
            }}
            onClick={() => setLightboxOpen(false)}
            aria-label="Fechar imagem"
          >
            <i className="fa fa-times me-1" />
            Fechar
          </button>
          <img
            src={post.imageUrl}
            alt="Evidência ampliada"
            className="sx-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {reportOpen && (
        <ReportModal
          targetType="post"
          targetId={post.id}
          targetUid={post.authorUid}
          targetLabel={`Publicação #${post.id} de @${author.username}`}
          onClose={() => setReportOpen(false)}
        />
      )}
    </>
  );
};
