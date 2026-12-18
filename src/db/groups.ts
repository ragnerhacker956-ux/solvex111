import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { AppError, DEFAULT_COVER, sanitizeStr, toUnixSec, wrapDbError } from './errors.ts';
import { db } from './index.ts';
import {
  groupInvites,
  groupMembers,
  groupMessages,
  groupPolls,
  groupPollVotes,
  groups,
  notifications,
  posts,
} from './schema.ts';
import { enrichPostsRows } from './social.ts';
import { getUserProfileByUid, getUsersByUids } from './users.ts';

function mapGroup(g: typeof groups.$inferSelect) {
  return {
    id: String(g.id),
    ownerUid: g.ownerUid,
    title: g.title,
    description: g.description,
    privacy: (g.privacy === 2 ? 2 : 3) as 2 | 3,
    whoCanMessage: (g.whoCanMessage === 'admins' ? 'admins' : 'all') as 'all' | 'admins',
    coverUrl: g.coverUrl || DEFAULT_COVER,
    membersCount: g.membersCount,
    createdAt: toUnixSec(g.createdAt),
    updatedAt: toUnixSec(g.updatedAt),
  };
}

async function getMemberRecord(groupId: number, uid: string) {
  const rows = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.uid, uid)))
    .limit(1);
  return rows[0] || null;
}

function isGroupAdminRole(role?: string | null) {
  return role === 'owner' || role === 'admin';
}

export async function listMyAndPublicGroups(viewerUid: string) {
  try {
    const memberGroupIdsRows = await db
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .where(eq(groupMembers.uid, viewerUid));
    const memberIds = memberGroupIdsRows.map((r) => r.groupId);

    // Private groups (privacy = 3) are NEVER shown unless viewer is owner or member!
    // Public groups (privacy = 2) can be discovered if an admin explicitly set the group to public.
    const whereClause =
      memberIds.length > 0
        ? or(
            eq(groups.ownerUid, viewerUid),
            inArray(groups.id, memberIds),
            eq(groups.privacy, 2)
          )
        : or(eq(groups.ownerUid, viewerUid), eq(groups.privacy, 2));

    const rows = await db
      .select()
      .from(groups)
      .where(whereClause)
      .orderBy(desc(groups.createdAt))
      .limit(80);

    return rows.map((g) => ({
      ...mapGroup(g),
      isMember: g.ownerUid === viewerUid || memberIds.includes(g.id),
    }));
  } catch (error) {
    wrapDbError('listMyAndPublicGroups', error);
  }
}

export async function fetchMyGroupInvites(uid: string) {
  try {
    const rows = await db
      .select({
        groupId: groupInvites.groupId,
        invitedUid: groupInvites.invitedUid,
        invitedByUid: groupInvites.invitedByUid,
        createdAt: groupInvites.createdAt,
        groupTitle: groups.title,
      })
      .from(groupInvites)
      .innerJoin(groups, eq(groupInvites.groupId, groups.id))
      .where(eq(groupInvites.invitedUid, uid))
      .orderBy(desc(groupInvites.createdAt));

    return rows.map((r) => ({
      groupId: String(r.groupId),
      groupTitle: r.groupTitle,
      invitedUid: r.invitedUid,
      invitedByUid: r.invitedByUid,
      createdAt: toUnixSec(r.createdAt),
    }));
  } catch (error) {
    wrapDbError('fetchMyGroupInvites', error);
  }
}

export async function createGroup(params: {
  ownerUid: string;
  title: string;
  description: string;
  privacy: 2 | 3;
}) {
  const title = sanitizeStr(params.title, 100);
  const description = sanitizeStr(params.description, 1000);
  if (title.length < 2) {
    throw new AppError(400, 'O nome da comunidade deve ter pelo menos 2 caracteres.');
  }

  try {
    const groupId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(groups)
        .values({
          ownerUid: params.ownerUid,
          title,
          description,
          privacy: params.privacy === 2 ? 2 : 3,
          whoCanMessage: 'all',
          coverUrl: DEFAULT_COVER,
          membersCount: 1,
        })
        .returning({ id: groups.id });

      await tx.insert(groupMembers).values({
        groupId: created.id,
        uid: params.ownerUid,
        role: 'owner',
      });

      return created.id;
    });

    return String(groupId);
  } catch (error) {
    wrapDbError('createGroup', error);
  }
}

