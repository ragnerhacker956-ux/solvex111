import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { AppError, sanitizeStr, toUnixSec, wrapDbError } from './errors.ts';
import { db } from './index.ts';
import {
  conversations,
  directMessages,
  friendRequests,
  friends,
  groupMembers,
  groups,
  notifications,
  postComments,
  postReactions,
  posts,
} from './schema.ts';
import {
  awardXpEvent,
  getUserProfileByUid,
  getUsersByUids,
  type PublicUserRow,
} from './users.ts';

async function getUserMap(uids: string[]): Promise<Map<string, PublicUserRow>> {
  const list = await getUsersByUids(uids);
  return new Map(list.map((u) => [u.uid, u]));
}

function fallbackUser(uid: string): PublicUserRow {
  return {
    uid,
    username: 'membro',
    usernameLower: 'membro',
    firstName: 'Membro',
    lastName: 'Solvex',
    fullname: 'Membro Solvex',
    specialty: 'Comunidade Solvex',
    gender: 'other',
    bio: '',
    avatarUrl: '/themes/goblue/images/nopictures/users/larger.jpg',
    coverUrl: '/themes/goblue/images/background.jpg',
    visibility: 'public',
    xp: 0,
    lastActivity: 0,
    createdAt: 0,
    updatedAt: 0,
  };
}

function mapPostRow(r: typeof posts.$inferSelect) {
  return {
    id: String(r.id),
    authorUid: r.authorUid,
    ownerUid: r.ownerUid,
    wallType: (r.wallType === 'group' ? 'group' : 'user') as 'user' | 'group',
    category: r.category,
    text: r.text,
    codeSnippet: r.codeSnippet,
    location: r.location,
    imageUrl: r.imageUrl,
    taggedUids: Array.isArray(r.taggedUids) ? r.taggedUids : [],
    access: (r.access === 3 ? 3 : 2) as 2 | 3,
    likesCount: r.likesCount,
    commentsCount: r.commentsCount,
    createdAt: toUnixSec(r.createdAt),
    updatedAt: toUnixSec(r.updatedAt),
  };
}

export async function enrichPostsRows(
  rawRows: (typeof posts.$inferSelect)[],
  viewerUid: string
) {
  if (rawRows.length === 0) return [];
  const postIds = rawRows.map((p) => p.id);

  try {
    const [commentRows, reactionRows] = await Promise.all([
      db
        .select()
        .from(postComments)
        .where(inArray(postComments.postId, postIds))
        .orderBy(postComments.createdAt),
      db.select().from(postReactions).where(inArray(postReactions.postId, postIds)),
    ]);

    const userUids = new Set<string>();
    const groupIds = new Set<number>();

    for (const p of rawRows) {
      userUids.add(p.authorUid);
      if (p.wallType === 'user' && p.ownerUid !== p.authorUid) {
        userUids.add(p.ownerUid);
      }
      if (p.wallType === 'group') {
        const gid = Number(p.ownerUid);
        if (Number.isFinite(gid)) groupIds.add(gid);
      }
      if (Array.isArray(p.taggedUids)) {
        for (const t of p.taggedUids) userUids.add(t);
      }
    }
    for (const c of commentRows) {
      userUids.add(c.authorUid);
    }

    const [usersMap, groupRows] = await Promise.all([
      getUserMap(Array.from(userUids)),
      groupIds.size > 0
        ? db.select().from(groups).where(inArray(groups.id, Array.from(groupIds)))
        : Promise.resolve([]),
    ]);

    const groupsMap = new Map(
      groupRows.map((g) => [
        String(g.id),
        {
          id: String(g.id),
          ownerUid: g.ownerUid,
          title: g.title,
          description: g.description,
          privacy: (g.privacy === 2 ? 2 : 3) as 2 | 3,
          whoCanMessage: (g.whoCanMessage === 'admins' ? 'admins' : 'all') as 'all' | 'admins',
          coverUrl: g.coverUrl || '/themes/goblue/images/background.jpg',
          membersCount: g.membersCount,
          createdAt: toUnixSec(g.createdAt),
          updatedAt: toUnixSec(g.updatedAt),
        },
      ])
    );

    const commentsByPost = new Map<number, typeof commentRows>();
    for (const c of commentRows) {
      const arr = commentsByPost.get(c.postId) || [];
      arr.push(c);
      commentsByPost.set(c.postId, arr);
    }

    const reactionsByPost = new Map<number, typeof reactionRows>();
    for (const r of reactionRows) {
      const arr = reactionsByPost.get(r.postId) || [];
      arr.push(r);
      reactionsByPost.set(r.postId, arr);
    }

    return rawRows.map((p) => {
      const mapped = mapPostRow(p);
      const pComments = (commentsByPost.get(p.id) || []).map((c) => ({
        id: String(c.id),
        postId: String(c.postId),
        authorUid: c.authorUid,
        text: c.text,
        createdAt: toUnixSec(c.createdAt),
        author: usersMap.get(c.authorUid) || fallbackUser(c.authorUid),
      }));

      const reactionCounts: Record<string, number> = {};
      let viewerReaction: string | null = null;
      for (const r of reactionsByPost.get(p.id) || []) {
        reactionCounts[r.subtype] = (reactionCounts[r.subtype] || 0) + 1;
        if (r.userId === viewerUid) {
          viewerReaction = r.subtype;
        }
      }

      return {
        post: mapped,
        author: usersMap.get(p.authorUid) || fallbackUser(p.authorUid),
        targetOwner:
          p.wallType === 'user' && p.ownerUid !== p.authorUid
            ? usersMap.get(p.ownerUid) || null
            : null,
        targetGroup: p.wallType === 'group' ? groupsMap.get(p.ownerUid) || null : null,
        taggedFriends: mapped.taggedUids
          .map((id) => usersMap.get(id))
          .filter((u): u is PublicUserRow => Boolean(u)),
        comments: pComments,
        reactionCounts,
        viewerReaction,
      };
    });
  } catch (error) {
    wrapDbError('enrichPostsRows', error);
  }
}

