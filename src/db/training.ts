import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { AppError, DEFAULT_COVER, sanitizeStr, toUnixSec, wrapDbError } from './errors.ts';
import { db } from './index.ts';
import { trainingEnrollments, trainingEnvironments, trainingLessons } from './schema.ts';
import { awardXpEvent } from './users.ts';

function mapTrainingEnv(e: typeof trainingEnvironments.$inferSelect) {
  return {
    id: String(e.id),
    instructorUid: e.instructorUid,
    title: e.title,
    summary: e.summary,
    category: e.category,
    difficulty: e.difficulty,
    coverUrl: e.coverUrl || DEFAULT_COVER,
    estimatedMinutes: Math.max(5, e.estimatedMinutes),
    visibility: (e.visibility === 'draft' ? 'draft' : 'published') as 'published' | 'draft',
    lessonsCount: Math.max(0, e.lessonsCount),
    studentsCount: Math.max(0, e.studentsCount),
    createdAt: toUnixSec(e.createdAt),
    updatedAt: toUnixSec(e.updatedAt),
  };
}

function mapTrainingLesson(l: typeof trainingLessons.$inferSelect) {
  return {
    id: String(l.id),
    envId: String(l.envId),
    instructorUid: l.instructorUid,
    orderIndex: Math.max(1, l.orderIndex),
    moduleName: l.moduleName,
    title: l.title,
    lessonType: (['theory', 'lab', 'ctf', 'quiz'].includes(l.lessonType)
      ? l.lessonType
      : 'theory') as 'theory' | 'lab' | 'ctf' | 'quiz',
    content: l.content,
    codeLab: l.codeLab,
    resourceUrl: l.resourceUrl,
    imageUrl: l.imageUrl,
    challengePrompt: l.challengePrompt,
    challengeAnswer: l.challengeAnswer,
    xpReward: Math.max(10, Math.min(100, l.xpReward)),
    createdAt: toUnixSec(l.createdAt),
    updatedAt: toUnixSec(l.updatedAt),
  };
}

function mapEnrollment(e: typeof trainingEnrollments.$inferSelect) {
  return {
    envId: String(e.envId),
    uid: e.uid,
    completedLessonIds: Array.isArray(e.completedLessonIds) ? e.completedLessonIds : [],
    completedCount: e.completedCount,
    progressPct: e.progressPct,
    isCompleted: e.isCompleted,
    enrolledAt: toUnixSec(e.enrolledAt),
    updatedAt: toUnixSec(e.updatedAt),
  };
}

export async function listTrainingEnvironments(viewerUid: string) {
  try {
    const envs = await db
      .select()
      .from(trainingEnvironments)
      .where(
        or(
          eq(trainingEnvironments.visibility, 'published'),
          eq(trainingEnvironments.instructorUid, viewerUid)
        )
      )
      .orderBy(desc(trainingEnvironments.updatedAt))
      .limit(80);

    const enrollments = await db
      .select()
      .from(trainingEnrollments)
      .where(eq(trainingEnrollments.uid, viewerUid));

    const enrollByEnv = new Map<string, ReturnType<typeof mapEnrollment>>();
    for (const en of enrollments) {
      enrollByEnv.set(String(en.envId), mapEnrollment(en));
    }

    return {
      environments: envs.map(mapTrainingEnv),
      enrollments: Object.fromEntries(enrollByEnv.entries()),
    };
  } catch (error) {
    wrapDbError('listTrainingEnvironments', error);
  }
}

export async function getTrainingWorkspace(envId: number, viewerUid: string) {
  try {
    const [env] = await db
      .select()
      .from(trainingEnvironments)
      .where(eq(trainingEnvironments.id, envId))
      .limit(1);
    if (!env) return null;
    if (env.visibility === 'draft' && env.instructorUid !== viewerUid) {
      throw new AppError(403, 'Este ambiente de ensino ainda está em rascunho.');
    }

    const [lessonsRows, enrollRows] = await Promise.all([
      db
        .select()
        .from(trainingLessons)
        .where(eq(trainingLessons.envId, envId))
        .orderBy(asc(trainingLessons.orderIndex), asc(trainingLessons.createdAt)),
      db
        .select()
        .from(trainingEnrollments)
        .where(
          and(eq(trainingEnrollments.envId, envId), eq(trainingEnrollments.uid, viewerUid))
        )
        .limit(1),
    ]);

    return {
      env: mapTrainingEnv(env),
      lessons: lessonsRows.map(mapTrainingLesson),
      enrollment: enrollRows[0] ? mapEnrollment(enrollRows[0]) : null,
    };
  } catch (error) {
    wrapDbError('getTrainingWorkspace', error);
  }
}