export async function getGroupWorkspace(groupId: number, viewerUid: string) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) return null;

    const viewerMember = await getMemberRecord(groupId, viewerUid);
    const isOwner = grp.ownerUid === viewerUid;
    const isMember = Boolean(viewerMember) || isOwner;
    const isGroupAdmin = isOwner || isGroupAdminRole(viewerMember?.role);

    if (grp.privacy !== 2 && !isMember) {
      throw new AppError(
        403,
        'Comunidade privada e oculta. Acesso restrito aos integrantes convidados.'
      );
    }

    const memberRows = await db
      .select()
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));

    const postRows = await db
      .select()
      .from(posts)
      .where(and(eq(posts.wallType, 'group'), eq(posts.ownerUid, String(groupId))))
      .orderBy(desc(posts.createdAt))
      .limit(50);

    const msgRows = isMember
      ? await db
          .select()
          .from(groupMessages)
          .where(eq(groupMessages.groupId, groupId))
          .orderBy(groupMessages.createdAt)
          .limit(150)
      : [];

    const pollRows = isMember
      ? await db
          .select()
          .from(groupPolls)
          .where(eq(groupPolls.groupId, groupId))
          .orderBy(desc(groupPolls.createdAt))
          .limit(30)
      : [];

    const pollIds = pollRows.map((p) => p.id);
    const voteRows =
      pollIds.length > 0
        ? await db.select().from(groupPollVotes).where(inArray(groupPollVotes.pollId, pollIds))
        : [];

    const pendingInvites = isGroupAdmin
      ? await db
          .select({ invitedUid: groupInvites.invitedUid })
          .from(groupInvites)
          .where(eq(groupInvites.groupId, groupId))
      : [];

    const enrichedPosts = await enrichPostsRows(postRows, viewerUid);

    return {
      group: mapGroup(grp),
      viewerRole: isOwner ? 'owner' : viewerMember?.role || null,
      isMember,
      isGroupAdmin,
      members: memberRows.map((m) => ({
        groupId: String(m.groupId),
        uid: m.uid,
        role: (m.role === 'owner' || m.role === 'admin' ? m.role : 'member') as
          | 'owner'
          | 'admin'
          | 'member',
        joinedAt: toUnixSec(m.joinedAt),
      })),
      pendingInviteUids: pendingInvites.map((i) => i.invitedUid),
      posts: enrichedPosts,
      messages: msgRows.map((m) => ({
        id: String(m.id),
        groupId: String(m.groupId),
        authorUid: m.authorUid,
        text: m.text,
        createdAt: toUnixSec(m.createdAt),
      })),
      polls: pollRows.map((p) => {
        const pVotes = voteRows.filter((v) => v.pollId === p.id);
        const counts = p.options.map(
          (_opt, idx) => pVotes.filter((v) => v.optionIndex === idx).length
        );
        const viewerVote = pVotes.find((v) => v.uid === viewerUid)?.optionIndex ?? null;
        return {
          id: String(p.id),
          groupId: String(p.groupId),
          creatorUid: p.creatorUid,
          question: p.question,
          options: p.options,
          counts,
          totalVotes: pVotes.length,
          viewerVote,
          isClosed: p.isClosed,
          createdAt: toUnixSec(p.createdAt),
        };
      }),
    };
  } catch (error) {
    wrapDbError('getGroupWorkspace', error);
  }
}