export async function listFeedPosts(viewerUid: string, category?: string) {
  try {
    const friendRows = await db
      .select({ friendUid: friends.friendUid })
      .from(friends)
      .where(eq(friends.userUid, viewerUid));
    const friendSet = new Set(friendRows.map((f) => f.friendUid));

    const allUserPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.wallType, 'user'))
      .orderBy(desc(posts.createdAt))
      .limit(100);

    const visible = allUserPosts
      .filter(
        (p) =>
          p.access === 2 || p.authorUid === viewerUid || friendSet.has(p.authorUid)
      )
      .filter((p) => !category || category === 'Todas' || p.category === category);

    return await enrichPostsRows(visible, viewerUid);
  } catch (error) {
    wrapDbError('listFeedPosts', error);
  }
}

export async function listProfilePosts(profileUid: string, viewerUid: string) {
  try {
    const isFriendRow = await db
      .select({ id: friends.id })
      .from(friends)
      .where(and(eq(friends.userUid, viewerUid), eq(friends.friendUid, profileUid)))
      .limit(1);
    const isFriend = isFriendRow.length > 0;

    const rows = await db
      .select()
      .from(posts)
      .where(
        and(
          eq(posts.wallType, 'user'),
          or(eq(posts.authorUid, profileUid), eq(posts.ownerUid, profileUid))
        )
      )
      .orderBy(desc(posts.createdAt))
      .limit(80);

    const visible = rows.filter(
      (p) =>
        p.access === 2 ||
        profileUid === viewerUid ||
        p.authorUid === viewerUid ||
        isFriend
    );

    return await enrichPostsRows(visible, viewerUid);
  } catch (error) {
    wrapDbError('listProfilePosts', error);
  }
}

export async function getPostByIdForViewer(postId: number, viewerUid: string) {
  try {
    const rows = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    const post = rows[0];
    if (!post) return null;

    if (post.wallType === 'group') {
      const gid = Number(post.ownerUid);
      const [grp] = await db.select().from(groups).where(eq(groups.id, gid)).limit(1);
      if (!grp) return null;
      if (grp.privacy !== 2 && grp.ownerUid !== viewerUid) {
        const mem = await db
          .select({ id: groupMembers.id })
          .from(groupMembers)
          .where(and(eq(groupMembers.groupId, gid), eq(groupMembers.uid, viewerUid)))
          .limit(1);
        if (mem.length === 0) {
          throw new AppError(403, 'Acesso restrito a esta publicação privada.');
        }
      }
    } else if (post.access === 3 && post.authorUid !== viewerUid && post.ownerUid !== viewerUid) {
      const friendRow = await db
        .select({ id: friends.id })
        .from(friends)
        .where(and(eq(friends.userUid, viewerUid), eq(friends.friendUid, post.authorUid)))
        .limit(1);
      if (friendRow.length === 0) {
        throw new AppError(403, 'Publicação restrita às conexões do autor.');
      }
    }

    const [enriched] = await enrichPostsRows([post], viewerUid);
    return enriched || null;
  } catch (error) {
    wrapDbError('getPostByIdForViewer', error);
  }
}

