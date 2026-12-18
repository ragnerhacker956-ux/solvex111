import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  fetchSupabaseAuthProviders,
  isRetryableAuthError,
  SESSION_EXPIRED_EVENT,
  signInWithSupabaseGoogle,
  signOutSupabase,
  supabase,
  type SupabaseUser,
} from '../lib/supabase';
import {
  checkUsernameAvailable,
  createInitialProfile,
  fetchMeSession,
  fetchSiteSettings,
  fetchUserConversations,
  fetchUserNotifications,
  touchUserPresence,
} from '../lib/solvexApi';
import { USERNAME_PATTERN } from '../lib/validation';
import type {
  Conversation,
  Gender,
  Group,
  GroupInviteItem,
  NotificationItem,
  SiteSettings,
  UserPrivateInfo,
  UserProfile,
} from '../types/solvex';

export interface RegisterAccountInput {
  firstName: string;
  lastName: string;
  username: string;
  specialty: string;
  gender: Gender;
  birthdate: string;
  bio: string;
  email: string;
  password: string;
}

export interface RegisterResult {
  needsEmailConfirmation: boolean;
  email: string;
}

interface AuthContextValue {
  authReady: boolean;
  isAuthenticated: boolean;
  supabaseUser: SupabaseUser | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  isAdmin: boolean;
  needsOnboarding: boolean;
  sessionError: string | null;
  googleAuthEnabled: boolean;
  isPasswordRecovery: boolean;
  mfaRequired: boolean;
  siteSettings: SiteSettings;
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
  conversations: Conversation[];
  unreadMessagesCount: number;
  pendingRequestsCount: number;
  sidebarGroups: Group[];
  groupInvites: GroupInviteItem[];
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  verifyMfaCode: (code: string) => Promise<void>;
  registerWithEmailAccount: (input: RegisterAccountInput) => Promise<RegisterResult>;
  resendConfirmationEmail: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  completePasswordRecovery: (newPassword: string) => Promise<void>;
  updateOwnPassword: (newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSidebarData: () => Promise<void>;
}

const DEFAULT_SETTINGS: SiteSettings = {
  siteName: 'Solvex Cybersecurity',
  language: 'pt-BR',
  siteVersion: '1.0',
};

const AuthContext = createContext<AuthContextValue | null>(null);

function sameNotifications(a: NotificationItem[], b: NotificationItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id || a[i].viewed !== b[i].viewed) return false;
  }
  return true;
}

function sameConversations(a: Conversation[], b: Conversation[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].id !== b[i].id ||
      a[i].updatedAt !== b[i].updatedAt ||
      a[i].unreadByA !== b[i].unreadByA ||
      a[i].unreadByB !== b[i].unreadByB ||
      a[i].lastMessage !== b[i].lastMessage
    ) {
      return false;
    }
  }
  return true;
}