export async function joinPublicGroup(groupId: number, uid: string) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');
    if (grp.privacy !== 2) {
      throw new AppError(403, 'Esta comunidade é privada. Acesso apenas por convite.');
    }

    await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(groupMembers)
        .values({ groupId, uid, role: 'member' })
        .onConflictDoNothing()
        .returning({ id: groupMembers.id });

      if (inserted.length > 0) {
        await tx
          .update(groups)
          .set({ membersCount: sql`${groups.membersCount} + 1`, updatedAt: new Date() })
          .where(eq(groups.id, groupId));
      }
    });
  } catch (error) {
    wrapDbError('joinPublicGroup', error);
  }
}

export async function inviteUserToGroup(
  groupId: number,
  actorUid: string,
  targetUid: string
) {
  if (actorUid === targetUid) return;
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');

    const actorMem = await getMemberRecord(groupId, actorUid);
    if (grp.ownerUid !== actorUid && !isGroupAdminRole(actorMem?.role)) {
      throw new AppError(403, 'Apenas administradores da comunidade podem convidar membros.');
    }

    const actor = await getUserProfileByUid(actorUid);
    await db.transaction(async (tx) => {
      await tx
        .insert(groupInvites)
        .values({ groupId, invitedUid: targetUid, invitedByUid: actorUid })
        .onConflictDoNothing();

      if (actor) {
        await tx.insert(notifications).values({
          ownerUid: targetUid,
          actorUid,
          type: 'group:invite',
          subjectId: String(groupId),
          text: `${actor.fullname} convidou você para a comunidade "${grp.title}".`,
          url: '/groups/all',
          viewed: false,
        });
      }
    });
  } catch (error) {
    wrapDbError('inviteUserToGroup', error);
  }
}

export async function acceptGroupInvite(groupId: number, uid: string) {
  try {
    const [invite] = await db
      .select()
      .from(groupInvites)
      .where(and(eq(groupInvites.groupId, groupId), eq(groupInvites.invitedUid, uid)))
      .limit(1);

    if (!invite) {
      throw new AppError(404, 'Convite não encontrado.');
    }

    await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(groupMembers)
        .values({ groupId, uid, role: 'member' })
        .onConflictDoNothing()
        .returning({ id: groupMembers.id });

      if (inserted.length > 0) {
        await tx
          .update(groups)
          .set({ membersCount: sql`${groups.membersCount} + 1`, updatedAt: new Date() })
          .where(eq(groups.id, groupId));
      }

      await tx
        .delete(groupInvites)
        .where(and(eq(groupInvites.groupId, groupId), eq(groupInvites.invitedUid, uid)));
    });
  } catch (error) {
    wrapDbError('acceptGroupInvite', error);
  }
}

export async function declineGroupInvite(groupId: number, uid: string) {
  try {
    await db
      .delete(groupInvites)
      .where(and(eq(groupInvites.groupId, groupId), eq(groupInvites.invitedUid, uid)));
  } catch (error) {
    wrapDbError('declineGroupInvite', error);
  }
}

export async function leaveGroup(groupId: number, uid: string) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');
    if (grp.ownerUid === uid) {
      throw new AppError(400, 'O organizador fundador não pode sair da comunidade.');
    }

    await db.transaction(async (tx) => {
      const deleted = await tx
        .delete(groupMembers)
        .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.uid, uid)))
        .returning({ id: groupMembers.id });

      if (deleted.length > 0) {
        await tx
          .update(groups)
          .set({
            membersCount: sql`GREATEST(1, ${groups.membersCount} - 1)`,
            updatedAt: new Date(),
          })
          .where(eq(groups.id, groupId));
      }
    });
  } catch (error) {
    wrapDbError('leaveGroup', error);
  }
}

export async function removeGroupMember(
  groupId: number,
  actorUid: string,
  targetUid: string
) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');
    if (targetUid === grp.ownerUid) {
      throw new AppError(400, 'Não é possível remover o fundador da comunidade.');
    }

    const actorMem = await getMemberRecord(groupId, actorUid);
    if (grp.ownerUid !== actorUid && !isGroupAdminRole(actorMem?.role)) {
      throw new AppError(403, 'Apenas administradores do grupo podem remover membros.');
    }

    await db.transaction(async (tx) => {
      const deleted = await tx
        .delete(groupMembers)
        .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.uid, targetUid)))
        .returning({ id: groupMembers.id });

      if (deleted.length > 0) {
        await tx
          .update(groups)
          .set({
            membersCount: sql`GREATEST(1, ${groups.membersCount} - 1)`,
            updatedAt: new Date(),
          })
          .where(eq(groups.id, groupId));
      }
    });
  } catch (error) {
    wrapDbError('removeGroupMember', error);
  }
}