export async function createWallPost(params: {
  authorUid: string;
  ownerUid: string;
  wallType: 'user' | 'group';
  category: string;
  text: string;
  codeSnippet?: string;
  location?: string;
  imageUrl?: string;
  taggedUids?: string[];
  access: 2 | 3;
}) {
  const text = sanitizeStr(params.text, 5000);
  const codeSnippet = sanitizeStr(params.codeSnippet, 10000);
  const location = sanitizeStr(params.location, 120);
  const imageUrl = sanitizeStr(params.imageUrl, 500);
  const taggedUids = (params.taggedUids || []).slice(0, 10);

  if (!text && !codeSnippet && !imageUrl) {
    throw new AppError(400, 'Adicione texto, código ou uma imagem à publicação.');
  }

  try {
    if (params.wallType === 'group') {
      const gid = Number(params.ownerUid);
      if (!Number.isFinite(gid)) throw new AppError(400, 'Comunidade inválida.');
      const [grp] = await db.select().from(groups).where(eq(groups.id, gid)).limit(1);
      if (!grp) throw new AppError(404, 'Comunidade não encontrada.');

      const [member] = await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, gid), eq(groupMembers.uid, params.authorUid)))
        .limit(1);

      if (!member) {
        throw new AppError(403, 'Apenas participantes podem publicar nesta comunidade.');
      }
      if (
        grp.whoCanMessage === 'admins' &&
        member.role !== 'owner' &&
        member.role !== 'admin'
      ) {
        throw new AppError(
          403,
          'Apenas administradores da comunidade podem enviar publicações no momento.'
        );
      }
    }

    const [created] = await db
      .insert(posts)
      .values({
        authorUid: params.authorUid,
        ownerUid: params.ownerUid,
        wallType: params.wallType,
        category: sanitizeStr(params.category || 'Geral', 60),
        text,
        codeSnippet,
        location,
        imageUrl,
        taggedUids,
        access: params.wallType === 'group' ? 3 : params.access === 3 ? 3 : 2,
      })
      .returning();

    await awardXpEvent({
      uid: params.authorUid,
      action: 'post',
      points: 15,
      label: `Publicação técnica em ${params.category}`,
      refId: String(created.id),
    });

    return String(created.id);
  } catch (error) {
    wrapDbError('createWallPost', error);
  }
}

export async function updateWallPost(
  postId: number,
  actorUid: string,
  isAdmin: boolean,
  text: string,
  codeSnippet: string
) {
  const cleanText = sanitizeStr(text, 5000);
  const cleanCode = sanitizeStr(codeSnippet, 10000);
  if (!cleanText && !cleanCode) {
    throw new AppError(400, 'A publicação não pode ficar vazia.');
  }

  try {
    const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!existing) throw new AppError(404, 'Publicação não encontrada.');
    if (existing.authorUid !== actorUid && !isAdmin) {
      throw new AppError(403, 'Você não tem permissão para editar esta publicação.');
    }

    await db
      .update(posts)
      .set({ text: cleanText, codeSnippet: cleanCode, updatedAt: new Date() })
      .where(eq(posts.id, postId));
  } catch (error) {
    wrapDbError('updateWallPost', error);
  }
}

export async function deleteWallPost(postId: number, actorUid: string, isSiteAdmin: boolean) {
  try {
    const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!existing) throw new AppError(404, 'Publicação não encontrada.');

    let canDelete =
      existing.authorUid === actorUid || existing.ownerUid === actorUid || isSiteAdmin;

    if (!canDelete && existing.wallType === 'group') {
      const gid = Number(existing.ownerUid);
      const [mem] = await db
        .select({ role: groupMembers.role })
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, gid), eq(groupMembers.uid, actorUid)))
        .limit(1);
      if (mem && (mem.role === 'owner' || mem.role === 'admin')) {
        canDelete = true;
      }
    }

    if (!canDelete) {
      throw new AppError(403, 'Sem permissão para excluir esta publicação.');
    }

    await db.delete(posts).where(eq(posts.id, postId));
  } catch (error) {
    wrapDbError('deleteWallPost', error);
  }
}

