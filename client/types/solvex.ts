export type Gender = 'male' | 'female' | 'other';

export type PrivacyLevel = 2 | 3;

export type GroupMessagePolicy = 'all' | 'admins';

export type ReactionType =
  | 'like'
  | 'love'
  | 'fire'
  | 'hack'
  | 'rocket'
  | 'learn'
  | 'haha'
  | 'wow'
  | 'sad'
  | 'angry';

export type PostCategory =
  | 'Geral'
  | 'Pentest Web'
  | 'AppSec & Código'
  | 'Red Team'
  | 'Blue Team & Defesa'
  | 'CTF & Write-up'
  | 'Bug Bounty';

export type TrainingCategory =
  | 'Pentest Web'
  | 'AppSec & Código'
  | 'Red Team'
  | 'Blue Team & Defesa'
  | 'CTF & Write-up'
  | 'Bug Bounty'
  | 'Engenharia Reversa'
  | 'Redes & Infra';

export type TrainingDifficulty = 'Iniciante' | 'Intermediário' | 'Avançado' | 'Especialista';

export type LessonType = 'theory' | 'lab' | 'ctf' | 'quiz';

export type XpAction =
  | 'post'
  | 'comment'
  | 'friend'
  | 'course_create'
  | 'lesson_create'
  | 'lesson_complete'
  | 'course_complete'
  | 'admin_award';

export interface UserProfile {
  uid: string;
  username: string;
  usernameLower: string;
  firstName: string;
  lastName: string;
  fullname: string;
  specialty: string;
  gender: Gender;
  bio: string;
  avatarUrl: string;
  coverUrl: string;
  visibility: 'public';
  xp: number;
  isAdmin?: boolean;
  isSuspended?: boolean;
  moderationNote?: string;
  lastActivity: number;
  createdAt: number;
  updatedAt: number;
}

export interface XpEvent {
  id: string;
  uid: string;
  action: XpAction;
  points: number;
  label: string;
  refId: string;
  createdAt: number;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  birthdate: string;
  createdAt: number;
  updatedAt: number;
}

export interface WallPost {
  id: string;
  authorUid: string;
  ownerUid: string;
  wallType: 'user' | 'group';
  category: PostCategory;
  text: string;
  codeSnippet: string;
  location: string;
  imageUrl: string;
  taggedUids: string[];
  access: PrivacyLevel;
  likesCount: number;
  commentsCount: number;
  projectId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PostComment {
  id: string;
  postId: string;
  parentCommentId?: string | null;
  authorUid: string;
  text: string;
  createdAt: number;
}

export interface PostReaction {
  postId: string;
  userId: string;
  subtype: ReactionType;
  updatedAt: number;
}

export interface EnrichedComment extends PostComment {
  author: UserProfile;
  reactionCounts: Partial<Record<ReactionType, number>>;
  viewerReaction: ReactionType | null;
  totalReactions: number;
}

export interface EnrichedPost {
  post: WallPost;
  author: UserProfile;
  targetOwner: UserProfile | null;
  targetGroup: Group | null;
  taggedFriends: UserProfile[];
  comments: EnrichedComment[];
  reactionCounts: Partial<Record<ReactionType, number>>;
  viewerReaction: ReactionType | null;
}

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  toUid: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: number;
  updatedAt: number;
}