export async function setGroupMemberRole(
  groupId: number,
  actorUid: string,
  targetUid: string,
  role: 'admin' | 'member'
) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');
    if (grp.ownerUid !== actorUid) {
      const actorMem = await getMemberRecord(groupId, actorUid);
      if (!isGroupAdminRole(actorMem?.role)) {
        throw new AppError(403, 'Apenas administradores podem gerenciar cargos do grupo.');
      }
    }
    if (targetUid === grp.ownerUid) {
      throw new AppError(400, 'O cargo do fundador não pode ser alterado.');
    }

    await db
      .update(groupMembers)
      .set({ role })
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.uid, targetUid)));
  } catch (error) {
    wrapDbError('setGroupMemberRole', error);
  }
}

export async function updateGroupSettings(
  groupId: number,
  actorUid: string,
  params: {
    title?: string;
    description?: string;
    privacy: 2 | 3;
    whoCanMessage: 'all' | 'admins';
  }
) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');

    const actorMem = await getMemberRecord(groupId, actorUid);
    if (grp.ownerUid !== actorUid && !isGroupAdminRole(actorMem?.role)) {
      throw new AppError(
        403,
        'Apenas administradores do grupo podem alterar essas configurações.'
      );
    }

    const title = params.title !== undefined ? sanitizeStr(params.title, 100) : grp.title;
    if (title.length < 2) {
      throw new AppError(400, 'O nome da comunidade deve ter pelo menos 2 caracteres.');
    }

    const description =
      params.description !== undefined
        ? sanitizeStr(params.description, 1000)
        : grp.description;

    const [updated] = await db
      .update(groups)
      .set({
        title,
        description,
        privacy: params.privacy === 2 ? 2 : 3,
        whoCanMessage: params.whoCanMessage === 'admins' ? 'admins' : 'all',
        updatedAt: new Date(),
      })
      .where(eq(groups.id, groupId))
      .returning();

    return mapGroup(updated);
  } catch (error) {
    wrapDbError('updateGroupSettings', error);
  }
}

export async function sendGroupMessage(groupId: number, actorUid: string, text: string) {
  const cleanText = sanitizeStr(text, 2000);
  if (!cleanText) throw new AppError(400, 'Escreva uma mensagem antes de enviar.');

  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');

    const mem = await getMemberRecord(groupId, actorUid);
    const isAdmin = grp.ownerUid === actorUid || isGroupAdminRole(mem?.role);
    if (!mem && grp.ownerUid !== actorUid) {
      throw new AppError(403, 'Apenas integrantes da comunidade podem enviar mensagens.');
    }
    if (grp.whoCanMessage === 'admins' && !isAdmin) {
      throw new AppError(
        403,
        'O administrador restringiu o envio de mensagens apenas para administradores.'
      );
    }

    const [created] = await db
      .insert(groupMessages)
      .values({ groupId, authorUid: actorUid, text: cleanText })
      .returning();

    return {
      id: String(created.id),
      groupId: String(created.groupId),
      authorUid: created.authorUid,
      text: created.text,
      createdAt: toUnixSec(created.createdAt),
    };
  } catch (error) {
    wrapDbError('sendGroupMessage', error);
  }
}