export async function togglePostReaction(postId: number, actorUid: string, subtype: string) {
  try {
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) throw new AppError(404, 'Publicação não encontrada.');
    const actor = await getUserProfileByUid(actorUid);

    await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(postReactions)
        .where(and(eq(postReactions.postId, postId), eq(postReactions.userId, actorUid)))
        .limit(1);

      if (existing[0]) {
        if (existing[0].subtype === subtype) {
          await tx.delete(postReactions).where(eq(postReactions.id, existing[0].id));
          await tx
            .update(posts)
            .set({ likesCount: sql`GREATEST(0, ${posts.likesCount} - 1)`, updatedAt: new Date() })
            .where(eq(posts.id, postId));
        } else {
          await tx
            .update(postReactions)
            .set({ subtype, updatedAt: new Date() })
            .where(eq(postReactions.id, existing[0].id));
        }
      } else {
        await tx.insert(postReactions).values({
          postId,
          userId: actorUid,
          subtype,
          updatedAt: new Date(),
        });
        await tx
          .update(posts)
          .set({ likesCount: sql`${posts.likesCount} + 1`, updatedAt: new Date() })
          .where(eq(posts.id, postId));

        if (post.authorUid !== actorUid && actor) {
          await tx.insert(notifications).values({
            ownerUid: post.authorUid,
            actorUid,
            type: 'like:post',
            subjectId: String(postId),
            text: `${actor.fullname} reagiu à sua publicação técnica.`,
            url:
              post.wallType === 'group' ? `/group/${post.ownerUid}` : `/post/view/${postId}`,
            viewed: false,
          });
        }
      }
    });
  } catch (error) {
    wrapDbError('togglePostReaction', error);
  }
}

export async function addPostComment(postId: number, actorUid: string, text: string) {
  const cleanText = sanitizeStr(text, 2000);
  if (!cleanText) throw new AppError(400, 'O comentário não pode ficar vazio.');

  try {
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) throw new AppError(404, 'Publicação não encontrada.');
    const actor = await getUserProfileByUid(actorUid);

    const commentId = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(postComments)
        .values({
          postId,
          authorUid: actorUid,
          text: cleanText,
        })
        .returning({ id: postComments.id });

      await tx
        .update(posts)
        .set({ commentsCount: sql`${posts.commentsCount} + 1`, updatedAt: new Date() })
        .where(eq(posts.id, postId));

      if (post.authorUid !== actorUid && actor) {
        await tx.insert(notifications).values({
          ownerUid: post.authorUid,
          actorUid,
          type: 'comments:post',
          subjectId: String(postId),
          text: `${actor.fullname} comentou na sua publicação técnica.`,
          url:
            post.wallType === 'group' ? `/group/${post.ownerUid}` : `/post/view/${postId}`,
          viewed: false,
        });
      }
      return inserted.id;
    });

    await awardXpEvent({
      uid: actorUid,
      action: 'comment',
      points: 5,
      label: 'Comentário em publicação técnica',
      refId: String(commentId),
    });
  } catch (error) {
    wrapDbError('addPostComment', error);
  }
}

export async function deletePostComment(
  postId: number,
  commentId: number,
  actorUid: string,
  isSiteAdmin: boolean
) {
  try {
    const [comment] = await db
      .select()
      .from(postComments)
      .where(and(eq(postComments.id, commentId), eq(postComments.postId, postId)))
      .limit(1);
    if (!comment) throw new AppError(404, 'Comentário não encontrado.');

    let canDelete = comment.authorUid === actorUid || isSiteAdmin;
    if (!canDelete) {
      const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
      if (post) {
        if (post.ownerUid === actorUid) {
          canDelete = true;
        } else if (post.wallType === 'group') {
          const gid = Number(post.ownerUid);
          const [mem] = await db
            .select({ role: groupMembers.role })
            .from(groupMembers)
            .where(and(eq(groupMembers.groupId, gid), eq(groupMembers.uid, actorUid)))
            .limit(1);
          if (mem && (mem.role === 'owner' || mem.role === 'admin')) {
            canDelete = true;
          }
        }
      }
    }

    if (!canDelete) {
      throw new AppError(403, 'Sem permissão para excluir este comentário.');
    }

    await db.transaction(async (tx) => {
      await tx.delete(postComments).where(eq(postComments.id, commentId));
      await tx
        .update(posts)
        .set({
          commentsCount: sql`GREATEST(0, ${posts.commentsCount} - 1)`,
          updatedAt: new Date(),
        })
        .where(eq(posts.id, postId));
    });
  } catch (error) {
    wrapDbError('deletePostComment', error);
  }
}

