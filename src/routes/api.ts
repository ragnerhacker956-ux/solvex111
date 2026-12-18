import { Router, type Response } from 'express';
import { AppError } from '../db/errors.ts';
import {
  acceptGroupInvite,
  createGroup,
  createGroupPoll,
  declineGroupInvite,
  deleteGroupMessage,
  fetchMyGroupInvites,
  getGroupWorkspace,
  inviteUserToGroup,
  joinPublicGroup,
  leaveGroup,
  listMyAndPublicGroups,
  removeGroupMember,
  sendGroupMessage,
  setGroupMemberRole,
  toggleGroupPollClosed,
  updateGroupSettings,
  voteGroupPoll,
} from '../db/groups.ts';
import {
  acceptFriendRequest,
  addPostComment,
  createWallPost,
  deletePostComment,
  deleteWallPost,
  getConversationMessages,
  getFriendsUids,
  getIncomingFriendRequests,
  getOutgoingFriendRequests,
  getPostByIdForViewer,
  listFeedPosts,
  listProfilePosts,
  listUserConversations,
  listUserNotifications,
  markConversationRead,
  markNotificationsRead,
  removeConnection,
  sendDirectMessage,
  sendFriendRequest,
  togglePostReaction,
  updateWallPost,
} from '../db/social.ts';
import {
  completeTrainingLesson,
  createTrainingEnvironment,
  createTrainingLesson,
  deleteTrainingEnvironment,
  deleteTrainingLesson,
  enrollInTraining,
  getTrainingWorkspace,
  listTrainingEnvironments,
  updateTrainingEnvironment,
  updateTrainingLesson,
} from '../db/training.ts';
import {
  adminGrantXp,
  authenticateUserWithPassword,
  checkIsUserAdmin,
  createInitialProfile,
  getAdminDashboardStats,
  getSiteSettings,
  getUserByUsername,
  getUserProfileByUid,
  getUserRowByUid,
  getUsersByUids,
  getUserXpEvents,
  isUsernameAvailable,
  listPublicUsers,
  registerUserWithPassword,
  saveAdminSettings,
  touchUserPresence,
  updateProfileImage,
  updateProfileInfo,
} from '../db/users.ts';
import {
  clearSessionCookie,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signSessionToken,
  verifySessionToken,
} from '../lib/session.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

export const apiRouter = Router();

function handleRouteError(res: Response, error: unknown, fallback = 'Erro interno do servidor.') {
  if (error instanceof AppError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error('[API]', error);
  const message = error instanceof Error ? error.message : fallback;
  res.status(500).json({ error: message || fallback });
}

function parsePositiveId(raw: string | string[] | undefined, label = 'ID'): number {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, `${label} inválido.`);
  }
  return num;
}

function paramStr(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] || '' : raw || '';
}

async function assertSiteAdmin(req: AuthRequest) {
  const uid = req.user!.uid;
  const isAdmin = await checkIsUserAdmin(uid, req.user!.email, req.user!.email_verified);
  if (!isAdmin) {
    throw new AppError(403, 'Acesso restrito a administradores da plataforma.');
  }
}