export async function deleteGroupMessage(
  groupId: number,
  messageId: number,
  actorUid: string
) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');

    const [msg] = await db
      .select()
      .from(groupMessages)
      .where(and(eq(groupMessages.id, messageId), eq(groupMessages.groupId, groupId)))
      .limit(1);
    if (!msg) throw new AppError(404, 'Mensagem não encontrada.');

    const mem = await getMemberRecord(groupId, actorUid);
    const isGroupAdmin = grp.ownerUid === actorUid || isGroupAdminRole(mem?.role);

    if (msg.authorUid !== actorUid && !isGroupAdmin) {
      throw new AppError(
        403,
        'Apenas administradores do grupo ou o autor podem eliminar esta mensagem.'
      );
    }

    await db.delete(groupMessages).where(eq(groupMessages.id, messageId));
  } catch (error) {
    wrapDbError('deleteGroupMessage', error);
  }
}

export async function createGroupPoll(
  groupId: number,
  actorUid: string,
  question: string,
  options: string[]
) {
  const cleanQuestion = sanitizeStr(question, 240);
  const cleanOptions = options
    .map((o) => sanitizeStr(o, 100))
    .filter(Boolean)
    .slice(0, 6);

  if (!cleanQuestion || cleanOptions.length < 2) {
    throw new AppError(400, 'Informe a pergunta e pelo menos 2 opções para a sondagem.');
  }

  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');

    const mem = await getMemberRecord(groupId, actorUid);
    if (grp.ownerUid !== actorUid && !isGroupAdminRole(mem?.role)) {
      throw new AppError(403, 'Apenas administradores podem criar sondagens no grupo.');
    }

    await db.insert(groupPolls).values({
      groupId,
      creatorUid: actorUid,
      question: cleanQuestion,
      options: cleanOptions,
    });
  } catch (error) {
    wrapDbError('createGroupPoll', error);
  }
}

export async function voteGroupPoll(
  groupId: number,
  pollId: number,
  actorUid: string,
  optionIndex: number
) {
  try {
    const mem = await getMemberRecord(groupId, actorUid);
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');
    if (!mem && grp.ownerUid !== actorUid) {
      throw new AppError(403, 'Apenas membros da comunidade podem votar.');
    }

    const [poll] = await db
      .select()
      .from(groupPolls)
      .where(and(eq(groupPolls.id, pollId), eq(groupPolls.groupId, groupId)))
      .limit(1);
    if (!poll) throw new AppError(404, 'Sondagem não encontrada.');
    if (poll.isClosed) throw new AppError(400, 'Esta sondagem já foi encerrada.');
    if (optionIndex < 0 || optionIndex >= poll.options.length) {
      throw new AppError(400, 'Opção de voto inválida.');
    }

    await db
      .insert(groupPollVotes)
      .values({ pollId, uid: actorUid, optionIndex })
      .onConflictDoUpdate({
        target: [groupPollVotes.pollId, groupPollVotes.uid],
        set: { optionIndex, createdAt: new Date() },
      });
  } catch (error) {
    wrapDbError('voteGroupPoll', error);
  }
}

export async function toggleGroupPollClosed(
  groupId: number,
  pollId: number,
  actorUid: string
) {
  try {
    const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!grp) throw new AppError(404, 'Comunidade não encontrada.');
    const mem = await getMemberRecord(groupId, actorUid);
    if (grp.ownerUid !== actorUid && !isGroupAdminRole(mem?.role)) {
      throw new AppError(403, 'Apenas administradores podem encerrar ou reabrir sondagens.');
    }

    const [poll] = await db
      .select()
      .from(groupPolls)
      .where(and(eq(groupPolls.id, pollId), eq(groupPolls.groupId, groupId)))
      .limit(1);
    if (!poll) throw new AppError(404, 'Sondagem não encontrada.');

    await db
      .update(groupPolls)
      .set({ isClosed: !poll.isClosed })
      .where(eq(groupPolls.id, pollId));
  } catch (error) {
    wrapDbError('toggleGroupPollClosed', error);
  }
}

export async function getGroupMembersUsers(groupId: number) {
  try {
    const rows = await db
      .select({ uid: groupMembers.uid })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));
    return await getUsersByUids(rows.map((r) => r.uid));
  } catch (error) {
    wrapDbError('getGroupMembersUsers', error);
  }
}