export async function getFriendsUids(uid: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ friendUid: friends.friendUid })
      .from(friends)
      .where(eq(friends.userUid, uid));
    return rows.map((r) => r.friendUid);
  } catch (error) {
    wrapDbError('getFriendsUids', error);
  }
}

export async function getIncomingFriendRequests(uid: string) {
  try {
    const rows = await db
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.toUid, uid), eq(friendRequests.status, 'pending')))
      .orderBy(desc(friendRequests.createdAt));

    return rows.map((r) => ({
      id: String(r.id),
      fromUid: r.fromUid,
      toUid: r.toUid,
      status: r.status as 'pending' | 'accepted' | 'rejected',
      createdAt: toUnixSec(r.createdAt),
      updatedAt: toUnixSec(r.updatedAt),
    }));
  } catch (error) {
    wrapDbError('getIncomingFriendRequests', error);
  }
}

export async function getOutgoingFriendRequests(uid: string) {
  try {
    const rows = await db
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.fromUid, uid), eq(friendRequests.status, 'pending')))
      .orderBy(desc(friendRequests.createdAt));

    return rows.map((r) => ({
      id: String(r.id),
      fromUid: r.fromUid,
      toUid: r.toUid,
      status: r.status as 'pending' | 'accepted' | 'rejected',
      createdAt: toUnixSec(r.createdAt),
      updatedAt: toUnixSec(r.updatedAt),
    }));
  } catch (error) {
    wrapDbError('getOutgoingFriendRequests', error);
  }
}

export async function sendFriendRequest(fromUid: string, toUid: string) {
  if (fromUid === toUid) return;
  try {
    const actor = await getUserProfileByUid(fromUid);
    if (!actor) throw new AppError(404, 'Perfil não encontrado.');

    const existing = await db
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.fromUid, fromUid), eq(friendRequests.toUid, toUid)))
      .limit(1);

    if (existing[0]?.status === 'pending') return;

    await db.transaction(async (tx) => {
      await tx
        .insert(friendRequests)
        .values({ fromUid, toUid, status: 'pending', updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [friendRequests.fromUid, friendRequests.toUid],
          set: { status: 'pending', updatedAt: new Date() },
        });

      await tx.insert(notifications).values({
        ownerUid: toUid,
        actorUid: fromUid,
        type: 'friend:request',
        subjectId: fromUid,
        text: `${actor.fullname} enviou uma solicitação de conexão.`,
        url: `/u/${actor.username}`,
        viewed: false,
      });
    });
  } catch (error) {
    wrapDbError('sendFriendRequest', error);
  }
}

export async function acceptFriendRequest(fromUid: string, acceptorUid: string) {
  try {
    const acceptor = await getUserProfileByUid(acceptorUid);
    if (!acceptor) throw new AppError(404, 'Perfil não encontrado.');

    await db.transaction(async (tx) => {
      await tx
        .update(friendRequests)
        .set({ status: 'accepted', updatedAt: new Date() })
        .where(
          and(eq(friendRequests.fromUid, fromUid), eq(friendRequests.toUid, acceptorUid))
        );

      await tx
        .insert(friends)
        .values([
          { userUid: acceptorUid, friendUid: fromUid },
          { userUid: fromUid, friendUid: acceptorUid },
        ])
        .onConflictDoNothing();

      await tx.insert(notifications).values({
        ownerUid: fromUid,
        actorUid: acceptorUid,
        type: 'friend:accept',
        subjectId: acceptorUid,
        text: `${acceptor.fullname} aceitou sua solicitação de conexão.`,
        url: `/u/${acceptor.username}`,
        viewed: false,
      });
    });

    await awardXpEvent({
      uid: acceptorUid,
      action: 'friend',
      points: 10,
      label: 'Nova conexão aceita na rede',
      refId: fromUid,
    });
  } catch (error) {
    wrapDbError('acceptFriendRequest', error);
  }
}

export async function removeConnection(uidA: string, uidB: string) {
  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(friends)
        .where(
          or(
            and(eq(friends.userUid, uidA), eq(friends.friendUid, uidB)),
            and(eq(friends.userUid, uidB), eq(friends.friendUid, uidA))
          )
        );
      await tx
        .delete(friendRequests)
        .where(
          or(
            and(eq(friendRequests.fromUid, uidA), eq(friendRequests.toUid, uidB)),
            and(eq(friendRequests.fromUid, uidB), eq(friendRequests.toUid, uidA))
          )
        );
    });
  } catch (error) {
    wrapDbError('removeConnection', error);
  }
}