export async function createTrainingEnvironment(params: {
  instructorUid: string;
  title: string;
  summary: string;
  category: string;
  difficulty: string;
  coverUrl?: string;
  estimatedMinutes: number;
  visibility: 'published' | 'draft';
}) {
  const title = sanitizeStr(params.title, 120);
  if (title.length < 3) {
    throw new AppError(400, 'O título do ambiente de ensino deve ter pelo menos 3 caracteres.');
  }

  try {
    const [created] = await db
      .insert(trainingEnvironments)
      .values({
        instructorUid: params.instructorUid,
        title,
        summary: sanitizeStr(params.summary, 1000),
        category: sanitizeStr(params.category, 80),
        difficulty: sanitizeStr(params.difficulty, 40),
        coverUrl: sanitizeStr(params.coverUrl || DEFAULT_COVER, 500) || DEFAULT_COVER,
        estimatedMinutes: Math.max(5, Math.min(10000, Math.floor(params.estimatedMinutes || 60))),
        visibility: params.visibility === 'draft' ? 'draft' : 'published',
      })
      .returning();

    await awardXpEvent({
      uid: params.instructorUid,
      action: 'course_create',
      points: 50,
      label: `Ambiente de ensino criado: ${title}`,
      refId: String(created.id),
    });

    return String(created.id);
  } catch (error) {
    wrapDbError('createTrainingEnvironment', error);
  }
}

export async function updateTrainingEnvironment(
  envId: number,
  actorUid: string,
  isSiteAdmin: boolean,
  params: {
    title: string;
    summary: string;
    category: string;
    difficulty: string;
    coverUrl: string;
    estimatedMinutes: number;
    visibility: 'published' | 'draft';
  }
) {
  const title = sanitizeStr(params.title, 120);
  if (title.length < 3) {
    throw new AppError(400, 'O título do ambiente deve ter pelo menos 3 caracteres.');
  }

  try {
    const [existing] = await db
      .select()
      .from(trainingEnvironments)
      .where(eq(trainingEnvironments.id, envId))
      .limit(1);
    if (!existing) throw new AppError(404, 'Ambiente não encontrado.');
    if (existing.instructorUid !== actorUid && !isSiteAdmin) {
      throw new AppError(403, 'Sem permissão para editar este ambiente.');
    }

    await db
      .update(trainingEnvironments)
      .set({
        title,
        summary: sanitizeStr(params.summary, 1000),
        category: sanitizeStr(params.category, 80),
        difficulty: sanitizeStr(params.difficulty, 40),
        coverUrl: sanitizeStr(params.coverUrl || DEFAULT_COVER, 500) || DEFAULT_COVER,
        estimatedMinutes: Math.max(5, Math.min(10000, Math.floor(params.estimatedMinutes || 60))),
        visibility: params.visibility === 'draft' ? 'draft' : 'published',
        updatedAt: new Date(),
      })
      .where(eq(trainingEnvironments.id, envId));
  } catch (error) {
    wrapDbError('updateTrainingEnvironment', error);
  }
}

export async function deleteTrainingEnvironment(
  envId: number,
  actorUid: string,
  isSiteAdmin: boolean
) {
  try {
    const [existing] = await db
      .select()
      .from(trainingEnvironments)
      .where(eq(trainingEnvironments.id, envId))
      .limit(1);
    if (!existing) throw new AppError(404, 'Ambiente não encontrado.');
    if (existing.instructorUid !== actorUid && !isSiteAdmin) {
      throw new AppError(403, 'Sem permissão para excluir este ambiente.');
    }
    await db.delete(trainingEnvironments).where(eq(trainingEnvironments.id, envId));
  } catch (error) {
    wrapDbError('deleteTrainingEnvironment', error);
  }
}

