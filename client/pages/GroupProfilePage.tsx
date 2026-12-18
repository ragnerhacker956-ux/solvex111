import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChatComposer } from '../components/ChatComposer';
import { ChatMessageMedia } from '../components/ChatMessageMedia';
import { RankBadge, UserAvatar } from '../components/UserIdentity';
import { WallComposer } from '../components/WallComposer';
import { WallPostCard } from '../components/WallPostCard';
import { useAuth } from '../context/AuthContext';
import type { ChatMediaPayload } from '../lib/chatMedia';
import {
  banGroupMember,
  createGroupPoll,
  deleteGroupMessage,
  fetchGroupWorkspace,
  fetchUsersMap,
  inviteUserToGroup,
  joinPublicGroup,
  leaveGroup,
  listPublicUsers,
  removeGroupMember,
  sendGroupMessage,
  setGroupMemberRole,
  toggleGroupPollClosed,
  updateGroupSettings,
  voteGroupPoll,
} from '../lib/solvexApi';
import { supabase } from '../lib/supabase';
import { formatReadableError, friendlyTime, LIMITS } from '../lib/validation';
import type {
  GroupMessagePolicy,
  GroupWorkspaceData,
  PrivacyLevel,
  UserProfile,
} from '../types/solvex';

type GroupTab = 'feed' | 'chat' | 'polls' | 'admin';

