import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { ChatComposer } from '../components/ChatComposer';
import { ChatMessageMedia } from '../components/ChatMessageMedia';
import { UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import {
  MESSAGE_TTL_SECONDS,
  formatChatPreview,
  formatRemainingTtl,
  type ChatMediaPayload,
  type ChatReplyQuote,
} from '../lib/chatMedia';
import {
  cleanupExpiredDirectMessages,
  clearConversationMessages,
  deleteDirectMessage,
  editDirectMessage,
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

function formatMessageClock(unixSec: number): string {
  if (!unixSec) return '';
  return new Date(unixSec * 1000).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDateKey(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateDivider(unixSec: number): string {
  const target = new Date(unixSec * 1000);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yestKey = `${yest.getFullYear()}-${yest.getMonth()}-${yest.getDate()}`;
  const targetKey = `${target.getFullYear()}-${target.getMonth()}-${target.getDate()}`;

  if (targetKey === todayKey) return 'Hoje';
  if (targetKey === yestKey) return 'Ontem';
  return target.toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'short',
    ...(target.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

function getMessageSnippet(msg: DirectMessage): string {
  const text = msg.text.trim();
  if (msg.mediaType === 'image') return text ? `📷 ${text}` : '📷 Foto';
  if (msg.mediaType === 'audio') return text ? `🎙️ ${text}` : '🎙️ Mensagem de voz';
  return text.slice(0, 110);
}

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
  const [toast, setToast] = useState<string | null>(null);

  // WhatsApp-style interactive states
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);

  const [activeActionMsg, setActiveActionMsg] = useState<DirectMessage | null>(null);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [mutatingMsg, setMutatingMsg] = useState(false);

  const [replyingTo, setReplyingTo] = useState<ChatReplyQuote | null>(null);
  const [editingMsg, setEditingMsg] = useState<DirectMessage | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const chatSearchInputRef = useRef<HTMLInputElement>(null);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingExpireTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setMobileView(username ? 'chat' : 'list');
    setChatSearchOpen(false);
    setChatSearchQuery('');
    setHeaderMenuOpen(false);
    setReplyingTo(null);
    setEditingMsg(null);
    setActiveActionMsg(null);
    setConfirmDeleteMsgId(null);
  }, [username]);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('click', onOutside);
    return () => document.removeEventListener('click', onOutside);
  }, [headerMenuOpen]);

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
              m.id !== msgs[idx]?.id ||
              m.text !== msgs[idx]?.text ||
              m.edited !== msgs[idx]?.edited ||
              m.viewed !== msgs[idx]?.viewed ||
              m.expiresAt !== msgs[idx]?.expiresAt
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

  // Realtime channel for typing, new messages, edits, deletions, and VV read receipts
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
      .on('broadcast', { event: 'message_edited' }, ({ payload }) => {
        const p = payload as { messageId?: string } | null;
        if (!p?.messageId) return;
        loadMessages(activeConversationId, profile.uid, false).catch(() => undefined);
        refreshSidebarData().catch(() => undefined);
      })
      .on('broadcast', { event: 'message_deleted' }, ({ payload }) => {
        const p = payload as { messageId?: string } | null;
        if (!p?.messageId) return;
        setThread((prev) => prev.filter((m) => m.id !== p.messageId));
        refreshSidebarData().catch(() => undefined);
      })
      .on('broadcast', { event: 'conversation_cleared' }, () => {
        setThread([]);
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
        if (lastCount >= 0 && nextMsgs.length !== lastCount) {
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
    if (!chatSearchQuery && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [thread.length, partnerTyping, activeConversationId, chatSearchQuery]);

  const conversationRows = useMemo(() => {
    if (!profile) return [];
    const convByPartner = new Map<
      string,
      { lastMessage: string; updatedAt: number; unread: number }
    >();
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

  const displayedThread = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return thread;
    return thread.filter((m) => m.text.toLowerCase().includes(q));
  }, [thread, chatSearchQuery]);

  if (!profile) return null;

  const focusSearch = () => {
    setMobileView('list');
    window.setTimeout(() => searchInputRef.current?.focus(), 60);
  };

  const handleTextChange = (nextVal: string) => {
    setMessageText(nextVal);
    emitTypingEvent(!editingMsg && nextVal.trim().length > 0);
  };

  const cancelComposerContext = () => {
    setEditingMsg(null);
    setReplyingTo(null);
    setMessageText('');
  };

  const handleSendPayload = async ({
    text,
    media,
  }: {
    text: string;
    media: ChatMediaPayload | null;
  }) => {
    if (!selectedPartner || sending) return;

    // Edit existing message flow
    if (editingMsg) {
      const clean = text.trim();
      if (!clean && !editingMsg.mediaUrl) return;
      setSending(true);
      setError(null);
      try {
        const existingMedia: ChatMediaPayload | null =
          editingMsg.mediaType && editingMsg.mediaUrl
            ? {
                type: editingMsg.mediaType,
                url: editingMsg.mediaUrl,
                audioDuration: editingMsg.audioDuration,
              }
            : null;
        await editDirectMessage(editingMsg.id, clean, existingMedia, editingMsg.replyTo || null);
        setThread((prev) =>
          prev.map((m) => (m.id === editingMsg.id ? { ...m, text: clean, edited: true } : m))
        );
        if (channelRef.current) {
          channelRef.current
            .send({
              type: 'broadcast',
              event: 'message_edited',
              payload: { messageId: editingMsg.id },
            })
            .catch(() => undefined);
        }
        setEditingMsg(null);
        setMessageText('');
        showToast('Mensagem editada');
        refreshSidebarData().catch(() => undefined);
      } catch (err) {
        setError(formatReadableError(err));
        throw err;
      } finally {
        setSending(false);
      }
      return;
    }

    if (!text.trim() && !media) return;

    setSending(true);
    setError(null);
    emitTypingEvent(false);

    try {
      await sendDirectMessage(selectedPartner.uid, text, media, replyingTo);
      setMessageText('');
      setReplyingTo(null);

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

  const handleCopyMessage = async (msg: DirectMessage) => {
    const content = msg.text.trim();
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      showToast('Mensagem copiada!');
    } catch {
      setError('Não foi possível copiar a mensagem.');
    }
    setActiveActionMsg(null);
    setConfirmDeleteMsgId(null);
  };

  const handleStartReply = (msg: DirectMessage) => {
    if (!selectedPartner) return;
    setEditingMsg(null);
    setReplyingTo({
      author: msg.fromUid === profile.uid ? 'Você' : selectedPartner.firstName,
      text: getMessageSnippet(msg),
    });
    setActiveActionMsg(null);
    setConfirmDeleteMsgId(null);
  };

  const handleStartEdit = (msg: DirectMessage) => {
    setReplyingTo(null);
    setEditingMsg(msg);
    setMessageText(msg.text);
    setActiveActionMsg(null);
    setConfirmDeleteMsgId(null);
  };

  const handleDeleteMessage = async (msg: DirectMessage) => {
    if (mutatingMsg) return;
    setMutatingMsg(true);
    setError(null);
    try {
      await deleteDirectMessage(msg.id);
      setThread((prev) => prev.filter((m) => m.id !== msg.id));
      if (editingMsg?.id === msg.id) {
        setEditingMsg(null);
        setMessageText('');
      }
      if (channelRef.current) {
        channelRef.current
          .send({
            type: 'broadcast',
            event: 'message_deleted',
            payload: { messageId: msg.id },
          })
          .catch(() => undefined);
      }
      setActiveActionMsg(null);
      setConfirmDeleteMsgId(null);
      showToast('Mensagem eliminada');
      refreshSidebarData().catch(() => undefined);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setMutatingMsg(false);
    }
  };

  const handleClearConversation = async () => {
    if (!activeConversationId || clearingChat) return;
    setClearingChat(true);
    setError(null);
    try {
      await clearConversationMessages(activeConversationId);
      setThread([]);
      setClearConfirmOpen(false);
      setHeaderMenuOpen(false);
      if (channelRef.current) {
        channelRef.current
          .send({
            type: 'broadcast',
            event: 'conversation_cleared',
            payload: {},
          })
          .catch(() => undefined);
      }
      showToast('Conversa limpa');
      refreshSidebarData().catch(() => undefined);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setClearingChat(false);
    }
  };

  const openActionSheet = (msg: DirectMessage) => {
    setConfirmDeleteMsgId(null);
    setActiveActionMsg(msg);
  };

  const actionSheetModal =
    activeActionMsg && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="sx-wa-sheet-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Opções da mensagem"
            onClick={() => {
              setActiveActionMsg(null);
              setConfirmDeleteMsgId(null);
            }}
          >
            <div className="sx-wa-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sx-wa-sheet-preview">
                <span className="sx-wa-sheet-author">
                  {activeActionMsg.fromUid === profile.uid
                    ? 'Você'
                    : selectedPartner?.firstName || 'Mensagem'}
                </span>
                <span className="sx-wa-sheet-text text-truncate">
                  {getMessageSnippet(activeActionMsg) || 'Mídia'}
                </span>
              </div>

              <div className="sx-wa-sheet-actions">
                <button
                  type="button"
                  className="sx-wa-sheet-btn"
                  onClick={() => handleStartReply(activeActionMsg)}
                >
                  <i className="fa fa-reply" aria-hidden="true" />
                  <span>Responder</span>
                </button>

                {activeActionMsg.text.trim() && (
                  <button
                    type="button"
                    className="sx-wa-sheet-btn"
                    onClick={() => handleCopyMessage(activeActionMsg)}
                  >
                    <i className="fa-regular fa-copy" aria-hidden="true" />
                    <span>Copiar texto</span>
                  </button>
                )}

                {activeActionMsg.fromUid === profile.uid && (
                  <button
                    type="button"
                    className="sx-wa-sheet-btn"
                    onClick={() => handleStartEdit(activeActionMsg)}
                  >
                    <i className="fa-regular fa-pen-to-square" aria-hidden="true" />
                    <span>Editar mensagem</span>
                  </button>
                )}

                {confirmDeleteMsgId === activeActionMsg.id ? (
                  <div className="sx-wa-confirm-row">
                    <button
                      type="button"
                      className="btn btn-danger btn-sm flex-grow-1"
                      disabled={mutatingMsg}
                      onClick={() => handleDeleteMessage(activeActionMsg)}
                    >
                      {mutatingMsg ? 'Eliminando...' : 'Confirmar eliminação'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={mutatingMsg}
                      onClick={() => setConfirmDeleteMsgId(null)}
                    >
                      Voltar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="sx-wa-sheet-btn sx-wa-sheet-btn--danger"
                    onClick={() => setConfirmDeleteMsgId(activeActionMsg.id)}
                  >
                    <i className="fa-regular fa-trash-can" aria-hidden="true" />
                    <span>Eliminar mensagem</span>
                  </button>
                )}

                <button
                  type="button"
                  className="sx-wa-sheet-btn sx-wa-sheet-btn--cancel"
                  onClick={() => {
                    setActiveActionMsg(null);
                    setConfirmDeleteMsgId(null);
                  }}
                >
                  <span>Cancelar</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  const clearConfirmModal =
    clearConfirmOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="sx-wa-sheet-backdrop align-items-center"
            role="dialog"
            aria-modal="true"
            aria-label="Limpar conversa"
            onClick={() => setClearConfirmOpen(false)}
          >
            <div className="sx-wa-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="p-3 text-center">
                <div className="fw-semibold text-light mb-1">Limpar conversa?</div>
                <p className="small text-secondary mb-3">
                  Todas as mensagens desta conversa serão eliminadas permanentemente.
                </p>
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm flex-grow-1"
                    disabled={clearingChat}
                    onClick={() => setClearConfirmOpen(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm flex-grow-1"
                    disabled={clearingChat}
                    onClick={handleClearConversation}
                  >
                    {clearingChat ? 'Limpando...' : 'Limpar tudo'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="container-xl px-2 px-md-3 py-2 py-md-4 sx-msg-page">
      {error && (
        <div className="alert alert-danger py-2 small mb-2 mb-md-3 d-flex justify-content-between align-items-center gap-2">
          <span>{error}</span>
          <button
            type="button"
            className="btn-close btn-close-white btn-sm"
            aria-label="Fechar aviso"
            onClick={() => setError(null)}
          />
        </div>
      )}

      {toast && <div className="sx-wa-toast">{toast}</div>}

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
                <i
                  className="fa-regular fa-comment-dots text-light sx-msg-head-icon"
                  aria-hidden="true"
                />
                <h1 className="sx-msg-title mb-0">Mensagens</h1>
              </div>
              <button
                type="button"
                className="sx-icon-btn sx-svx-ellipsis-btn"
                title="Nova conversa"
                aria-label="Nova conversa"
                onClick={focusSearch}
              >
                <i
                  className="fa-regular fa-pen-to-square"
                  style={{ fontSize: 19 }}
                  aria-hidden="true"
                />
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
                  {/* WhatsApp-style Single-Row Chat Header */}
                  <div className="sx-wa-header flex-shrink-0">
                    <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                      <button
                        type="button"
                        className="sx-icon-btn d-md-none flex-shrink-0"
                        aria-label="Voltar às conversas"
                        onClick={() => setMobileView('list')}
                      >
                        <i className="fa fa-arrow-left" />
                      </button>
                      <Link
                        to={`/u/${selectedPartner.username}`}
                        className="d-flex align-items-center gap-2 min-w-0 text-decoration-none"
                      >
                        <UserAvatar
                          user={selectedPartner}
                          size={38}
                          className="rounded-circle object-fit-cover flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="fw-semibold text-light text-truncate sx-wa-partner-name">
                            {selectedPartner.fullname}
                          </div>
                          {partnerTyping ? (
                            <div className="sx-typing-status sx-wa-partner-status">
                              digitando...
                            </div>
                          ) : (
                            <div className="sx-wa-partner-status text-truncate">
                              <UserAvatar user={selectedPartner} size={0} showOnlineText />
                            </div>
                          )}
                        </div>
                      </Link>
                    </div>

                    <div ref={headerMenuRef} className="position-relative flex-shrink-0">
                      <div className="d-flex align-items-center gap-1">
                        <button
                          type="button"
                          className="sx-icon-btn"
                          title="Pesquisar nesta conversa"
                          aria-label="Pesquisar nesta conversa"
                          onClick={() => {
                            setChatSearchOpen((v) => !v);
                            window.setTimeout(() => chatSearchInputRef.current?.focus(), 40);
                          }}
                        >
                          <i className="fa fa-search" style={{ fontSize: 15 }} />
                        </button>
                        <button
                          type="button"
                          className="sx-icon-btn"
                          aria-label="Mais opções da conversa"
                          aria-expanded={headerMenuOpen}
                          onClick={() => setHeaderMenuOpen((v) => !v)}
                        >
                          <i className="fa fa-ellipsis-vertical" style={{ fontSize: 16 }} />
                        </button>
                      </div>

                      {headerMenuOpen && (
                        <div className="sx-wa-menu">
                          <Link
                            to={`/u/${selectedPartner.username}`}
                            className="sx-wa-menu-item"
                            onClick={() => setHeaderMenuOpen(false)}
                          >
                            <i className="fa-regular fa-user" aria-hidden="true" />
                            <span>Ver perfil</span>
                          </Link>
                          <button
                            type="button"
                            className="sx-wa-menu-item"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setChatSearchOpen(true);
                              window.setTimeout(() => chatSearchInputRef.current?.focus(), 40);
                            }}
                          >
                            <i className="fa fa-search" aria-hidden="true" />
                            <span>Pesquisar mensagens</span>
                          </button>
                          <button
                            type="button"
                            className="sx-wa-menu-item sx-wa-menu-item--danger"
                            disabled={thread.length === 0}
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setClearConfirmOpen(true);
                            }}
                          >
                            <i className="fa-regular fa-trash-can" aria-hidden="true" />
                            <span>Limpar conversa</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* In-Chat Search Bar */}
                  {chatSearchOpen && (
                    <div className="sx-wa-search-bar flex-shrink-0">
                      <i className="fa fa-search text-secondary" style={{ fontSize: 13 }} />
                      <input
                        ref={chatSearchInputRef}
                        type="search"
                        className="sx-wa-search-input"
                        placeholder="Buscar nesta conversa..."
                        value={chatSearchQuery}
                        onChange={(e) => setChatSearchQuery(e.target.value)}
                      />
                      <button
                        type="button"
                        className="sx-wa-search-close"
                        aria-label="Fechar busca"
                        onClick={() => {
                          setChatSearchQuery('');
                          setChatSearchOpen(false);
                        }}
                      >
                        <i className="fa fa-xmark" />
                      </button>
                    </div>
                  )}

                  {/* Sleek Compact TTL Notice */}
                  <div className="sx-wa-ttl-pill-row flex-shrink-0">
                    <span className="sx-wa-ttl-pill">
                      <i className="fa fa-hourglass-half text-danger" aria-hidden="true" />
                      Mensagens vistas expiram em 5h
                    </span>
                  </div>

                  <div ref={scrollRef} className="px-2 px-sm-3 py-2 sx-chat-scroll">
                    {displayedThread.length === 0 ? (
                      <div className="text-center py-5 small" style={{ color: '#94a3b8' }}>
                        {chatSearchQuery.trim()
                          ? 'Nenhuma mensagem encontrada para esta busca.'
                          : `Nenhuma mensagem ainda. Envie texto, foto ou áudio para ${selectedPartner.firstName}.`}
                      </div>
                    ) : (
                      displayedThread.map((msg, idx) => {
                        const isMine = msg.fromUid === profile.uid;
                        const hasMedia = Boolean(msg.mediaType && msg.mediaUrl);
                        const prevMsg = idx > 0 ? displayedThread[idx - 1] : null;
                        const showDateDivider =
                          !prevMsg || getDateKey(prevMsg.createdAt) !== getDateKey(msg.createdAt);

                        return (
                          <React.Fragment key={msg.id}>
                            {showDateDivider && (
                              <div className="sx-wa-date-divider">
                                <span>{formatDateDivider(msg.createdAt)}</span>
                              </div>
                            )}

                            <div
                              className={`sx-wa-msg-row ${
                                isMine ? 'sx-wa-msg-row--mine' : 'sx-wa-msg-row--theirs'
                              }`}
                            >
                              <div
                                className={`sx-wa-bubble ${
                                  isMine ? 'sx-wa-bubble--mine' : 'sx-wa-bubble--theirs'
                                } ${hasMedia ? 'sx-wa-bubble--media' : ''}`}
                                onTouchStart={() => {
                                  longPressTimerRef.current = window.setTimeout(() => {
                                    openActionSheet(msg);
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
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  openActionSheet(msg);
                                }}
                              >
                                <button
                                  type="button"
                                  className="sx-wa-bubble-menu-btn"
                                  aria-label="Opções da mensagem"
                                  title="Responder, copiar, editar ou eliminar"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openActionSheet(msg);
                                  }}
                                >
                                  <i className="fa fa-chevron-down" aria-hidden="true" />
                                </button>

                                {msg.replyTo && (
                                  <div className="sx-wa-quote">
                                    <div className="sx-wa-quote-author">{msg.replyTo.author}</div>
                                    <div className="sx-wa-quote-text text-truncate">
                                      {msg.replyTo.text}
                                    </div>
                                  </div>
                                )}

                                <ChatMessageMedia
                                  mediaType={msg.mediaType}
                                  mediaUrl={msg.mediaUrl}
                                  audioDuration={msg.audioDuration}
                                  text={msg.text}
                                  onZoomImage={setLightboxUrl}
                                />

                                <div className="sx-wa-meta">
                                  {msg.viewed && msg.expiresAt && (
                                    <span
                                      className="sx-wa-ttl-chip"
                                      title={`Expira em ${formatRemainingTtl(msg.expiresAt, nowSec)}`}
                                    >
                                      <i className="fa fa-clock" aria-hidden="true" />{' '}
                                      {formatRemainingTtl(msg.expiresAt, nowSec)}
                                    </span>
                                  )}
                                  {msg.edited && <span className="sx-wa-edited">Editada</span>}
                                  <span className="sx-wa-time tabular-nums">
                                    {formatMessageClock(msg.createdAt)}
                                  </span>
                                  {isMine && (
                                    <span
                                      className={`sx-chat-receipt ${
                                        msg.viewed ? 'sx-chat-receipt--read' : 'sx-chat-receipt--sent'
                                      }`}
                                      title={msg.viewed ? 'Mensagem vista' : 'Mensagem enviada'}
                                      aria-label={msg.viewed ? 'Mensagem vista' : 'Mensagem enviada'}
                                    >
                                      <i
                                        className={`fa ${
                                          msg.viewed ? 'fa-check-double' : 'fa-check'
                                        }`}
                                      />
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </React.Fragment>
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

                {/* Composer Dock with Reply / Edit Preview Banner */}
                <div
                  className="p-2 p-sm-3 border-top"
                  style={{
                    borderColor: 'rgba(226,232,240,0.09)',
                    background: '#0b0f16',
                  }}
                >
                  {(replyingTo || editingMsg) && (
                    <div
                      className={`sx-wa-compose-banner ${
                        editingMsg ? 'sx-wa-compose-banner--edit' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-grow-1">
                        <div className="sx-wa-compose-banner-title">
                          {editingMsg ? (
                            <>
                              <i className="fa-regular fa-pen-to-square me-1" aria-hidden="true" />
                              Editando mensagem
                            </>
                          ) : (
                            <>
                              <i className="fa fa-reply me-1" aria-hidden="true" />
                              Respondendo a {replyingTo?.author}
                            </>
                          )}
                        </div>
                        <div className="sx-wa-compose-banner-text text-truncate">
                          {editingMsg ? getMessageSnippet(editingMsg) : replyingTo?.text}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="sx-wa-search-close flex-shrink-0"
                        aria-label={editingMsg ? 'Cancelar edição' : 'Cancelar resposta'}
                        onClick={cancelComposerContext}
                      >
                        <i className="fa fa-xmark" />
                      </button>
                    </div>
                  )}

                  <ChatComposer
                    placeholder={
                      editingMsg ? 'Editar mensagem...' : 'Escreva uma mensagem...'
                    }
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

      {actionSheetModal}
      {clearConfirmModal}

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