export async function createTrainingLesson(
  envId: number,
  actorUid: string,
  isSiteAdmin: boolean,
  params: {
    orderIndex: number;
    moduleName: string;
    title: string;
    lessonType: string;
    content: string;
    codeLab?: string;
    resourceUrl?: string;
    imageUrl?: string;
    challengePrompt?: string;
    challengeAnswer?: string;
    xpReward?: number;
  }
) {
  const title = sanitizeStr(params.title, 120);
  const content = sanitizeStr(params.content, 12000);
  if (title.length < 2 || !content) {
    throw new AppError(400, 'Título e conteúdo didático da aula são obrigatórios.');
  }

  try {
    const [env] = await db
      .select()
      .from(trainingEnvironments)
      .where(eq(trainingEnvironments.id, envId))
      .limit(1);
    if (!env) throw new AppError(404, 'Ambiente não encontrado.');
    if (env.instructorUid !== actorUid && !isSiteAdmin) {
      throw new AppError(403, 'Apenas o instrutor pode adicionar aulas.');
    }

    const lessonId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(trainingLessons)
        .values({
          envId,
          instructorUid: actorUid,
          orderIndex: Math.max(1, Math.min(500, Math.floor(params.orderIndex || 1))),
          moduleName: sanitizeStr(params.moduleName || 'Módulo 1', 80) || 'Módulo 1',
          title,
          lessonType: sanitizeStr(params.lessonType || 'theory', 20),
          content,
          codeLab: sanitizeStr(params.codeLab, 10000),
          resourceUrl: sanitizeStr(params.resourceUrl, 500),
          imageUrl: sanitizeStr(params.imageUrl, 500),
          challengePrompt: sanitizeStr(params.challengePrompt, 1000),
          challengeAnswer: sanitizeStr(params.challengeAnswer, 300),
          xpReward: Math.max(10, Math.min(100, Math.floor(params.xpReward || 25))),
        })
        .returning({ id: trainingLessons.id });

      await tx
        .update(trainingEnvironments)
        .set({
          lessonsCount: sql`${trainingEnvironments.lessonsCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(trainingEnvironments.id, envId));

      return created.id;
    });

    await awardXpEvent({
      uid: actorUid,
      action: 'lesson_create',
      points: 25,
      label: `Aula publicada: ${title}`,
      refId: `${envId}_${lessonId}`,
    });

    return String(lessonId);
  } catch (error) {
    wrapDbError('createTrainingLesson', error);
  }
}

export async function updateTrainingLesson(
  envId: number,
  lessonId: number,
  actorUid: string,
  isSiteAdmin: boolean,
  params: {
    orderIndex: number;
    moduleName: string;
    title: string;
    lessonType: string;
    content: string;
    codeLab: string;
    resourceUrl: string;
    imageUrl: string;
    challengePrompt: string;
    challengeAnswer: string;
    xpReward: number;
  }
) {
  const title = sanitizeStr(params.title, 120);
  const content = sanitizeStr(params.content, 12000);
  if (title.length < 2 || !content) {
    throw new AppError(400, 'Título e conteúdo da aula são obrigatórios.');
  }

  try {
    const [env] = await db
      .select()
      .from(trainingEnvironments)
      .where(eq(trainingEnvironments.id, envId))
      .limit(1);
    if (!env) throw new AppError(404, 'Ambiente não encontrado.');
    if (env.instructorUid !== actorUid && !isSiteAdmin) {
      throw new AppError(403, 'Sem permissão para editar esta aula.');
    }

    await db
      .update(trainingLessons)
      .set({
        orderIndex: Math.max(1, Math.min(500, Math.floor(params.orderIndex || 1))),
        moduleName: sanitizeStr(params.moduleName || 'Módulo 1', 80) || 'Módulo 1',
        title,
        lessonType: sanitizeStr(params.lessonType || 'theory', 20),
        content,
        codeLab: sanitizeStr(params.codeLab, 10000),
        resourceUrl: sanitizeStr(params.resourceUrl, 500),
        imageUrl: sanitizeStr(params.imageUrl, 500),
        challengePrompt: sanitizeStr(params.challengePrompt, 1000),
        challengeAnswer: sanitizeStr(params.challengeAnswer, 300),
        xpReward: Math.max(10, Math.min(100, Math.floor(params.xpReward || 25))),
        updatedAt: new Date(),
      })
      .where(and(eq(trainingLessons.id, lessonId), eq(trainingLessons.envId, envId)));
  } catch (error) {
    wrapDbError('updateTrainingLesson', error);
  }
}

export async function deleteTrainingLesson(
  envId: number,
  lessonId: number,
  actorUid: string,
  isSiteAdmin: boolean
) {
  try {
    const [env] = await db
      .select()
      .from(trainingEnvironments)
      .where(eq(trainingEnvironments.id, envId))
      .limit(1);
    if (!env) throw new AppError(404, 'Ambiente não encontrado.');
    if (env.instructorUid !== actorUid && !isSiteAdmin) {
      throw new AppError(403, 'Sem permissão para excluir esta aula.');
    }

    await db.transaction(async (tx) => {
      const deleted = await tx
        .delete(trainingLessons)
        .where(and(eq(trainingLessons.id, lessonId), eq(trainingLessons.envId, envId)))
        .returning({ id: trainingLessons.id });

      if (deleted.length > 0) {
        await tx
          .update(trainingEnvironments)
          .set({
            lessonsCount: sql`GREATEST(0, ${trainingEnvironments.lessonsCount} - 1)`,
            updatedAt: new Date(),
          })
          .where(eq(trainingEnvironments.id, envId));
      }
    });
  } catch (error) {
    wrapDbError('deleteTrainingLesson', error);
  }
}

export async function enrollInTraining(envId: number, uid: string) {
  try {
    const [env] = await db
      .select()
      .from(trainingEnvironments)
      .where(eq(trainingEnvironments.id, envId))
      .limit(1);
    if (!env) throw new AppError(404, 'Ambiente não encontrado.');

    await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(trainingEnrollments)
        .values({
          envId,
          uid,
          completedLessonIds: [],
          completedCount: 0,
          progressPct: 0,
          isCompleted: false,
        })
        .onConflictDoNothing()
        .returning({ id: trainingEnrollments.id });

      if (inserted.length > 0) {
        await tx
          .update(trainingEnvironments)
          .set({
            studentsCount: sql`${trainingEnvironments.studentsCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(trainingEnvironments.id, envId));
      }
    });
  } catch (error) {
    wrapDbError('enrollInTraining', error);
  }
}

