import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  birthdate: text('birthdate').notNull().default(''),
  username: text('username').notNull(),
  usernameLower: text('username_lower').notNull().unique(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  fullname: text('fullname').notNull(),
  specialty: text('specialty').notNull().default('Pesquisador de Segurança'),
  gender: text('gender').notNull().default('other'),
  bio: text('bio').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  coverUrl: text('cover_url').notNull().default(''),
  visibility: text('visibility').notNull().default('public'),
  xp: integer('xp').notNull().default(0),
  passwordHash: text('password_hash').notNull().default(''),
  authProvider: text('auth_provider').notNull().default('google'),
  isAdmin: boolean('is_admin').notNull().default(false),
  lastActivity: timestamp('last_activity', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const xpEvents = pgTable('xp_events', {
  id: serial('id').primaryKey(),
  eventKey: text('event_key').notNull().unique(),
  uid: text('uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  points: integer('points').notNull(),
  label: text('label').notNull(),
  refId: text('ref_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const siteSettings = pgTable('site_settings', {
  id: text('id').primaryKey(),
  siteName: text('site_name').notNull().default('Solvex Cybersecurity'),
  language: text('language').notNull().default('pt-BR'),
  siteVersion: text('site_version').notNull().default('1.0'),
  ownerEmail: text('owner_email').notNull().default('biscato310@gmail.com'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  authorUid: text('author_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  ownerUid: text('owner_uid').notNull(),
  wallType: text('wall_type').notNull().default('user'),
  category: text('category').notNull().default('Geral'),
  text: text('text').notNull().default(''),
  codeSnippet: text('code_snippet').notNull().default(''),
  location: text('location').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  taggedUids: jsonb('tagged_uids').$type<string[]>().notNull().default([]),
  access: integer('access').notNull().default(2),
  likesCount: integer('likes_count').notNull().default(0),
  commentsCount: integer('comments_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const postComments = pgTable('post_comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .notNull()
    .references(() => posts.id, { onDelete: 'cascade' }),
  authorUid: text('author_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const postReactions = pgTable(
  'post_reactions',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    subtype: text('subtype').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_reactions_post_user_idx').on(table.postId, table.userId)]
);

export const friendRequests = pgTable(
  'friend_requests',
  {
    id: serial('id').primaryKey(),
    fromUid: text('from_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    toUid: text('to_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('friend_requests_pair_idx').on(table.fromUid, table.toUid)]
);

export const friends = pgTable(
  'friends',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    friendUid: text('friend_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('friends_pair_idx').on(table.userUid, table.friendUid)]
);

export const groups = pgTable('groups', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  privacy: integer('privacy').notNull().default(3),
  whoCanMessage: text('who_can_message').notNull().default('all'),
  coverUrl: text('cover_url').notNull().default(''),
  membersCount: integer('members_count').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const groupMembers = pgTable(
  'group_members',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('group_members_group_uid_idx').on(table.groupId, table.uid)]
);

export const groupInvites = pgTable(
  'group_invites',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    invitedUid: text('invited_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    invitedByUid: text('invited_by_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('group_invites_group_uid_idx').on(table.groupId, table.invitedUid)]
);

export const groupMessages = pgTable('group_messages', {
  id: serial('id').primaryKey(),
  groupId: integer('group_id')
    .notNull()
    .references(() => groups.id, { onDelete: 'cascade' }),
  authorUid: text('author_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const groupPolls = pgTable('group_polls', {
  id: serial('id').primaryKey(),
  groupId: integer('group_id')
    .notNull()
    .references(() => groups.id, { onDelete: 'cascade' }),
  creatorUid: text('creator_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  question: text('question').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  isClosed: boolean('is_closed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const groupPollVotes = pgTable(
  'group_poll_votes',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .notNull()
      .references(() => groupPolls.id, { onDelete: 'cascade' }),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    optionIndex: integer('option_index').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('group_poll_votes_poll_uid_idx').on(table.pollId, table.uid)]
);

export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  participantA: text('participant_a')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  participantB: text('participant_b')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  lastMessage: text('last_message').notNull().default(''),
  lastSenderUid: text('last_sender_uid').notNull(),
  unreadByA: integer('unread_by_a').notNull().default(0),
  unreadByB: integer('unread_by_b').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const directMessages = pgTable('direct_messages', {
  id: serial('id').primaryKey(),
  conversationId: text('conversation_id')
    .notNull()
    .references(() => conversations.id, { onDelete: 'cascade' }),
  fromUid: text('from_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  toUid: text('to_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  viewed: boolean('viewed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  actorUid: text('actor_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  subjectId: text('subject_id').notNull(),
  text: text('text').notNull(),
  url: text('url').notNull(),
  viewed: boolean('viewed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const trainingEnvironments = pgTable('training_environments', {
  id: serial('id').primaryKey(),
  instructorUid: text('instructor_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  category: text('category').notNull(),
  difficulty: text('difficulty').notNull(),
  coverUrl: text('cover_url').notNull().default(''),
  estimatedMinutes: integer('estimated_minutes').notNull().default(60),
  visibility: text('visibility').notNull().default('published'),
  lessonsCount: integer('lessons_count').notNull().default(0),
  studentsCount: integer('students_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const trainingLessons = pgTable('training_lessons', {
  id: serial('id').primaryKey(),
  envId: integer('env_id')
    .notNull()
    .references(() => trainingEnvironments.id, { onDelete: 'cascade' }),
  instructorUid: text('instructor_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  orderIndex: integer('order_index').notNull().default(1),
  moduleName: text('module_name').notNull().default('Módulo 1'),
  title: text('title').notNull(),
  lessonType: text('lesson_type').notNull().default('theory'),
  content: text('content').notNull(),
  codeLab: text('code_lab').notNull().default(''),
  resourceUrl: text('resource_url').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  challengePrompt: text('challenge_prompt').notNull().default(''),
  challengeAnswer: text('challenge_answer').notNull().default(''),
  xpReward: integer('xp_reward').notNull().default(25),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const trainingEnrollments = pgTable(
  'training_enrollments',
  {
    id: serial('id').primaryKey(),
    envId: integer('env_id')
      .notNull()
      .references(() => trainingEnvironments.id, { onDelete: 'cascade' }),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    completedLessonIds: jsonb('completed_lesson_ids').$type<string[]>().notNull().default([]),
    completedCount: integer('completed_count').notNull().default(0),
    progressPct: integer('progress_pct').notNull().default(0),
    isCompleted: boolean('is_completed').notNull().default(false),
    enrolledAt: timestamp('enrolled_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('training_enrollments_env_uid_idx').on(table.envId, table.uid)]
);