function sameProfile(a: UserProfile | null, b: UserProfile | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.uid === b.uid &&
    a.username === b.username &&
    a.fullname === b.fullname &&
    a.specialty === b.specialty &&
    a.gender === b.gender &&
    a.bio === b.bio &&
    a.avatarUrl === b.avatarUrl &&
    a.coverUrl === b.coverUrl &&
    a.xp === b.xp &&
    a.isAdmin === b.isAdmin &&
    a.isSuspended === b.isSuspended &&
    a.moderationNote === b.moderationNote &&
    a.updatedAt === b.updatedAt
  );
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [supabaseUser, setSupabaseUser] = useState<SupabaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [sidebarGroups, setSidebarGroups] = useState<Group[]>([]);
  const [groupInvites, setGroupInvites] = useState<GroupInviteItem[]>([]);

  const activeUidRef = React.useRef<string | null>(null);
  const hasProfileRef = React.useRef(false);
  const inFlightSessionRef = React.useRef<Promise<void> | null>(null);
  const seenNotifIdsRef = React.useRef<Set<string> | null>(null);

  const checkMfaStatus = useCallback(async (): Promise<boolean> => {
    try {
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      const needsSecondFactor =
        Boolean(aalData && aalData.nextLevel === 'aal2' && aalData.currentLevel !== 'aal2');
      setMfaRequired(needsSecondFactor);
      return needsSecondFactor;
    } catch {
      setMfaRequired(false);
      return false;
    }
  }, []);

  const clearSessionState = useCallback(() => {
    activeUidRef.current = null;
    hasProfileRef.current = false;
    seenNotifIdsRef.current = null;
    setProfile(null);
    setPrivateInfo(null);
    setIsAdmin(false);
    setMfaRequired(false);
    setSessionError(null);
    setNotifications([]);
    setConversations([]);
    setPendingRequestsCount(0);
    setSidebarGroups([]);
    setGroupInvites([]);
  }, []);

  const applySessionPayload = useCallback(async () => {
    if (inFlightSessionRef.current) {
      return inFlightSessionRef.current;
    }

    const task = (async () => {
      try {
        const session = await fetchMeSession();
        setSessionError(null);
        hasProfileRef.current = Boolean(session.profile);
        setProfile((prev) => (sameProfile(prev, session.profile) ? prev : session.profile));
        setPrivateInfo((prev) => {
          if (
            prev?.uid === session.privateInfo?.uid &&
            prev?.email === session.privateInfo?.email &&
            prev?.birthdate === session.privateInfo?.birthdate &&
            prev?.updatedAt === session.privateInfo?.updatedAt
          ) {
            return prev;
          }
          return session.privateInfo;
        });
        setIsAdmin(session.isAdmin);
        setSiteSettings((prev) => {
          const next = session.siteSettings || DEFAULT_SETTINGS;
          if (prev.siteName === next.siteName && prev.siteVersion === next.siteVersion) return prev;
          return next;
        });
        setPendingRequestsCount(session.pendingRequestsCount);
        setSidebarGroups(session.groups);
        setGroupInvites(session.groupInvites);
        setNotifications((prev) =>
          sameNotifications(prev, session.notifications) ? prev : session.notifications
        );
        setConversations((prev) =>
          sameConversations(prev, session.conversations) ? prev : session.conversations
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao sincronizar sessão.';
        setSessionError(msg);
        throw err;
      } finally {
        inFlightSessionRef.current = null;
      }
    })();

    inFlightSessionRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    fetchSiteSettings()
      .then((next) =>
        setSiteSettings((prev) =>
          prev.siteName === next.siteName && prev.siteVersion === next.siteVersion ? prev : next
        )
      )
      .catch(() => undefined);

    fetchSupabaseAuthProviders()
      .then((providers) => setGoogleAuthEnabled(providers.google))
      .catch(() => setGoogleAuthEnabled(false));

    let mounted = true;
    let initialResolved = false;

    const bootstrapSession = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const user = data.session?.user || null;
        if (!mounted) return;
        activeUidRef.current = user?.id || null;
        setSupabaseUser(user);
        if (user) {
          await checkMfaStatus();
          try {
            await applySessionPayload();
          } catch (err) {
            console.error('Erro ao carregar sessão do usuário:', err);
          }
        } else {
          clearSessionState();
        }
      } finally {
        initialResolved = true;
        if (mounted) {
          setAuthReady(true);
        }
      }
    };

    bootstrapSession();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      const user = session?.user || null;

      if (event === 'TOKEN_REFRESHED' && user && activeUidRef.current === user.id) {
        return;
      }

      const uidChanged = activeUidRef.current !== (user?.id || null);
      activeUidRef.current = user?.id || null;

      if (uidChanged || !user) {
        setSupabaseUser(user);
      }

      if (user) {
        checkMfaStatus().catch(() => undefined);
        if (uidChanged || !hasProfileRef.current || event === 'USER_UPDATED') {
          applySessionPayload().catch((err) => {
            console.error('Erro ao sincronizar sessão:', err);
          });
        }
      } else {
        setIsPasswordRecovery(false);
        clearSessionState();
      }

      if (initialResolved) {
        setAuthReady(true);
      }
    });

    const handleSessionExpired = async () => {
      if (!mounted) return;
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token && data.session?.user) {
          const { error: userErr } = await supabase.auth.getUser();
          if (!userErr || isRetryableAuthError(userErr)) {
            return;
          }
        }
      } catch {
        // Network error — do not log user out
        return;
      }
      if (!mounted) return;
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      setSupabaseUser(null);
      setIsPasswordRecovery(false);
      clearSessionState();
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);

    return () => {
      mounted = false;
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
      authListener.subscription.unsubscribe();
    };
  }, [applySessionPayload, checkMfaStatus, clearSessionState]);

  const uid = profile?.uid || supabaseUser?.id;
  const hasProfile = Boolean(profile);

  // Trigger native browser notification when a new unread alert arrives and user opted in
  useEffect(() => {
    if (!authReady || !uid || !hasProfile) return;
    if (seenNotifIdsRef.current === null) {
      seenNotifIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }

    const fresh = notifications.filter((n) => !n.viewed && !seenNotifIdsRef.current?.has(n.id));
    for (const n of notifications) {
      seenNotifIdsRef.current.add(n.id);
    }
    if (fresh.length === 0) return;

    const pushOptIn = (() => {
      try {
        return localStorage.getItem('solvex:browser_notifs_v1') === '1';
      } catch {
        return false;
      }
    })();

    if (
      pushOptIn &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      document.visibilityState !== 'visible'
    ) {
      const latest = fresh[0];
      const title =
        latest.type === 'support:solvex'
          ? 'Comunicado Oficial · Solvex'
          : 'Nova notificação · Solvex';
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready
          .then((reg) =>
            reg.showNotification(title, {
              body: latest.text,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
              data: { url: latest.url || '/notifications/all' },
            })
          )
          .catch(() => {
            try {
              new Notification(title, { body: latest.text, icon: '/pwa-192x192.png' });
            } catch {
              // ignore browser restrictions
            }
          });
      } else {
        try {
          new Notification(title, { body: latest.text, icon: '/pwa-192x192.png' });
        } catch {
          // ignore
        }
      }
    }
  }, [authReady, uid, hasProfile, notifications]);

  useEffect(() => {
    if (!authReady || !uid || !hasProfile || mfaRequired) return;

    const pollLiveInbox = async () => {
      try {
        const [notifs, convs] = await Promise.all([
          fetchUserNotifications(),
          fetchUserConversations(),
        ]);
        setNotifications((prev) => (sameNotifications(prev, notifs) ? prev : notifs));
        setConversations((prev) => (sameConversations(prev, convs) ? prev : convs));
      } catch {
        // Non-blocking background sync
      }
    };

    touchUserPresence();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        touchUserPresence();
        pollLiveInbox();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const inboxIntervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        pollLiveInbox();
      }
    }, 15000);

    const presenceIntervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        touchUserPresence();
      }
    }, 120000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(inboxIntervalId);
      window.clearInterval(presenceIntervalId);
    };
  }, [authReady, uid, hasProfile, mfaRequired]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithSupabaseGoogle();
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      setSupabaseUser(data.user);
      setIsPasswordRecovery(false);
      const needsMfa = await checkMfaStatus();
      if (!needsMfa) {
        await applySessionPayload();
      }
    },
    [applySessionPayload, checkMfaStatus]
  );

  const verifyMfaCode = useCallback(
    async (code: string) => {
      const cleanCode = code.replace(/\D+/g, '').slice(0, 6);
      if (cleanCode.length !== 6) {
        throw new Error('Digite o código de 6 dígitos do seu aplicativo autenticador.');
      }
      const { data: factorsData, error: factorsErr } = await supabase.auth.mfa.listFactors();
      if (factorsErr) throw factorsErr;
      const totpFactor = factorsData?.totp?.find((f) => f.status === 'verified');
      if (!totpFactor) {
        setMfaRequired(false);
        await applySessionPayload();
        return;
      }
      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: totpFactor.id,
        code: cleanCode,
      });
      if (verifyErr) throw verifyErr;
      setMfaRequired(false);
      await applySessionPayload();
    },
    [applySessionPayload]
  );

  const registerWithEmailAccount = useCallback(
    async (input: RegisterAccountInput): Promise<RegisterResult> => {
      const firstName = input.firstName.trim();
      const lastName = input.lastName.trim();
      const username = input.username.trim();
      const email = input.email.trim();
      const specialty = input.specialty.trim() || 'Pesquisador de Segurança';
      const bio = input.bio.trim();

      if (!firstName || !lastName) {
        throw new Error('Informe seu nome e sobrenome.');
      }
      if (!USERNAME_PATTERN.test(username)) {
        throw new Error(
          'O nome de usuário (@handle) deve ter entre 3 e 32 caracteres (apenas letras, números, "_" ou "-").'
        );
      }
      if (!email) {
        throw new Error('Informe um endereço de e-mail válido.');
      }
      if (input.password.length < 6) {
        throw new Error('A senha deve ter pelo menos 6 caracteres.');
      }

      const available = await checkUsernameAvailable(username);
      if (!available) {
        throw new Error('Este nome de usuário (@handle) já está em uso.');
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password: input.password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            first_name: firstName,
            last_name: lastName,
            full_name: `${firstName} ${lastName}`,
            username,
            specialty,
            gender: input.gender,
            birthdate: input.birthdate,
            bio,
          },
        },
      });

      if (error) throw error;

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error(
          'Este endereço de e-mail já está cadastrado. Tente entrar na sua conta.'
        );
      }

      if (data.session) {
        setSupabaseUser(data.user);
        try {
          await createInitialProfile({
            username,
            firstName,
            lastName,
            specialty,
            gender: input.gender,
            birthdate: input.birthdate,
            bio,
          });
        } catch {
          // /api/me also auto-bootstraps profile if needed
        }
        await applySessionPayload();
        return { needsEmailConfirmation: false, email };
      }

      return { needsEmailConfirmation: true, email };
    },
    [applySessionPayload]
  );

  const resendConfirmationEmail = useCallback(async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Informe o e-mail cadastrado para reenviar a confirmação.');
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    if (error) throw error;
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Informe seu e-mail no campo acima para receber o link de redefinição.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) throw error;
  }, []);

  const completePasswordRecovery = useCallback(async (newPassword: string) => {
    if (newPassword.length < 6) {
      throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setIsPasswordRecovery(false);
  }, []);

  const updateOwnPassword = useCallback(async (newPassword: string) => {
    if (newPassword.length < 6) {
      throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }, []);

  const logout = useCallback(async () => {
    await signOutSupabase().catch(() => undefined);
    setSupabaseUser(null);
    setIsPasswordRecovery(false);
    clearSessionState();
  }, [clearSessionState]);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      await applySessionPayload();
    }
  }, [applySessionPayload]);

  const refreshSidebarData = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await applySessionPayload();
  }, [applySessionPayload]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.viewed).length,
    [notifications]
  );

  const unreadMessagesCount = useMemo(() => {
    if (!uid) return 0;
    return conversations.reduce((sum, c) => {
      if (c.participantA === uid) return sum + c.unreadByA;
      if (c.participantB === uid) return sum + c.unreadByB;
      return sum;
    }, 0);
  }, [conversations, uid]);

  const isAuthenticated = Boolean(supabaseUser || profile);

  const value = useMemo<AuthContextValue>(
    () => ({
      authReady,
      isAuthenticated,
      supabaseUser,
      profile,
      privateInfo,
      isAdmin,
      needsOnboarding: Boolean(authReady && supabaseUser && !profile && !sessionError),
      sessionError,
      googleAuthEnabled,
      isPasswordRecovery,
      mfaRequired,
      siteSettings,
      notifications,
      unreadNotificationsCount,
      conversations,
      unreadMessagesCount,
      pendingRequestsCount,
      sidebarGroups,
      groupInvites,
      signInWithGoogle,
      signInWithEmail,
      verifyMfaCode,
      registerWithEmailAccount,
      resendConfirmationEmail,
      sendPasswordReset,
      completePasswordRecovery,
      updateOwnPassword,
      logout,
      refreshProfile,
      refreshSidebarData,
    }),
    [
      authReady,
      isAuthenticated,
      supabaseUser,
      profile,
      privateInfo,
      isAdmin,
      sessionError,
      googleAuthEnabled,
      isPasswordRecovery,
      mfaRequired,
      siteSettings,
      notifications,
      unreadNotificationsCount,
      conversations,
      unreadMessagesCount,
      pendingRequestsCount,
      sidebarGroups,
      groupInvites,
      signInWithGoogle,
      signInWithEmail,
      verifyMfaCode,
      registerWithEmailAccount,
      resendConfirmationEmail,
      sendPasswordReset,
      completePasswordRecovery,
      updateOwnPassword,
      logout,
      refreshProfile,
      refreshSidebarData,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  return ctx;
}