export async function completeTrainingLesson(
  envId: number,
  lessonId: number,
  uid: string
): Promise<{ earnedXp: number; completedCourseNow: boolean }> {
  try {
    const [lesson] = await db
      .select()
      .from(trainingLessons)
      .where(and(eq(trainingLessons.id, lessonId), eq(trainingLessons.envId, envId)))
      .limit(1);
    if (!lesson) throw new AppError(404, 'Aula não encontrada.');

    const allLessons = await db
      .select({ id: trainingLessons.id })
      .from(trainingLessons)
      .where(eq(trainingLessons.envId, envId));
    const totalLessons = Math.max(1, allLessons.length);

    await enrollInTraining(envId, uid);

    const [enroll] = await db
      .select()
      .from(trainingEnrollments)
      .where(and(eq(trainingEnrollments.envId, envId), eq(trainingEnrollments.uid, uid)))
      .limit(1);
    if (!enroll) throw new AppError(400, 'Não foi possível localizar sua matrícula.');

    const lidStr = String(lessonId);
    const currentIds = Array.isArray(enroll.completedLessonIds)
      ? enroll.completedLessonIds
      : [];
    if (currentIds.includes(lidStr)) {
      return { earnedXp: 0, completedCourseNow: false };
    }

    const nextIds = [...currentIds, lidStr];
    const completedCount = nextIds.length;
    const progressPct = Math.min(100, Math.round((completedCount / totalLessons) * 100));
    const isCompleted = completedCount >= totalLessons;
    const completedCourseNow = !enroll.isCompleted && isCompleted;

    await db
      .update(trainingEnrollments)
      .set({
        completedLessonIds: nextIds,
        completedCount,
        progressPct,
        isCompleted,
        updatedAt: new Date(),
      })
      .where(eq(trainingEnrollments.id, enroll.id));

    let earnedXp = 0;
    const reward = Math.max(10, Math.min(100, lesson.xpReward));
    const awardedLesson = await awardXpEvent({
      uid,
      action: 'lesson_complete',
      points: reward,
      label: `Aula concluída: ${lesson.title}`,
      refId: `${envId}_${lessonId}`,
    });
    if (awardedLesson) earnedXp += reward;

    if (completedCourseNow) {
      const awardedCourse = await awardXpEvent({
        uid,
        action: 'course_complete',
        points: 50,
        label: 'Treinamento completo finalizado (100%)',
        refId: String(envId),
      });
      if (awardedCourse) earnedXp += 50;
    }

    return { earnedXp, completedCourseNow };
  } catch (error) {
    wrapDbError('completeTrainingLesson', error);
  }
}