// Public site settings & registration checks
apiRouter.get('/site-settings', async (_req, res) => {
  try {
    const settings = await getSiteSettings();
    res.json(settings);
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/auth/check-username/:username', async (req, res) => {
  try {
    const available = await isUsernameAvailable(paramStr(req.params.username));
    res.json({ available });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/auth/register', async (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const { profile, email } = await registerUserWithPassword({
      email: String(body.email || ''),
      password: String(body.password || ''),
      username: String(body.username || ''),
      firstName: String(body.firstName || ''),
      lastName: String(body.lastName || ''),
      specialty: String(body.specialty || 'Pesquisador de Segurança'),
      gender: body.gender === 'male' || body.gender === 'female' ? body.gender : 'other',
      birthdate: String(body.birthdate || ''),
      bio: String(body.bio || ''),
    });
    const token = signSessionToken(profile.uid, email);
    setSessionCookie(req, res, token);
    res.status(201).json({ token, profile });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const { profile, email } = await authenticateUserWithPassword(
      String(body.email || ''),
      String(body.password || '')
    );
    const token = signSessionToken(profile.uid, email);
    setSessionCookie(req, res, token);
    res.json({ token, profile });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/auth/session', async (req, res) => {
  try {
    const cookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME].trim()
        : '';
    if (!cookieToken) {
      res.json({ authenticated: false, token: null, profile: null });
      return;
    }
    const payload = verifySessionToken(cookieToken);
    if (!payload) {
      clearSessionCookie(req, res);
      res.json({ authenticated: false, token: null, profile: null });
      return;
    }
    const profile = await getUserProfileByUid(payload.uid);
    if (!profile) {
      clearSessionCookie(req, res);
      res.json({ authenticated: false, token: null, profile: null });
      return;
    }
    const refreshedToken = signSessionToken(profile.uid, payload.email);
    setSessionCookie(req, res, refreshedToken);
    res.json({ authenticated: true, token: refreshedToken, profile });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// Authenticated session bootstrap
apiRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [initialRow, isAdmin, settings] = await Promise.all([
      getUserRowByUid(uid),
      checkIsUserAdmin(uid, req.user!.email, req.user!.email_verified),
      getSiteSettings(),
    ]);

    let row = initialRow;
    if (!row && req.user!.authType === 'supabase' && req.user!.user_metadata) {
      const meta = req.user!.user_metadata;
      const metaUsername = typeof meta.username === 'string' ? meta.username.trim() : '';
      const metaFirstName = typeof meta.first_name === 'string' ? meta.first_name.trim() : '';
      const metaLastName = typeof meta.last_name === 'string' ? meta.last_name.trim() : '';
      if (metaUsername && metaFirstName && metaLastName) {
        try {
          await createInitialProfile({
            uid,
            email: req.user!.email || '',
            emailVerified: Boolean(req.user!.email_verified),
            username: metaUsername,
            firstName: metaFirstName,
            lastName: metaLastName,
            specialty:
              typeof meta.specialty === 'string' && meta.specialty.trim()
                ? meta.specialty.trim()
                : 'Pesquisador de Segurança',
            gender:
              meta.gender === 'male' || meta.gender === 'female' ? meta.gender : 'other',
            birthdate: typeof meta.birthdate === 'string' ? meta.birthdate : '',
            bio: typeof meta.bio === 'string' ? meta.bio : '',
            avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : undefined,
          });
          row = await getUserRowByUid(uid);
        } catch {
          // If handle is already taken or invalid, fall through to onboarding
        }
      }
    }

    if (!row) {
      res.json({
        profile: null,
        privateInfo: null,
        isAdmin,
        siteSettings: settings,
        pendingRequestsCount: 0,
        groups: [],
        groupInvites: [],
        notifications: [],
        conversations: [],
      });
      return;
    }

    const profile = await getUserProfileByUid(uid);
    const [reqs, groups, groupInvites, notifications, conversations] = await Promise.all([
      getIncomingFriendRequests(uid),
      listMyAndPublicGroups(uid),
      fetchMyGroupInvites(uid),
      listUserNotifications(uid),
      listUserConversations(uid),
    ]);

    res.json({
      profile,
      privateInfo: {
        uid: row.uid,
        email: row.email,
        birthdate: row.birthdate,
        createdAt: Math.floor(row.createdAt.getTime() / 1000),
        updatedAt: Math.floor(row.updatedAt.getTime() / 1000),
      },
      isAdmin,
      siteSettings: settings,
      pendingRequestsCount: reqs.length,
      groups: groups.filter((g) => g.isMember),
      groupInvites,
      notifications,
      conversations,
    });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/me/presence', requireAuth, async (req: AuthRequest, res) => {
  try {
    await touchUserPresence(req.user!.uid);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/profile/onboarding', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || '';
    const body = req.body as Record<string, unknown>;
    const profile = await createInitialProfile({
      uid,
      email,
      emailVerified: Boolean(req.user!.email_verified),
      username: String(body.username || ''),
      firstName: String(body.firstName || ''),
      lastName: String(body.lastName || ''),
      specialty: String(body.specialty || 'Pesquisador de Segurança'),
      gender:
        body.gender === 'male' || body.gender === 'female' ? body.gender : 'other',
      birthdate: String(body.birthdate || ''),
      bio: String(body.bio || ''),
      avatarUrl: typeof body.avatarUrl === 'string' ? body.avatarUrl : undefined,
    });
    res.json({ profile });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = req.body as Record<string, unknown>;
    const profile = await updateProfileInfo(uid, {
      firstName: String(body.firstName || ''),
      lastName: String(body.lastName || ''),
      specialty: String(body.specialty || ''),
      gender:
        body.gender === 'male' || body.gender === 'female' ? body.gender : 'other',
      bio: String(body.bio || ''),
      birthdate: String(body.birthdate || ''),
    });
    res.json({ profile });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch('/profile/image', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = req.body as Record<string, unknown>;
    const field = body.field === 'coverUrl' ? 'coverUrl' : 'avatarUrl';
    await updateProfileImage(uid, field, String(body.url || ''));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

// Users
apiRouter.get('/users', requireAuth, async (req: AuthRequest, res) => {
  try {
    const maxCount = Number(req.query.limit) || 60;
    const usersList = await listPublicUsers(maxCount);
    res.json({ users: usersList });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/users/batch', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uids = Array.isArray(req.body?.uids) ? req.body.uids.map(String) : [];
    const usersList = await getUsersByUids(uids);
    res.json({ users: usersList });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/users/by-username/:username', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getUserByUsername(paramStr(req.params.username));
    res.json({ user });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/users/:uid', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getUserProfileByUid(paramStr(req.params.uid));
    res.json({ user });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/users/:uid/xp-events', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetUid = paramStr(req.params.uid);
    if (targetUid !== req.user!.uid) {
      await assertSiteAdmin(req);
    }
    const events = await getUserXpEvents(targetUid);
    res.json({ events });
  } catch (error) {
    handleRouteError(res, error);
  }
});

// Friends
apiRouter.get('/friends/uids/:uid', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uids = await getFriendsUids(paramStr(req.params.uid));
    res.json({ uids });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/friends/requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [incoming, outgoing] = await Promise.all([
      getIncomingFriendRequests(uid),
      getOutgoingFriendRequests(uid),
    ]);
    res.json({ incoming, outgoing });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/friends/request', requireAuth, async (req: AuthRequest, res) => {
  try {
    await sendFriendRequest(req.user!.uid, String(req.body?.toUid || ''));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/friends/accept', requireAuth, async (req: AuthRequest, res) => {
  try {
    await acceptFriendRequest(String(req.body?.fromUid || ''), req.user!.uid);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.delete('/friends/:partnerUid', requireAuth, async (req: AuthRequest, res) => {
  try {
    await removeConnection(req.user!.uid, paramStr(req.params.partnerUid));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

// Posts
apiRouter.get('/posts/feed', requireAuth, async (req: AuthRequest, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const items = await listFeedPosts(req.user!.uid, category);
    res.json({ posts: items });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/posts/profile/:profileUid', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await listProfilePosts(paramStr(req.params.profileUid), req.user!.uid);
    res.json({ posts: items });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/posts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = parsePositiveId(req.params.id, 'Publicação');
    const item = await getPostByIdForViewer(postId, req.user!.uid);
    res.json({ item });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/posts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const id = await createWallPost({
      authorUid: req.user!.uid,
      ownerUid: String(body.ownerUid || req.user!.uid),
      wallType: body.wallType === 'group' ? 'group' : 'user',
      category: String(body.category || 'Geral'),
      text: String(body.text || ''),
      codeSnippet: typeof body.codeSnippet === 'string' ? body.codeSnippet : '',
      location: typeof body.location === 'string' ? body.location : '',
      imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl : '',
      taggedUids: Array.isArray(body.taggedUids) ? body.taggedUids.map(String) : [],
      access: Number(body.access) === 3 ? 3 : 2,
    });
    res.json({ id });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch('/posts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = parsePositiveId(req.params.id, 'Publicação');
    const isAdmin = await checkIsUserAdmin(
      req.user!.uid,
      req.user!.email,
      req.user!.email_verified
    );
    await updateWallPost(
      postId,
      req.user!.uid,
      isAdmin,
      String(req.body?.text || ''),
      String(req.body?.codeSnippet || '')
    );
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.delete('/posts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = parsePositiveId(req.params.id, 'Publicação');
    const isAdmin = await checkIsUserAdmin(
      req.user!.uid,
      req.user!.email,
      req.user!.email_verified
    );
    await deleteWallPost(postId, req.user!.uid, isAdmin);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/posts/:id/react', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = parsePositiveId(req.params.id, 'Publicação');
    await togglePostReaction(postId, req.user!.uid, String(req.body?.subtype || 'like'));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = parsePositiveId(req.params.id, 'Publicação');
    await addPostComment(postId, req.user!.uid, String(req.body?.text || ''));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.delete('/posts/:id/comments/:commentId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const postId = parsePositiveId(req.params.id, 'Publicação');
    const commentId = parsePositiveId(req.params.commentId, 'Comentário');
    const isAdmin = await checkIsUserAdmin(
      req.user!.uid,
      req.user!.email,
      req.user!.email_verified
    );
    await deletePostComment(postId, commentId, req.user!.uid, isAdmin);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

// Groups
apiRouter.get('/groups', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [groupsList, invites] = await Promise.all([
      listMyAndPublicGroups(req.user!.uid),
      fetchMyGroupInvites(req.user!.uid),
    ]);
    res.json({ groups: groupsList, invites });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/groups', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const id = await createGroup({
      ownerUid: req.user!.uid,
      title: String(body.title || ''),
      description: String(body.description || ''),
      privacy: Number(body.privacy) === 2 ? 2 : 3,
    });
    res.json({ id });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/groups/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    const data = await getGroupWorkspace(groupId, req.user!.uid);
    res.json(data);
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch('/groups/:id/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    const body = req.body as Record<string, unknown>;
    const updated = await updateGroupSettings(groupId, req.user!.uid, {
      title: typeof body.title === 'string' ? body.title : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      privacy: Number(body.privacy) === 2 ? 2 : 3,
      whoCanMessage: body.whoCanMessage === 'admins' ? 'admins' : 'all',
    });
    res.json({ group: updated });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/groups/:id/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    await joinPublicGroup(groupId, req.user!.uid);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/groups/:id/invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    await inviteUserToGroup(groupId, req.user!.uid, String(req.body?.targetUid || ''));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/groups/:id/accept-invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    await acceptGroupInvite(groupId, req.user!.uid);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/groups/:id/decline-invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    await declineGroupInvite(groupId, req.user!.uid);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/groups/:id/leave', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    await leaveGroup(groupId, req.user!.uid);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.delete('/groups/:id/members/:targetUid', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    await removeGroupMember(groupId, req.user!.uid, paramStr(req.params.targetUid));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch(
  '/groups/:id/members/:targetUid/role',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const groupId = parsePositiveId(req.params.id, 'Comunidade');
      const role = req.body?.role === 'admin' ? 'admin' : 'member';
      await setGroupMemberRole(groupId, req.user!.uid, paramStr(req.params.targetUid), role);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

apiRouter.post('/groups/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    const message = await sendGroupMessage(groupId, req.user!.uid, String(req.body?.text || ''));
    res.json({ message });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.delete(
  '/groups/:id/messages/:messageId',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const groupId = parsePositiveId(req.params.id, 'Comunidade');
      const messageId = parsePositiveId(req.params.messageId, 'Mensagem');
      await deleteGroupMessage(groupId, messageId, req.user!.uid);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

apiRouter.post('/groups/:id/polls', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    const options = Array.isArray(req.body?.options) ? req.body.options.map(String) : [];
    await createGroupPoll(groupId, req.user!.uid, String(req.body?.question || ''), options);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/groups/:id/polls/:pollId/vote', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = parsePositiveId(req.params.id, 'Comunidade');
    const pollId = parsePositiveId(req.params.pollId, 'Sondagem');
    await voteGroupPoll(groupId, pollId, req.user!.uid, Number(req.body?.optionIndex));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post(
  '/groups/:id/polls/:pollId/toggle-close',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const groupId = parsePositiveId(req.params.id, 'Comunidade');
      const pollId = parsePositiveId(req.params.pollId, 'Sondagem');
      await toggleGroupPollClosed(groupId, pollId, req.user!.uid);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

// Direct Messages
apiRouter.get('/messages/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await listUserConversations(req.user!.uid);
    res.json({ conversations: list });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get(
  '/messages/conversations/:conversationId',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const messages = await getConversationMessages(
        paramStr(req.params.conversationId),
        req.user!.uid
      );
      res.json({ messages });
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

apiRouter.post('/messages/send', requireAuth, async (req: AuthRequest, res) => {
  try {
    await sendDirectMessage(
      req.user!.uid,
      String(req.body?.toUid || ''),
      String(req.body?.text || '')
    );
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post(
  '/messages/conversations/:conversationId/read',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      await markConversationRead(paramStr(req.params.conversationId), req.user!.uid);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

// Notifications
apiRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await listUserNotifications(req.user!.uid);
    res.json({ notifications: items });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/notifications/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    await markNotificationsRead(req.user!.uid, ids);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

// Training Environments & Lessons
apiRouter.get('/training', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await listTrainingEnvironments(req.user!.uid);
    res.json(data);
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/training', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const id = await createTrainingEnvironment({
      instructorUid: req.user!.uid,
      title: String(body.title || ''),
      summary: String(body.summary || ''),
      category: String(body.category || 'Pentest Web'),
      difficulty: String(body.difficulty || 'Iniciante'),
      coverUrl: typeof body.coverUrl === 'string' ? body.coverUrl : undefined,
      estimatedMinutes: Number(body.estimatedMinutes || 60),
      visibility: body.visibility === 'draft' ? 'draft' : 'published',
    });
    res.json({ id });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/training/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const envId = parsePositiveId(req.params.id, 'Ambiente');
    const data = await getTrainingWorkspace(envId, req.user!.uid);
    res.json(data);
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch('/training/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const envId = parsePositiveId(req.params.id, 'Ambiente');
    const isAdmin = await checkIsUserAdmin(
      req.user!.uid,
      req.user!.email,
      req.user!.email_verified
    );
    const body = req.body as Record<string, unknown>;
    await updateTrainingEnvironment(envId, req.user!.uid, isAdmin, {
      title: String(body.title || ''),
      summary: String(body.summary || ''),
      category: String(body.category || 'Pentest Web'),
      difficulty: String(body.difficulty || 'Iniciante'),
      coverUrl: String(body.coverUrl || ''),
      estimatedMinutes: Number(body.estimatedMinutes || 60),
      visibility: body.visibility === 'draft' ? 'draft' : 'published',
    });
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.delete('/training/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const envId = parsePositiveId(req.params.id, 'Ambiente');
    const isAdmin = await checkIsUserAdmin(
      req.user!.uid,
      req.user!.email,
      req.user!.email_verified
    );
    await deleteTrainingEnvironment(envId, req.user!.uid, isAdmin);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/training/:id/lessons', requireAuth, async (req: AuthRequest, res) => {
  try {
    const envId = parsePositiveId(req.params.id, 'Ambiente');
    const isAdmin = await checkIsUserAdmin(
      req.user!.uid,
      req.user!.email,
      req.user!.email_verified
    );
    const body = req.body as Record<string, unknown>;
    const id = await createTrainingLesson(envId, req.user!.uid, isAdmin, {
      orderIndex: Number(body.orderIndex || 1),
      moduleName: String(body.moduleName || 'Módulo 1'),
      title: String(body.title || ''),
      lessonType: String(body.lessonType || 'theory'),
      content: String(body.content || ''),
      codeLab: typeof body.codeLab === 'string' ? body.codeLab : '',
      resourceUrl: typeof body.resourceUrl === 'string' ? body.resourceUrl : '',
      imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl : '',
      challengePrompt: typeof body.challengePrompt === 'string' ? body.challengePrompt : '',
      challengeAnswer: typeof body.challengeAnswer === 'string' ? body.challengeAnswer : '',
      xpReward: Number(body.xpReward || 25),
    });
    res.json({ id });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch(
  '/training/:id/lessons/:lessonId',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const envId = parsePositiveId(req.params.id, 'Ambiente');
      const lessonId = parsePositiveId(req.params.lessonId, 'Aula');
      const isAdmin = await checkIsUserAdmin(
        req.user!.uid,
        req.user!.email,
        req.user!.email_verified
      );
      const body = req.body as Record<string, unknown>;
      await updateTrainingLesson(envId, lessonId, req.user!.uid, isAdmin, {
        orderIndex: Number(body.orderIndex || 1),
        moduleName: String(body.moduleName || 'Módulo 1'),
        title: String(body.title || ''),
        lessonType: String(body.lessonType || 'theory'),
        content: String(body.content || ''),
        codeLab: String(body.codeLab || ''),
        resourceUrl: String(body.resourceUrl || ''),
        imageUrl: String(body.imageUrl || ''),
        challengePrompt: String(body.challengePrompt || ''),
        challengeAnswer: String(body.challengeAnswer || ''),
        xpReward: Number(body.xpReward || 25),
      });
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

apiRouter.delete(
  '/training/:id/lessons/:lessonId',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const envId = parsePositiveId(req.params.id, 'Ambiente');
      const lessonId = parsePositiveId(req.params.lessonId, 'Aula');
      const isAdmin = await checkIsUserAdmin(
        req.user!.uid,
        req.user!.email,
        req.user!.email_verified
      );
      await deleteTrainingLesson(envId, lessonId, req.user!.uid, isAdmin);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

apiRouter.post('/training/:id/enroll', requireAuth, async (req: AuthRequest, res) => {
  try {
    const envId = parsePositiveId(req.params.id, 'Ambiente');
    await enrollInTraining(envId, req.user!.uid);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post(
  '/training/:id/lessons/:lessonId/complete',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const envId = parsePositiveId(req.params.id, 'Ambiente');
      const lessonId = parsePositiveId(req.params.lessonId, 'Aula');
      const result = await completeTrainingLesson(envId, lessonId, req.user!.uid);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error);
    }
  }
);

// Admin
apiRouter.get('/admin/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await assertSiteAdmin(req);
    const stats = await getAdminDashboardStats();
    res.json(stats);
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/admin/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    await assertSiteAdmin(req);
    await saveAdminSettings(String(req.body?.siteName || ''), String(req.body?.ownerEmail || ''));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/admin/grant-xp', requireAuth, async (req: AuthRequest, res) => {
  try {
    await assertSiteAdmin(req);
    await adminGrantXp(
      String(req.body?.targetUid || ''),
      Number(req.body?.points || 10),
      String(req.body?.reason || '')
    );
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});
