import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChatComposer } from '../components/ChatComposer';
import { ChatMessageMedia } from '../components/ChatMessageMedia';
import { RankBadge, UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import {
  MESSAGE_TTL_SECONDS,
  formatChatPreview,
  formatRemainingTtl,
  type ChatMediaPayload,
} from '../lib/chatMedia';
import {
  cleanupExpiredDirectMessages,
  fetchConversationMessages,
  fetchUserByUsername,
  getConversationId,
  listPublicUsers,
  markConversationRead,
  sendDirectMessage,
} from '../lib/solvexApi';
import { supabase } from '../lib/supabase';
import { formatReadableError, friendlyTime } from '../lib/validation';
import type { DirectMessage, UserProfile } from '../types/solvex';

export const MessagesPage: React.FC = () => {
  const { username } = useParams();
  const { profile, conversations, refreshSidebarData } = useAuth();

  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [selectedPartner, setSelectedPartner] = useState<UserProfile | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>(username ? 'chat' : 'list');
  const [partnerSearch, setPartnerSearch] = useState('');
  const [thread, setThread] = useState<DirectMessage[]>([]);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingExpireTimerRef = useRef<number | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  useEffect(() => {
    setMobileView(username ? 'chat' : 'list');
  }, [username]);

  useEffect(() => {
    if (!profile) return;
    listPublicUsers(60)
      .then((list) => setAllUsers(list.filter((u) => u.uid !== profile.uid)))
      .catch((err) => setError(formatReadableError(err)));
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    if (username) {
      fetchUserByUsername(username)
        .then((u) => {
          if (u && u.uid !== profile.uid) setSelectedPartner(u);
        })
        .catch((err) => setError(formatReadableError(err)));
    } else if (!selectedPartner && allUsers.length > 0) {
      if (conversations.length > 0) {
        const firstConv = conversations[0];
        const partnerUid =
          firstConv.participantA === profile.uid
            ? firstConv.participantB
            : firstConv.participantA;
        const found = allUsers.find((u) => u.uid === partnerUid);
        if (found) {
          setSelectedPartner(found);
          return;
        }
      }
      setSelectedPartner(allUsers[0]);
    }
  }, [username, profile, allUsers, conversations, selectedPartner]);

  const activeConversationId = useMemo(() => {
    if (!profile || !selectedPartner) return null;
    return getConversationId(profile.uid, selectedPartner.uid);
  }, [profile, selectedPartner]);

  const activeConversation = useMemo(
    () =>
      activeConversationId
        ? conversations.find((c) => c.id === activeConversationId) || null
        : null,
    [activeConversationId, conversations]
  );

  const activeUnreadCount = useMemo(() => {
    if (!profile || !activeConversation) return 0;
    return activeConversation.participantA === profile.uid
      ? activeConversation.unreadByA
      : activeConversation.unreadByB;
  }, [profile, activeConversation]);

  const emitTypingEvent = useCallback(
    (isTyping: boolean) => {
      if (!profile || !channelRef.current) return;
      const now = Date.now();
      if (isTyping && now - lastTypingEmitRef.current < 1200) return;
      lastTypingEmitRef.current = isTyping ? now : 0;
      channelRef.current
        .send({
          type: 'broadcast',
          event: 'typing',
          payload: { uid: profile.uid, isTyping },
        })
        .catch(() => undefined);
    },
    [profile]
  );

  const loadMessages = useCallback(
    async (convId: string, myUid: string, shouldBroadcastRead = true) => {
      const msgs = await fetchConversationMessages(convId);
      setThread((prev) => {
        const changed =
          prev.length !== msgs.length ||
          prev[prev.length - 1]?.id !== msgs[msgs.length - 1]?.id ||
          prev.some(
            (m, idx) =>
              m.viewed !== msgs[idx]?.viewed || m.expiresAt !== msgs[idx]?.expiresAt
          );
        return changed ? msgs : prev;
      });

      const hasUnreadForMe =
        activeUnreadCount > 0 || msgs.some((m) => m.toUid === myUid && !m.viewed);

      if (hasUnreadForMe && document.visibilityState === 'visible') {
        await markConversationRead(convId);
        const readNow = Math.floor(Date.now() / 1000);
        setThread((prev) =>
          prev.map((m) =>
            m.toUid === myUid && !m.viewed
              ? {
                  ...m,
                  viewed: true,
                  readAt: m.readAt || readNow,
                  expiresAt: m.expiresAt || readNow + MESSAGE_TTL_SECONDS,
                }
              : m
          )
        );
        if (shouldBroadcastRead && channelRef.current) {
          channelRef.current
            .send({
              type: 'broadcast',
              event: 'messages_read',
              payload: { readerUid: myUid },
            })
            .catch(() => undefined);
        }
        await refreshSidebarData();
      }
      return msgs;
    },
    [activeUnreadCount, refreshSidebarData]
  );

  // Realtime channel for typing indicator, new messages, and instant VV read receipts
  useEffect(() => {
    setPartnerTyping(false);
    lastTypingEmitRef.current = 0;

    if (!profile || !activeConversationId) return;

    const channel = supabase.channel(`dm-live:${activeConversationId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const p = payload as { uid?: string; isTyping?: boolean } | null;
        if (!p || p.uid === profile.uid) return;

        if (typingExpireTimerRef.current !== null) {
          window.clearTimeout(typingExpireTimerRef.current);
          typingExpireTimerRef.current = null;
        }

        if (p.isTyping) {
          setPartnerTyping(true);
          typingExpireTimerRef.current = window.setTimeout(() => {
            setPartnerTyping(false);
          }, 3600);
        } else {
          setPartnerTyping(false);
        }
      })
      .on('broadcast', { event: 'new_message' }, ({ payload }) => {
        const p = payload as { fromUid?: string } | null;
        if (!p || p.fromUid === profile.uid) return;
        setPartnerTyping(false);
        loadMessages(activeConversationId, profile.uid, true).catch(() => undefined);
        refreshSidebarData().catch(() => undefined);
      })
      .on('broadcast', { event: 'messages_read' }, ({ payload }) => {
        const p = payload as { readerUid?: string } | null;
        if (!p || p.readerUid === profile.uid) return;
        const readNow = Math.floor(Date.now() / 1000);
        setThread((prev) =>
          prev.map((m) =>
            m.fromUid === profile.uid && !m.viewed
              ? {
                  ...m,
                  viewed: true,
                  readAt: m.readAt || readNow,
                  expiresAt: m.expiresAt || readNow + MESSAGE_TTL_SECONDS,
                }
              : m
          )
        );
      })
      .subscribe();

    channelRef.current = channel;

    return () => {
      if (typingExpireTimerRef.current !== null) {
        window.clearTimeout(typingExpireTimerRef.current);
        typingExpireTimerRef.current = null;
      }
      channelRef.current = null;
      supabase.removeChannel(channel).catch(() => undefined);
    };
  }, [profile, activeConversationId, loadMessages, refreshSidebarData]);

  // Initial load, visibility-change mark-as-read, and polling fallback
  useEffect(() => {
    if (!profile || !activeConversationId) {
      setThread([]);
      return;
    }

    let cancelled = false;
    let lastCount = -1;

    const runSync = async () => {
      try {
        if (cancelled) return;
        const nextMsgs = await loadMessages(activeConversationId, profile.uid, true);
        if (lastCount >= 0 && nextMsgs.length < lastCount) {
          refreshSidebarData().catch(() => undefined);
        }
        lastCount = nextMsgs.length;
      } catch {
        // Non-blocking polling failure
      }
    };

    runSync();

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        runSync();
      }
    };
    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleVisible);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        runSync();
      }
    }, 3500);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleVisible);
      window.clearInterval(intervalId);
    };
  }, [profile, activeConversationId, loadMessages, refreshSidebarData]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!activeConversationId || thread.length === 0) return;
    const expired = thread.filter(
      (m) => m.expiresAt !== null && m.expiresAt !== undefined && nowSec >= m.expiresAt
    );
    if (expired.length === 0) return;

    const expiredIds = new Set(expired.map((m) => m.id));
    setThread((prev) => prev.filter((m) => !expiredIds.has(m.id)));
    cleanupExpiredDirectMessages(activeConversationId, expired)
      .then(() => refreshSidebarData())
      .catch(() => undefined);
  }, [activeConversationId, thread, nowSec, refreshSidebarData]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [thread.length, partnerTyping, activeConversationId]);

  const conversationRows = useMemo(() => {
    if (!profile) return [];
    const convByPartner = new Map<string, { lastMessage: string; updatedAt: number; unread: number }>();
    for (const c of conversations) {
      const partnerUid = c.participantA === profile.uid ? c.participantB : c.participantA;
      const unread = c.participantA === profile.uid ? c.unreadByA : c.unreadByB;
      convByPartner.set(partnerUid, {
        lastMessage: c.lastMessage,
        updatedAt: c.updatedAt,
        unread,
      });
    }
    return allUsers
      .map((u) => {
        const meta = convByPartner.get(u.uid);
        return {
          user: u,
          lastMessage: meta?.lastMessage || '',
          updatedAt: meta?.updatedAt || 0,
          unread: meta?.unread || 0,
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [allUsers, conversations, profile]);

  const filteredConversationRows = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    if (!q) return conversationRows;
    return conversationRows.filter(
      (row) =>
        row.user.fullname.toLowerCase().includes(q) ||
        row.user.username.toLowerCase().includes(q) ||
        row.user.specialty.toLowerCase().includes(q)
    );
  }, [conversationRows, partnerSearch]);

  if (!profile) return null;

  const focusSearch = () => {
    setMobileView('list');
    window.setTimeout(() => searchInputRef.current?.focus(), 60);
  };

  const handleTextChange = (nextVal: string) => {
    setMessageText(nextVal);
    emitTypingEvent(nextVal.trim().length > 0);
  };

  const handleSendPayload = async ({
    text,
    media,
  }: {
    text: string;
    media: ChatMediaPayload | null;
  }) => {
    if (!selectedPartner || sending) return;
    if (!text.trim() && !media) return;

    setSending(true);
    setError(null);
    emitTypingEvent(false);

    try {
      await sendDirectMessage(selectedPartner.uid, text, media);
      setMessageText('');

      if (channelRef.current) {
        channelRef.current
          .send({
            type: 'broadcast',
            event: 'new_message',
            payload: { fromUid: profile.uid },
          })
          .catch(() => undefined);
      }

      if (activeConversationId) {
        const [msgs] = await Promise.all([
          fetchConversationMessages(activeConversationId).catch(() => []),
          refreshSidebarData(),
        ]);
        setThread(msgs);
      }
    } catch (err) {
      setError(formatReadableError(err));
      throw err;
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="container-xl px-2 px-md-3 py-2 py-md-4 sx-msg-page">
      {error && <div className="alert alert-danger py-2 small mb-2 mb-md-3">{error}</div>}
      <div className="sx-msg-shell">
        <div className="row g-0 sx-msg-grid">
          <div
            className={`col-12 col-md-5 col-lg-4 min-w-0 sx-msg-sidebar ${
              mobileView === 'chat' ? 'd-none d-md-flex' : 'd-flex'
            }`}
          >
            {/* Header Row */}
            <div className="sx-msg-head">
              <div className="d-flex align-items-center gap-2 min-w-0">
                <i className="fa-regular fa-comment-dots text-light sx-msg-head-icon" aria-hidden="true" />
                <h1 className="sx-msg-title mb-0">Mensagens</h1>
              </div>
              <button
                type="button"
                className="sx-icon-btn sx-svx-ellipsis-btn"
                title="Nova conversa"
                aria-label="Nova conversa"
                onClick={focusSearch}
              >
                <i className="fa-regular fa-pen-to-square" style={{ fontSize: 19 }} aria-hidden="true" />
              </button>
            </div>

            {/* Search Capsule */}
            <div className="sx-msg-search-wrap">
              <i className="fa fa-search sx-msg-search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                className="sx-msg-search-input"
                placeholder="Pesquisar conversas..."
                aria-label="Pesquisar conversas"
                value={partnerSearch}
                onChange={(e) => setPartnerSearch(e.target.value)}
              />
            </div>

            {/* Quick Active Contacts Strip (strictly real users) */}
            <div className="sx-msg-stories" aria-label="Membros rápidos">
              <Link to="/groups/add" className="sx-msg-story-item">
                <span className="sx-msg-story-circle sx-msg-story-plus">
                  <i className="fa fa-plus" aria-hidden="true" />
                </span>
                <span className="sx-msg-story-label">Criar Grupo</span>
              </Link>

              <Link to={`/u/${profile.username}`} className="sx-msg-story-item">
                <span className="sx-msg-story-ring sx-msg-story-ring--blue">
                  <UserAvatar user={profile} size={50} />
                </span>
                <span className="sx-msg-story-label">Seu perfil</span>
              </Link>

              {conversationRows.slice(0, 6).map((row, idx) => (
                <Link
                  key={row.user.uid}
                  to={`/messages/message/${row.user.username}`}
                  onClick={() => setMobileView('chat')}
                  className="sx-msg-story-item"
                >
                  <span
                    className={`sx-msg-story-ring ${
                      row.unread > 0 || idx === 0
                        ? 'sx-msg-story-ring--crimson'
                        : 'sx-msg-story-ring--blue'
                    }`}
                  >
                    <UserAvatar user={row.user} size={50} />
                  </span>
                  <span className="sx-msg-story-label">{row.user.firstName}</span>
                </Link>
              ))}

              <Link to="/friends" className="sx-msg-story-item">
                <span className="sx-msg-story-circle sx-msg-story-more">
                  <i className="fa fa-ellipsis" aria-hidden="true" />
                </span>
                <span className="sx-msg-story-label">Mais</span>
              </Link>
            </div>

            {/* Conversation Cards Stack */}
            <div className="sx-msg-list">
              {filteredConversationRows.length === 0 ? (
                <div className="sx-msg-empty">
                  {conversationRows.length === 0
                    ? 'Nenhum outro membro disponível para conversar ainda.'
                    : 'Nenhum pesquisador encontrado para essa busca.'}
                </div>
              ) : (
                filteredConversationRows.map((conv) => {
                  const isActive = selectedPartner?.uid === conv.user.uid;
                  const showTypingInList = isActive && partnerTyping;
                  return (
                    <Link
                      key={conv.user.uid}
                      to={`/messages/message/${conv.user.username}`}
                      onClick={() => setMobileView('chat')}
                      className={`sx-msg-row ${isActive ? 'active' : ''}`}
                    >
                      <UserAvatar
                        user={conv.user}
                        size={48}
                        className="rounded-circle object-fit-cover flex-shrink-0"
                      />
                      <div className="sx-msg-row-body">
                        <div className="sx-msg-row-top">
                          <span className="sx-msg-row-name text-truncate">
                            {conv.user.fullname}
                          </span>
                          {conv.updatedAt > 0 && (
                            <span className="sx-msg-row-time tabular-nums">
                              {friendlyTime(conv.updatedAt)}
                            </span>
                          )}
                        </div>
                        <div className="sx-msg-row-bottom">
                          {showTypingInList ? (
                            <span className="sx-msg-row-preview sx-typing-status text-truncate">
                              Digitando...
                            </span>
                          ) : (
                            <span className="sx-msg-row-preview text-truncate">
                              {formatChatPreview(conv.lastMessage) || 'Iniciar conversa'}
                            </span>
                          )}
                          {conv.unread > 0 && (
                            <span className="sx-msg-unread-badge tabular-nums">
                              {conv.unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })
              )}
            </div>

            {/* Mobile Floating New Message Button */}
            <button
              type="button"
              className="sx-msg-fab d-md-none"
              aria-label="Nova conversa"
              title="Nova conversa"
              onClick={focusSearch}
            >
              <i className="fa-regular fa-comment-dots" aria-hidden="true" />
            </button>
          </div>

          <div
            className={`col-12 col-md-7 col-lg-8 flex-column justify-content-between min-w-0 sx-messages-chat-pane ${
              mobileView === 'list' ? 'd-none d-md-flex' : 'd-flex'
            }`}
          >
            {selectedPartner ? (
              <>
                <div className="min-w-0 d-flex flex-column flex-grow-1" style={{ minHeight: 0 }}>
                  <div className="sx-card-header d-flex flex-wrap align-items-center justify-content-between gap-2 flex-shrink-0">
                    <div className="d-flex align-items-center gap-2 min-w-0">
                      <button
                        type="button"
                        className="sx-icon-btn d-md-none flex-shrink-0"
                        aria-label="Voltar às conversas"
                        onClick={() => setMobileView('list')}
                      >
                        <i className="fa fa-arrow-left" />
                      </button>
                      <UserAvatar
                        user={selectedPartner}
                        size={36}
                        className="rounded-circle object-fit-cover"
                      />
                      <div className="min-w-0">
                        <Link
                          to={`/u/${selectedPartner.username}`}
                          className="text-light d-block text-truncate"
                        >
                          {selectedPartner.fullname}
                        </Link>
                        {partnerTyping ? (
                          <div className="small sx-typing-status" style={{ fontSize: 12 }}>
                            Digitando...
                          </div>
                        ) : (
                          <RankBadge xp={selectedPartner.xp} compact />
                        )}
                      </div>
                    </div>
                    <div
                      className="d-flex align-items-center gap-2 gap-sm-3 small fw-normal"
                      style={{ color: '#94a3b8' }}
                    >
                      <UserAvatar user={selectedPartner} size={0} showOnlineText />
                      <span className="d-none d-sm-inline">@{selectedPartner.username}</span>
                    </div>
                  </div>

                  <div className="sx-chat-ttl-banner">
                    <i className="fa fa-hourglass-half text-danger" />
                    <span>
                      Áudios, fotos e mensagens vistos são eliminados automaticamente após 5 horas.
                    </span>
                  </div>

                  <div ref={scrollRef} className="p-3 p-sm-4 sx-chat-scroll">
                    {thread.length === 0 ? (
                      <div className="text-center py-5 small" style={{ color: '#94a3b8' }}>
                        Nenhuma mensagem ainda. Envie texto, foto ou áudio para{' '}
                        {selectedPartner.firstName}.
                      </div>
                    ) : (
                      thread.map((msg) => {
                        const isMine = msg.fromUid === profile.uid;
                        const hasMedia = Boolean(msg.mediaType && msg.mediaUrl);
                        return (
                          <div
                            key={msg.id}
                            className={`mb-3 d-flex flex-column ${
                              isMine ? 'align-items-end' : 'align-items-start'
                            }`}
                          >
                            <div
                              className={`${isMine ? 'sx-chat-mine' : 'sx-chat-theirs'} ${
                                hasMedia ? 'sx-chat-bubble-media' : ''
                              }`}
                            >
                              <ChatMessageMedia
                                mediaType={msg.mediaType}
                                mediaUrl={msg.mediaUrl}
                                audioDuration={msg.audioDuration}
                                text={msg.text}
                                onZoomImage={setLightboxUrl}
                              />
                            </div>
                            <div className="sx-chat-meta-row">
                              <span>{friendlyTime(msg.createdAt)}</span>
                              {isMine && (
                                <span
                                  className={`sx-chat-receipt ${
                                    msg.viewed ? 'sx-chat-receipt--read' : 'sx-chat-receipt--sent'
                                  }`}
                                  title={msg.viewed ? 'Mensagem vista' : 'Mensagem enviada'}
                                  aria-label={msg.viewed ? 'Mensagem vista' : 'Mensagem enviada'}
                                >
                                  <i
                                    className={`fa ${msg.viewed ? 'fa-check-double' : 'fa-check'}`}
                                  />
                                </span>
                              )}
                              {msg.viewed && msg.expiresAt && (
                                <span
                                  className="sx-chat-ttl-badge"
                                  title="Tempo restante antes da eliminação automática"
                                >
                                  · expira em {formatRemainingTtl(msg.expiresAt, nowSec)}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}

                    {partnerTyping && (
                      <div className="mb-2 d-flex align-items-center gap-2">
                        <UserAvatar user={selectedPartner} size={26} />
                        <div className="sx-typing-bubble" aria-live="polite" aria-label="Digitando">
                          <span className="sx-typing-dots">
                            <span />
                            <span />
                            <span />
                          </span>
                          <span className="small text-secondary" style={{ fontSize: 12 }}>
                            digitando...
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="p-2 p-sm-3 border-top"
                  style={{
                    borderColor: 'rgba(226,232,240,0.09)',
                    background: '#0d1118',
                  }}
                >
                  <ChatComposer
                    placeholder="Escreva uma mensagem..."
                    text={messageText}
                    onTextChange={handleTextChange}
                    onInputBlur={() => emitTypingEvent(false)}
                    sending={sending}
                    onError={setError}
                    onSend={handleSendPayload}
                  />
                </div>
              </>
            ) : (
              <div className="p-5 text-center" style={{ color: '#94a3b8' }}>
                Selecione um pesquisador ao lado para iniciar uma conversa direta.
              </div>
            )}
          </div>
        </div>
      </div>

      {lightboxUrl && (
        <div
          className="sx-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Visualização ampliada da imagem"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            className="btn btn-dark btn-sm position-fixed"
            style={{ top: 18, right: 18, zIndex: 1210 }}
            onClick={() => setLightboxUrl(null)}
            aria-label="Fechar imagem"
          >
            <i className="fa fa-xmark" />
          </button>
          <img
            src={lightboxUrl}
            alt="Imagem ampliada do chat"
            className="sx-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