export const GroupProfilePage: React.FC = () => {
  const { id = '' } = useParams();
  const { profile, refreshSidebarData } = useAuth();

  const [workspace, setWorkspace] = useState<GroupWorkspaceData | null>(null);
  const [usersMap, setUsersMap] = useState<Map<string, UserProfile>>(new Map());
  const [candidateUsers, setCandidateUsers] = useState<UserProfile[]>([]);
  const [activeTab, setActiveTab] = useState<GroupTab>('feed');

  const [inviteSearch, setInviteSearch] = useState('');
  const [invitingUid, setInvitingUid] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  // Chat / SMS state
  const [smsText, setSmsText] = useState('');
  const [sendingSms, setSendingSms] = useState(false);
  const [typingMemberName, setTypingMemberName] = useState<string | null>(null);
  const [chatLightboxUrl, setChatLightboxUrl] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const groupChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const groupTypingTimerRef = useRef<number | null>(null);
  const lastGroupTypingEmitRef = useRef<number>(0);

  // Poll creation state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [creatingPoll, setCreatingPoll] = useState(false);

  // Admin settings state
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<PrivacyLevel>(3);
  const [editWhoCanMessage, setEditWhoCanMessage] = useState<GroupMessagePolicy>('all');
  const [savingSettings, setSavingSettings] = useState(false);

  const [restricted, setRestricted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadGroup = useCallback(
    async (silent = false) => {
      if (!profile || !id) return;
      if (!silent) {
        setLoading(true);
        setError(null);
        setRestricted(false);
      }
      try {
        const data = await fetchGroupWorkspace(id);
        if (!data) {
          setWorkspace(null);
          if (!silent) setLoading(false);
          return;
        }
        setWorkspace(data);

        if (!silent) {
          setEditTitle(data.group.title);
          setEditDesc(data.group.description);
          setEditPrivacy(data.group.privacy);
          setEditWhoCanMessage(data.group.whoCanMessage);
        }

        const neededUids = new Set<string>([
          data.group.ownerUid,
          ...data.members.map((m) => m.uid),
          ...data.messages.map((m) => m.authorUid),
          ...data.polls.map((p) => p.creatorUid),
        ]);

        const [fetchedMap, allUsers] = await Promise.all([
          fetchUsersMap(Array.from(neededUids)),
          data.isGroupAdmin ? listPublicUsers(60) : Promise.resolve([]),
        ]);

        setUsersMap(fetchedMap);
        if (data.isGroupAdmin) {
          setCandidateUsers(allUsers);
        }
      } catch (err) {
        const msg = formatReadableError(err);
        if (msg.includes('permissão') || msg.includes('restrito') || msg.includes('Acesso')) {
          setRestricted(true);
        } else if (!silent) {
          setError(msg);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [id, profile]
  );

  useEffect(() => {
    loadGroup(false);
  }, [loadGroup]);

  useEffect(() => {
    setTypingMemberName(null);
    lastGroupTypingEmitRef.current = 0;
    if (!workspace || !profile || !workspace.isMember || activeTab !== 'chat') return;

    const channel = supabase.channel(`group-live:${workspace.group.id}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const p = payload as { uid?: string; name?: string; isTyping?: boolean } | null;
        if (!p || p.uid === profile.uid) return;
        if (groupTypingTimerRef.current !== null) {
          window.clearTimeout(groupTypingTimerRef.current);
          groupTypingTimerRef.current = null;
        }
        if (p.isTyping) {
          setTypingMemberName(p.name || 'Membro');
          groupTypingTimerRef.current = window.setTimeout(() => {
            setTypingMemberName(null);
          }, 3600);
        } else {
          setTypingMemberName(null);
        }
      })
      .on('broadcast', { event: 'new_message' }, ({ payload }) => {
        const p = payload as { authorUid?: string } | null;
        if (!p || p.authorUid === profile.uid) return;
        setTypingMemberName(null);
        loadGroup(true);
      })
      .subscribe();

    groupChannelRef.current = channel;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadGroup(true);
      }
    }, 5000);

    return () => {
      if (groupTypingTimerRef.current !== null) {
        window.clearTimeout(groupTypingTimerRef.current);
        groupTypingTimerRef.current = null;
      }
      groupChannelRef.current = null;
      supabase.removeChannel(channel).catch(() => undefined);
      window.clearInterval(intervalId);
    };
  }, [workspace?.group.id, workspace?.isMember, activeTab, profile, loadGroup]);

  useEffect(() => {
    if (activeTab === 'chat' && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [workspace?.messages.length, typingMemberName, activeTab]);

  const invitableUsers = useMemo(() => {
    if (!profile || !workspace) return [];
    const memberSet = new Set(workspace.members.map((m) => m.uid));
    const pendingSet = new Set(workspace.pendingInviteUids);
    const term = inviteSearch.trim().toLowerCase();
    return candidateUsers
      .filter((u) => u.uid !== profile.uid && !memberSet.has(u.uid) && !pendingSet.has(u.uid))
      .filter(
        (u) =>
          !term ||
          u.fullname.toLowerCase().includes(term) ||
          u.username.toLowerCase().includes(term) ||
          u.specialty.toLowerCase().includes(term)
      )
      .slice(0, 8);
  }, [candidateUsers, workspace, inviteSearch, profile]);

  if (!profile) return null;

  if (loading) {
    return (
      <div className="container-xl py-5 text-center text-secondary">
        Carregando comunidade...
      </div>
    );
  }

  if (restricted || !workspace) {
    return (
      <div className="container-xl py-5">
        <div className="sx-card mx-auto text-center" style={{ maxWidth: 520 }}>
          <div className="sx-card-body py-5">
            <h1 className="h2 text-danger mb-2">
              <i className="fa fa-lock" />
            </h1>
            <h2 className="h5 mb-2">Comunidade Privada ou Inexistente</h2>
            <p className="text-secondary small mb-4">
              Esta comunidade é privada e acessível apenas para seus integrantes convidados.
            </p>
            <Link to="/groups/all" className="btn btn-primary btn-sm">
              Ir para Comunidades
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { group, isMember, isGroupAdmin, viewerRole, members, pendingInviteUids, posts, messages, polls } =
    workspace;
  const owner = usersMap.get(group.ownerUid) || null;
  const memberProfiles = members
    .map((m) => ({ member: m, user: usersMap.get(m.uid) }))
    .filter((entry): entry is { member: typeof members[number]; user: UserProfile } =>
      Boolean(entry.user)
    );
  const canSendInGroup = isMember && (group.whoCanMessage === 'all' || isGroupAdmin);

  const emitGroupTyping = (isTyping: boolean) => {
    if (!profile || !groupChannelRef.current) return;
    const now = Date.now();
    if (isTyping && now - lastGroupTypingEmitRef.current < 1200) return;
    lastGroupTypingEmitRef.current = isTyping ? now : 0;
    groupChannelRef.current
      .send({
        type: 'broadcast',
        event: 'typing',
        payload: { uid: profile.uid, name: profile.firstName || profile.fullname, isTyping },
      })
      .catch(() => undefined);
  };

  const handleSmsTextChange = (val: string) => {
    setSmsText(val);
    emitGroupTyping(val.trim().length > 0);
  };

  const handleSendSmsPayload = async ({
    text,
    media,
  }: {
    text: string;
    media: ChatMediaPayload | null;
  }) => {
    if ((!text.trim() && !media) || sendingSms) return;
    setSendingSms(true);
    setError(null);
    emitGroupTyping(false);
    try {
      await sendGroupMessage(group.id, text, media);
      setSmsText('');
      if (groupChannelRef.current) {
        groupChannelRef.current
          .send({
            type: 'broadcast',
            event: 'new_message',
            payload: { authorUid: profile.uid },
          })
          .catch(() => undefined);
      }
      await loadGroup(true);
    } catch (err) {
      setError(formatReadableError(err));
      throw err;
    } finally {
      setSendingSms(false);
    }
  };

  const handleDeleteSms = async (messageId: string) => {
    setError(null);
    try {
      await deleteGroupMessage(group.id, messageId);
      await loadGroup(true);
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingPoll) return;
    const cleanOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOptions.length < 2) {
      setError('Informe uma pergunta e pelo menos 2 opções para a sondagem.');
      return;
    }
    setCreatingPoll(true);
    setError(null);
    setNotice(null);
    try {
      await createGroupPoll(group.id, pollQuestion.trim(), cleanOptions);
      setPollQuestion('');
      setPollOptions(['', '']);
      setNotice('Sondagem criada com sucesso.');
      await loadGroup(true);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setCreatingPoll(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      await updateGroupSettings(group.id, {
        title: editTitle,
        description: editDesc,
        privacy: editPrivacy,
        whoCanMessage: editWhoCanMessage,
      });
      setNotice('Configurações da comunidade atualizadas.');
      await Promise.all([loadGroup(true), refreshSidebarData()]);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="container-xl py-3 py-md-4">
      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}
      {notice && <div className="alert alert-success py-2 small mb-3">{notice}</div>}

      <div className="sx-card overflow-hidden mb-4">
        <div className="sx-cover-box sx-cover-box-group">
          <img
            src={group.coverUrl}
            decoding="async"
            className="w-100 h-100 object-fit-cover"
            alt={group.title}
          />
          <div className="sx-cover-scrim" />
        </div>
        <div className="p-3 p-sm-4">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div className="min-w-0">
              <h1 className="h4 h3-sm mb-1">
                <i
                  className={`fa ${group.privacy === 2 ? 'fa-globe text-success' : 'fa-lock text-danger'} me-2`}
                  style={{ fontSize: 18 }}
                />
                {group.title}
              </h1>
              <div className="sx-meta-line">
                <span>
                  {group.privacy === 2
                    ? 'Comunidade Pública'
                    : 'Comunidade Privada (Apenas Convidados)'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {group.membersCount} membro{group.membersCount === 1 ? '' : 's'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Envio: {group.whoCanMessage === 'admins' ? 'Somente Admins' : 'Todos os Membros'}
                </span>
              </div>
            </div>
            <div>
              {viewerRole === 'owner' ? (
                <span className="small fw-semibold text-danger">Organizador da Comunidade</span>
              ) : isMember ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={joining}
                  onClick={async () => {
                    setJoining(true);
                    setError(null);
                    try {
                      await leaveGroup(group.id);
                      await refreshSidebarData();
                      if (group.privacy === 3) {
                        setRestricted(true);
                      } else {
                        await loadGroup(false);
                      }
                    } catch (err) {
                      setError(formatReadableError(err));
                    } finally {
                      setJoining(false);
                    }
                  }}
                >
                  Sair da Comunidade
                </button>
              ) : group.privacy === 2 ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={joining}
                  onClick={async () => {
                    setJoining(true);
                    setError(null);
                    try {
                      await joinPublicGroup(group.id);
                      await Promise.all([loadGroup(false), refreshSidebarData()]);
                    } catch (err) {
                      setError(formatReadableError(err));
                    } finally {
                      setJoining(false);
                    }
                  }}
                >
                  {joining ? 'Entrando...' : 'Participar da Comunidade'}
                </button>
              ) : (
                <span className="small text-secondary">Acesso por convite</span>
              )}
            </div>
          </div>

          <div className="sx-segmented mt-3">
            <button
              type="button"
              className={`sx-seg-btn border-0 ${activeTab === 'feed' ? 'active' : ''}`}
              style={{ backgroundColor: activeTab === 'feed' ? undefined : 'transparent' }}
              onClick={() => setActiveTab('feed')}
            >
              Publicações ({posts.length})
            </button>
            <button
              type="button"
              className={`sx-seg-btn border-0 ${activeTab === 'chat' ? 'active' : ''}`}
              style={{ backgroundColor: activeTab === 'chat' ? undefined : 'transparent' }}
              onClick={() => setActiveTab('chat')}
            >
              Mensagens / SMS ({messages.length})
            </button>
            <button
              type="button"
              className={`sx-seg-btn border-0 ${activeTab === 'polls' ? 'active' : ''}`}
              style={{ backgroundColor: activeTab === 'polls' ? undefined : 'transparent' }}
              onClick={() => setActiveTab('polls')}
            >
              Sondagens ({polls.length})
            </button>
            {isGroupAdmin && (
              <button
                type="button"
                className={`sx-seg-btn border-0 ${activeTab === 'admin' ? 'active' : ''}`}
                style={{ backgroundColor: activeTab === 'admin' ? undefined : 'transparent' }}
                onClick={() => setActiveTab('admin')}
              >
                Administração
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-8">
          {activeTab === 'feed' && (
            <>
              {canSendInGroup ? (
                <WallComposer
                  wallType="group"
                  wallOwnerUid={group.id}
                  friends={memberProfiles
                    .map((e) => e.user)
                    .filter((m) => m.uid !== profile.uid)}
                  fixedPrivacy={group.privacy}
                  onPostCreated={() => loadGroup(true)}
                />
              ) : isMember ? (
                <div className="sx-card mb-3">
                  <div className="sx-card-body py-3 small text-secondary">
                    <i className="fa fa-shield-halved text-danger me-2" />
                    Apenas administradores do grupo têm permissão para publicar neste mural no momento.
                  </div>
                </div>
              ) : null}

              {posts.length === 0 ? (
                <div className="sx-card">
                  <div className="sx-card-body text-center py-4 text-secondary">
                    Nenhuma publicação nesta comunidade ainda.
                  </div>
                </div>
              ) : (
                posts.map((item) => (
                  <WallPostCard
                    key={item.post.id}
                    item={item}
                    canModerate={isGroupAdmin}
                    onRefresh={() => loadGroup(true)}
                  />
                ))
              )}
            </>
          )}

          {activeTab === 'chat' && (
            <div className="sx-card overflow-hidden">
              <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                  <span>Mensagens do Grupo (SMS)</span>
                  {typingMemberName && (
                    <div className="small sx-typing-status" style={{ fontSize: 12 }}>
                      {typingMemberName} está digitando...
                    </div>
                  )}
                </div>
                <span className="small text-secondary">
                  {group.whoCanMessage === 'admins' ? 'Somente Admins enviam' : 'Aberto a membros'}
                </span>
              </div>
              <div ref={chatScrollRef} className="p-3 p-sm-4 sx-chat-scroll">
                {messages.length === 0 ? (
                  <div className="text-center py-5 small text-secondary">
                    Nenhuma mensagem enviada no grupo ainda.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const sender = usersMap.get(msg.authorUid);
                    const canDeleteMsg = isGroupAdmin || msg.authorUid === profile.uid;
                    return (
                      <div
                        key={msg.id}
                        className="d-flex align-items-start gap-2 gap-sm-3 py-2 border-bottom"
                        style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                      >
                        {sender && <UserAvatar user={sender} size={34} />}
                        <div className="flex-grow-1 min-w-0">
                          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                            <div className="d-flex align-items-center gap-2 flex-wrap min-w-0">
                              <span className="small fw-semibold text-light">
                                {sender ? sender.fullname : 'Membro'}
                              </span>
                              {sender && <RankBadge xp={sender.xp} compact />}
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              <span style={{ fontSize: 11, color: '#94a3b8' }}>
                                {friendlyTime(msg.createdAt)}
                              </span>
                              {canDeleteMsg && (
                                <button
                                  type="button"
                                  className="btn btn-link btn-sm text-danger p-0"
                                  title="Eliminar mensagem"
                                  onClick={() => handleDeleteSms(msg.id)}
                                >
                                  <i className="fa fa-trash" style={{ fontSize: 12 }} />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="small mt-1" style={{ color: '#e2e8f0' }}>
                            <ChatMessageMedia
                              mediaType={msg.mediaType}
                              mediaUrl={msg.mediaUrl}
                              audioDuration={msg.audioDuration}
                              text={msg.text}
                              onZoomImage={setChatLightboxUrl}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {typingMemberName && (
                  <div className="pt-2 d-flex align-items-center gap-2">
                    <div className="sx-typing-bubble" aria-live="polite">
                      <span className="sx-typing-dots">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span className="small text-secondary" style={{ fontSize: 12 }}>
                        {typingMemberName} está digitando...
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div
                className="p-2 p-sm-3 border-top"
                style={{ borderColor: 'rgba(226,232,240,0.09)', background: '#0d1118' }}
              >
                {canSendInGroup ? (
                  <ChatComposer
                    placeholder="Enviar mensagem, foto ou áudio..."
                    text={smsText}
                    onTextChange={handleSmsTextChange}
                    onInputBlur={() => emitGroupTyping(false)}
                    sending={sendingSms}
                    onError={setError}
                    onSend={handleSendSmsPayload}
                  />
                ) : (
                  <div className="small text-secondary text-center py-1">
                    {isMember
                      ? 'Somente administradores podem enviar SMS nesta comunidade.'
                      : 'Participe da comunidade para enviar mensagens.'}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'polls' && (
            <>
              {isGroupAdmin && (
                <div className="sx-card mb-4">
                  <div className="sx-card-header">Criar Nova Sondagem</div>
                  <div className="sx-card-body">
                    <form onSubmit={handleCreatePoll}>
                      <div className="mb-3">
                        <label className="form-label small text-secondary">Pergunta da Sondagem</label>
                        <input
                          type="text"
                          className="form-control"
                          maxLength={240}
                          placeholder="Ex: Qual laboratório vamos praticar nesta sexta-feira?"
                          value={pollQuestion}
                          onChange={(e) => setPollQuestion(e.target.value)}
                          required
                        />
                      </div>
                      <div className="mb-3">
                        <label className="form-label small text-secondary">Opções (2 a 6)</label>
                        {pollOptions.map((opt, idx) => (
                          <div key={idx} className="d-flex gap-2 mb-2">
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              maxLength={120}
                              placeholder={`Opção ${idx + 1}`}
                              value={opt}
                              onChange={(e) => {
                                const copy = [...pollOptions];
                                copy[idx] = e.target.value;
                                setPollOptions(copy);
                              }}
                              required={idx < 2}
                            />
                            {pollOptions.length > 2 && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                                }
                              >
                                <i className="fa fa-times" />
                              </button>
                            )}
                          </div>
                        ))}
                        {pollOptions.length < 6 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm mt-1"
                            onClick={() => setPollOptions((prev) => [...prev, ''])}
                          >
                            <i className="fa fa-plus me-1" />
                            Adicionar Opção
                          </button>
                        )}
                      </div>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={creatingPoll}>
                        {creatingPoll ? 'Criando...' : 'Publicar Sondagem'}
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {polls.length === 0 ? (
                <div className="sx-card">
                  <div className="sx-card-body text-center py-4 text-secondary">
                    Nenhuma sondagem criada nesta comunidade ainda.
                  </div>
                </div>
              ) : (
                polls.map((poll) => {
                  const creator = usersMap.get(poll.creatorUid);
                  return (
                    <div key={poll.id} className="sx-card mb-3">
                      <div className="sx-card-body">
                        <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
                          <div>
                            <h3 className="h6 text-light mb-1">{poll.question}</h3>
                            <div className="small" style={{ color: '#94a3b8' }}>
                              Por {creator ? creator.fullname : 'Administrador'} ·{' '}
                              {friendlyTime(poll.createdAt)} ·{' '}
                              <span className="tabular-nums">
                                {poll.totalVotes} voto{poll.totalVotes === 1 ? '' : 's'}
                              </span>
                            </div>
                          </div>
                          <div className="d-flex align-items-center gap-2">
                            <span
                              className={`small fw-semibold ${poll.isClosed ? 'text-secondary' : 'text-success'}`}
                            >
                              {poll.isClosed ? 'Encerrada' : 'Aberta'}
                            </span>
                            {isGroupAdmin && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={async () => {
                                  setError(null);
                                  try {
                                    await toggleGroupPollClosed(group.id, poll.id);
                                    await loadGroup(true);
                                  } catch (err) {
                                    setError(formatReadableError(err));
                                  }
                                }}
                              >
                                {poll.isClosed ? 'Reabrir' : 'Encerrar'}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="d-flex flex-column gap-2">
                          {poll.options.map((opt, idx) => {
                            const count = poll.counts[idx] || 0;
                            const pct =
                              poll.totalVotes > 0 ? Math.round((count / poll.totalVotes) * 100) : 0;
                            const selected = poll.viewerVote === idx;
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={!isMember || poll.isClosed}
                                onClick={async () => {
                                  setError(null);
                                  try {
                                    await voteGroupPoll(group.id, poll.id, idx);
                                    await loadGroup(true);
                                  } catch (err) {
                                    setError(formatReadableError(err));
                                  }
                                }}
                                className="text-start p-2 rounded-3 position-relative overflow-hidden border"
                                style={{
                                  background: '#0d1118',
                                  borderColor: selected
                                    ? 'rgba(220,38,38,0.65)'
                                    : 'rgba(226,232,240,0.12)',
                                  color: '#e2e8f0',
                                }}
                              >
                                <div
                                  className="position-absolute top-0 start-0 h-100"
                                  style={{
                                    width: `${pct}%`,
                                    background: selected
                                      ? 'rgba(220, 38, 38, 0.22)'
                                      : 'rgba(148, 163, 184, 0.14)',
                                    pointerEvents: 'none',
                                  }}
                                />
                                <div className="position-relative d-flex justify-content-between align-items-center gap-2 small">
                                  <span className={selected ? 'fw-semibold text-light' : ''}>
                                    {selected && <i className="fa fa-check text-danger me-2" />}
                                    {opt}
                                  </span>
                                  <span className="tabular-nums text-secondary">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'admin' && isGroupAdmin && (
            <>
              <div className="sx-card mb-4">
                <div className="sx-card-header">Políticas & Visibilidade da Comunidade</div>
                <div className="sx-card-body">
                  <form onSubmit={handleSaveSettings}>
                    <div className="mb-3">
                      <label className="form-label small text-secondary">Nome da Comunidade</label>
                      <input
                        type="text"
                        className="form-control"
                        minLength={LIMITS.GROUP_TITLE_MIN}
                        maxLength={LIMITS.GROUP_TITLE_MAX}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        required
                      />
                    </div>
                    <div className="mb-3">
                      <label className="form-label small text-secondary">Descrição</label>
                      <textarea
                        className="form-control"
                        rows={3}
                        maxLength={LIMITS.GROUP_DESC_MAX}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                      />
                    </div>
                    <div className="row g-3 mb-3">
                      <div className="col-md-6">
                        <label className="form-label small text-secondary">
                          Privacidade da Comunidade
                        </label>
                        <select
                          className="form-select"
                          value={editPrivacy}
                          onChange={(e) => setEditPrivacy(Number(e.target.value) === 2 ? 2 : 3)}
                        >
                          <option value={3}>Privada (Oculta — apenas convidados)</option>
                          <option value={2}>Pública (Aberta a todos da rede)</option>
                        </select>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label small text-secondary">
                          Quem pode enviar SMS e publicar
                        </label>
                        <select
                          className="form-select"
                          value={editWhoCanMessage}
                          onChange={(e) =>
                            setEditWhoCanMessage(
                              e.target.value === 'admins' ? 'admins' : 'all'
                            )
                          }
                        >
                          <option value="all">Todos os Membros</option>
                          <option value="admins">Somente Administradores</option>
                        </select>
                      </div>
                    </div>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={savingSettings}>
                      {savingSettings ? 'Salvando...' : 'Salvar Configurações'}
                    </button>
                  </form>
                </div>
              </div>

              <div className="sx-card">
                <div className="sx-card-header">Gerenciar Cargos e Membros ({memberProfiles.length})</div>
                <div className="sx-card-body py-2">
                  {memberProfiles.map(({ member, user }) => {
                    const isMemberOwner = member.role === 'owner' || member.uid === group.ownerUid;
                    const isSelf = member.uid === profile.uid;
                    return (
                      <div
                        key={member.uid}
                        className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 border-bottom"
                        style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                      >
                        <div className="d-flex align-items-center gap-2 min-w-0">
                          <UserAvatar user={user} size={36} />
                          <div className="min-w-0">
                            <Link
                              to={`/u/${user.username}`}
                              className="small fw-semibold d-block text-truncate text-light"
                            >
                              {user.fullname}
                            </Link>
                            <div className="d-flex align-items-center gap-2 flex-wrap">
                              <RankBadge xp={user.xp} compact />
                              <span
                                className="small"
                                style={{
                                  color: isMemberOwner
                                    ? '#ef4444'
                                    : member.role === 'admin'
                                    ? '#f59e0b'
                                    : '#94a3b8',
                                }}
                              >
                                {isMemberOwner
                                  ? 'Organizador'
                                  : member.role === 'admin'
                                  ? 'Admin'
                                  : 'Membro'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {!isMemberOwner && (
                          <div className="d-flex gap-2 flex-shrink-0">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busyUid === member.uid}
                              onClick={async () => {
                                setBusyUid(member.uid);
                                setError(null);
                                try {
                                  const nextRole = member.role === 'admin' ? 'member' : 'admin';
                                  await setGroupMemberRole(group.id, member.uid, nextRole);
                                  await loadGroup(true);
                                } catch (err) {
                                  setError(formatReadableError(err));
                                } finally {
                                  setBusyUid(null);
                                }
                              }}
                            >
                              {member.role === 'admin' ? 'Remover Admin' : 'Tornar Admin'}
                            </button>
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={busyUid === member.uid}
                                  onClick={async () => {
                                    setBusyUid(member.uid);
                                    setError(null);
                                    try {
                                      await removeGroupMember(group.id, member.uid);
                                      setNotice(`${user.fullname} foi removido da comunidade.`);
                                      await loadGroup(true);
                                    } catch (err) {
                                      setError(formatReadableError(err));
                                    } finally {
                                      setBusyUid(null);
                                    }
                                  }}
                                >
                                  Remover
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={busyUid === member.uid}
                                  onClick={async () => {
                                    setBusyUid(member.uid);
                                    setError(null);
                                    try {
                                      await banGroupMember(
                                        group.id,
                                        member.uid,
                                        'Banido pela moderação da comunidade'
                                      );
                                      setNotice(`${user.fullname} foi banido da comunidade.`);
                                      await loadGroup(true);
                                    } catch (err) {
                                      setError(formatReadableError(err));
                                    } finally {
                                      setBusyUid(null);
                                    }
                                  }}
                                >
                                  Banir
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="col-lg-4">
          <div className="sx-card mb-3">
            <div className="sx-card-header">Sobre a Comunidade</div>
            <div className="sx-card-body">
              <p className="small mb-2" style={{ color: '#cbd5e1' }}>
                {group.description || 'Nenhuma descrição informada.'}
              </p>
              {owner && (
                <div className="small" style={{ color: '#94a3b8' }}>
                  Criada por{' '}
                  <Link to={`/u/${owner.username}`} className="text-light">
                    {owner.fullname}
                  </Link>
                </div>
              )}
            </div>
          </div>

          {isGroupAdmin && (
            <div className="sx-card mb-3">
              <div className="sx-card-header d-flex justify-content-between align-items-center">
                <span>Convidar Pesquisador</span>
                {pendingInviteUids.length > 0 && (
                  <span className="small tabular-nums text-secondary">
                    {pendingInviteUids.length} pendente{pendingInviteUids.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <div className="sx-card-body">
                <input
                  type="text"
                  className="form-control form-control-sm mb-2"
                  placeholder="Buscar por nome ou @usuário..."
                  value={inviteSearch}
                  onChange={(e) => setInviteSearch(e.target.value)}
                />
                {invitableUsers.length === 0 ? (
                  <p className="small text-secondary mb-0">
                    Nenhum pesquisador disponível para convite com esse filtro.
                  </p>
                ) : (
                  invitableUsers.map((cand) => (
                    <div
                      key={cand.uid}
                      className="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom"
                      style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                    >
                      <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                        <UserAvatar user={cand} size={30} />
                        <div className="overflow-hidden min-w-0">
                          <div className="small fw-semibold text-truncate text-light">
                            {cand.fullname}
                          </div>
                          <div className="text-truncate" style={{ fontSize: 11, color: '#94a3b8' }}>
                            @{cand.username}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm flex-shrink-0"
                        disabled={invitingUid === cand.uid}
                        onClick={async () => {
                          setInvitingUid(cand.uid);
                          setNotice(null);
                          setError(null);
                          try {
                            await inviteUserToGroup(group.id, cand.uid);
                            setNotice(`Convite enviado para ${cand.fullname}.`);
                            await loadGroup(true);
                          } catch (err) {
                            setError(formatReadableError(err));
                          } finally {
                            setInvitingUid(null);
                          }
                        }}
                      >
                        {invitingUid === cand.uid ? '...' : 'Convidar'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="sx-card">
            <div className="sx-card-header">Participantes ({memberProfiles.length})</div>
            <div className="sx-card-body py-2">
              {memberProfiles.map(({ member, user }) => (
                <div
                  key={member.uid}
                  className="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom"
                  style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                >
                  <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                    <UserAvatar user={user} size={32} />
                    <div className="overflow-hidden min-w-0">
                      <Link
                        to={`/u/${user.username}`}
                        className="small fw-semibold d-block text-truncate text-light"
                      >
                        {user.fullname}
                      </Link>
                      <div className="d-flex align-items-center gap-2 flex-wrap">
                        <RankBadge xp={user.xp} compact />
                        {member.role !== 'member' && (
                          <span className="small text-danger" style={{ fontSize: 11 }}>
                            {member.role === 'owner' ? 'Organizador' : 'Admin'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  {isGroupAdmin && member.uid !== group.ownerUid && member.uid !== profile.uid && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm flex-shrink-0"
                      title="Remover participante"
                      disabled={busyUid === member.uid}
                      onClick={async () => {
                        setBusyUid(member.uid);
                        setError(null);
                        try {
                          await removeGroupMember(group.id, member.uid);
                          await loadGroup(true);
                        } catch (err) {
                          setError(formatReadableError(err));
                        } finally {
                          setBusyUid(null);
                        }
                      }}
                    >
                      Remover
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {chatLightboxUrl && (
        <div
          className="sx-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Visualização ampliada da imagem"
          onClick={() => setChatLightboxUrl(null)}
        >
          <button
            type="button"
            className="btn btn-dark btn-sm position-fixed"
            style={{ top: 18, right: 18, zIndex: 1210 }}
            onClick={() => setChatLightboxUrl(null)}
            aria-label="Fechar imagem"
          >
            <i className="fa fa-xmark" />
          </button>
          <img
            src={chatLightboxUrl}
            alt="Imagem ampliada do chat"
            className="sx-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