export interface Group {
  id: string;
  ownerUid: string;
  title: string;
  description: string;
  privacy: PrivacyLevel;
  whoCanMessage: GroupMessagePolicy;
  coverUrl: string;
  membersCount: number;
  isMember?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface GroupMember {
  groupId: string;
  uid: string;
  role: 'owner' | 'admin' | 'member';
  joinedAt: number;
}

export interface GroupInviteItem {
  groupId: string;
  groupTitle: string;
  invitedUid: string;
  invitedByUid: string;
  createdAt: number;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  authorUid: string;
  text: string;
  mediaType?: 'image' | 'audio' | null;
  mediaUrl?: string;
  audioDuration?: number;
  createdAt: number;
}

export interface GroupPoll {
  id: string;
  groupId: string;
  creatorUid: string;
  question: string;
  options: string[];
  counts: number[];
  totalVotes: number;
  viewerVote: number | null;
  isClosed: boolean;
  createdAt: number;
}

export interface GroupWorkspaceData {
  group: Group;
  viewerRole: 'owner' | 'admin' | 'member' | null;
  isMember: boolean;
  isGroupAdmin: boolean;
  members: GroupMember[];
  pendingInviteUids: string[];
  posts: EnrichedPost[];
  messages: GroupMessage[];
  polls: GroupPoll[];
}

export interface Conversation {
  id: string;
  participantA: string;
  participantB: string;
  lastMessage: string;
  lastSenderUid: string;
  unreadByA: number;
  unreadByB: number;
  updatedAt: number;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  fromUid: string;
  toUid: string;
  text: string;
  viewed: boolean;
  readAt?: number | null;
  expiresAt?: number | null;
  mediaType?: 'image' | 'audio' | null;
  mediaUrl?: string;
  audioDuration?: number;
  edited?: boolean;
  replyTo?: { author: string; text: string } | null;
  createdAt: number;
}

export interface NotificationItem {
  id: string;
  ownerUid: string;
  actorUid: string;
  type:
    | 'like:post'
    | 'comments:post'
    | 'friend:request'
    | 'friend:accept'
    | 'wall:post:group'
    | 'group:invite'
    | 'training:enroll'
    | 'support:solvex';
  subjectId: string;
  text: string;
  url: string;
  viewed: boolean;
  createdAt: number;
}

export interface TrainingEnvironment {
  id: string;
  instructorUid: string;
  title: string;
  summary: string;
  category: TrainingCategory;
  difficulty: TrainingDifficulty;
  coverUrl: string;
  estimatedMinutes: number;
  visibility: 'published' | 'draft';
  lessonsCount: number;
  studentsCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface TrainingLesson {
  id: string;
  envId: string;
  instructorUid: string;
  orderIndex: number;
  moduleName: string;
  title: string;
  lessonType: LessonType;
  content: string;
  codeLab: string;
  resourceUrl: string;
  imageUrl: string;
  challengePrompt: string;
  challengeAnswer: string;
  xpReward: number;
  createdAt: number;
  updatedAt: number;
}

export interface TrainingEnrollment {
  envId: string;
  uid: string;
  completedLessonIds: string[];
  completedCount: number;
  progressPct: number;
  isCompleted: boolean;
  enrolledAt: number;
  updatedAt: number;
}

export interface SiteSettings {
  siteName: string;
  language: 'pt-BR';
  siteVersion: string;
}

export interface AdminUserRecord extends UserProfile {
  email: string;
  isAdmin: boolean;
  isSuspended: boolean;
  moderationNote: string;
}

export interface AdminDailySeriesItem {
  dateKey: string;
  label: string;
  newUsers: number;
  newPosts: number;
  newComments: number;
}

export interface AdminCategoryBreakdownItem {
  category: string;
  count: number;
}

export interface AdminRankBreakdownItem {
  rankId: string;
  title: string;
  accentColor: string;
  count: number;
}

export interface AdminModerationComment {
  id: string;
  postId: string;
  authorUid: string;
  author: UserProfile;
  text: string;
  postPreview: string;
  createdAt: number;
}

export interface AdminModerationLog {
  id: string;
  actorUid: string;
  actor: UserProfile;
  action: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  reason: string;
  createdAt: number;
}

export type ReportTargetType = 'post' | 'reel' | 'comment' | 'user' | 'group';
export type ReportStatus = 'pending' | 'resolved' | 'dismissed';

export interface UserReport {
  id: string;
  reporterUid: string;
  reporter: UserProfile;
  targetType: ReportTargetType;
  targetId: string;
  targetUid: string;
  targetUser: UserProfile | null;
  reason: string;
  details: string;
  status: ReportStatus;
  resolutionNote: string;
  resolvedByUid: string;
  createdAt: number;
  updatedAt: number;
}

export interface GroupMemberDetailed {
  groupId: string;
  uid: string;
  role: 'owner' | 'admin' | 'member';
  joinedAt: number;
  user: UserProfile;
}

export interface GroupBanRecord {
  id: string;
  groupId: string;
  uid: string;
  user: UserProfile;
  bannedByUid: string;
  reason: string;
  createdAt: number;
}

export interface SiteAccessDayItem {
  dateKey: string;
  label: string;
  uniqueMembers: number;
  totalHits: number;
}

export interface SiteAccessLogRecord {
  id: string;
  uid: string;
  user: UserProfile;
  accessDate: string;
  lastSeenAt: number;
  hitCount: number;
}

export interface AdminOverviewStats {
  usersCount: number;
  active24hCount: number;
  active7dCount: number;
  onlineNowCount: number;
  newUsers7dCount: number;
  newUsers30dCount: number;
  adminsCount: number;
  suspendedCount: number;
  postsCount: number;
  publicPostsCount: number;
  groupPostsCount: number;
  commentsCount: number;
  reactionsCount: number;
  groupsCount: number;
  publicGroupsCount: number;
  privateGroupsCount: number;
  trainingCount: number;
  publishedTrainingCount: number;
  draftTrainingCount: number;
  lessonsCount: number;
  enrollmentsCount: number;
  completedEnrollmentsCount: number;
  totalXpDistributed: number;
  pendingReportsCount: number;
  todayVisitorsCount: number;
  totalVisits7d: number;
}

export interface AdminDashboardData {
  stats: AdminOverviewStats;
  ownerEmail: string;
  schemaUpgradeRequired: boolean;
  usersList: AdminUserRecord[];
  onlineUsers: AdminUserRecord[];
  reports: UserReport[];
  recentPosts: EnrichedPost[];
  recentComments: AdminModerationComment[];
  groupsList: Group[];
  trainingList: TrainingEnvironment[];
  moderationLogs: AdminModerationLog[];
  dailySeries: AdminDailySeriesItem[];
  accessSeries14d: SiteAccessDayItem[];
  recentAccesses: SiteAccessLogRecord[];
  postsByCategory: AdminCategoryBreakdownItem[];
  trainingByCategory: AdminCategoryBreakdownItem[];
  rankDistribution: AdminRankBreakdownItem[];
}

export type LiveQualityPreset = '720p30' | '1080p30' | '1080p60';
export type LiveSourceMode = 'camera' | 'screen' | 'pip';
export type LiveStatus = 'live' | 'ended';

export interface LiveStreamRecord {
  id: string;
  roomId: string;
  hostUid: string;
  hostUsername: string;
  hostName: string;
  hostAvatar: string;
  hostRankTitle: string;
  hostRankColor: string;
  title: string;
  description: string;
  category: string;
  qualityPreset: LiveQualityPreset;
  sourceMode: LiveSourceMode;
  status: LiveStatus;
  viewerCount: number;
  likesCount: number;
  startedAt: number;
  endedAt: number | null;
}

export interface LiveViewerPresence {
  uid: string;
  clientId: string;
  username: string;
  fullname: string;
  avatarUrl: string;
  rankTitle: string;
  rankColor: string;
  isHost: boolean;
  joinedAt: number;
  parentClientId: string | null;
  hopDepth: number;
  relayReady: boolean;
  childrenCount: number;
}

export interface LiveChatMessage {
  id: string;
  roomId: string;
  uid: string;
  username: string;
  fullname: string;
  avatarUrl: string;
  rankTitle: string;
  rankColor: string;
  isHost: boolean;
  text: string;
  createdAt: number;
}

export interface LiveFloatingReaction {
  id: string;
  type: ReactionType;
  senderName: string;
  offsetPct: number;
  createdAt: number;
}

export interface LiveConnectionStats {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  rttMs: number;
  codec: string;
  connectionState: RTCPeerConnectionState | 'idle';
  hopDepth: number;
}