export async function listUserConversations(uid: string) {
  try {
    const rows = await db
      .select()
      .from(conversations)
      .where(or(eq(conversations.participantA, uid), eq(conversations.participantB, uid)))
      .orderBy(desc(conversations.updatedAt))
      .limit(50);

    return rows.map((c) => ({
      id: c.id,
      participantA: c.participantA,
      participantB: c.participantB,
      lastMessage: c.lastMessage,
      lastSenderUid: c.lastSenderUid,
      unreadByA: c.unreadByA,
      unreadByB: c.unreadByB,
      updatedAt: toUnixSec(c.updatedAt),
    }));
  } catch (error) {
    wrapDbError('listUserConversations', error);
  }
}

export async function getConversationMessages(conversationId: string, viewerUid: string) {
  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    if (!conv) return [];
    if (conv.participantA !== viewerUid && conv.participantB !== viewerUid) {
      throw new AppError(403, 'Sem acesso a esta conversa.');
    }

    const rows = await db
      .select()
      .from(directMessages)
      .where(eq(directMessages.conversationId, conversationId))
      .orderBy(directMessages.createdAt)
      .limit(200);

    return rows.map((m) => ({
      id: String(m.id),
      conversationId: m.conversationId,
      fromUid: m.fromUid,
      toUid: m.toUid,
      text: m.text,
      viewed: m.viewed,
      createdAt: toUnixSec(m.createdAt),
    }));
  } catch (error) {
    wrapDbError('getConversationMessages', error);
  }
}

export async function sendDirectMessage(fromUid: string, toUid: string, text: string) {
  const cleanText = sanitizeStr(text, 4000);
  if (!cleanText || fromUid === toUid) {
    throw new AppError(400, 'Mensagem inválida.');
  }

  const [participantA, participantB] =
    fromUid < toUid ? [fromUid, toUid] : [toUid, fromUid];
  const conversationId = `${participantA}_${participantB}`;
  const preview = cleanText.slice(0, 500);

  try {
    await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .limit(1);

      if (existing[0]) {
        await tx
          .update(conversations)
          .set({
            lastMessage: preview,
            lastSenderUid: fromUid,
            unreadByA:
              participantA === toUid ? existing[0].unreadByA + 1 : 0,
            unreadByB:
              participantB === toUid ? existing[0].unreadByB + 1 : 0,
            updatedAt: new Date(),
          })
          .where(eq(conversations.id, conversationId));
      } else {
        await tx.insert(conversations).values({
          id: conversationId,
          participantA,
          participantB,
          lastMessage: preview,
          lastSenderUid: fromUid,
          unreadByA: participantA === toUid ? 1 : 0,
          unreadByB: participantB === toUid ? 1 : 0,
          updatedAt: new Date(),
        });
      }

      await tx.insert(directMessages).values({
        conversationId,
        fromUid,
        toUid,
        text: cleanText,
        viewed: false,
      });
    });
  } catch (error) {
    wrapDbError('sendDirectMessage', error);
  }
}

export async function markConversationRead(conversationId: string, viewerUid: string) {
  try {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    if (!conv) return;
    if (conv.participantA !== viewerUid && conv.participantB !== viewerUid) {
      return;
    }
    const isA = conv.participantA === viewerUid;
    await db
      .update(conversations)
      .set(isA ? { unreadByA: 0 } : { unreadByB: 0 })
      .where(eq(conversations.id, conversationId));
  } catch (error) {
    wrapDbError('markConversationRead', error);
  }
}

export async function listUserNotifications(uid: string) {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.ownerUid, uid))
      .orderBy(desc(notifications.createdAt))
      .limit(40);

    return rows.map((n) => ({
      id: String(n.id),
      ownerUid: n.ownerUid,
      actorUid: n.actorUid,
      type: n.type,
      subjectId: n.subjectId,
      text: n.text,
      url: n.url,
      viewed: n.viewed,
      createdAt: toUnixSec(n.createdAt),
    }));
  } catch (error) {
    wrapDbError('listUserNotifications', error);
  }
}

export async function markNotificationsRead(uid: string, unreadIds: string[]) {
  const ids = unreadIds.map((s) => Number(s)).filter((n) => Number.isFinite(n));
  if (ids.length === 0) return;
  try {
    await db
      .update(notifications)
      .set({ viewed: true })
      .where(and(eq(notifications.ownerUid, uid), inArray(notifications.id, ids)));
  } catch (error) {
    wrapDbError('markNotificationsRead', error);
  }
}
