import type { ReadingProgress, ReadingSessionRecord } from '../../types/epub';
import { dbClear, dbDelete, dbDeleteByIndex, dbGet, dbGetAll, dbGetAllByIndex, dbPut, generateId } from './db';

export type SaveReadingProgressInput = Omit<
  ReadingProgress,
  'lastReadAt' | 'totalReadSeconds'
> & {
  lastReadAt?: number;
  totalReadSeconds?: number;
};

export type SaveReadingSessionInput = Omit<ReadingSessionRecord, 'id'> & {
  id?: string;
};

export interface ListReadingSessionsOptions {
  bookId?: string;
  limit?: number;
}

export interface ReadingStats {
  totalReadSeconds: number;
  totalSessions: number;
  booksWithProgress: number;
  completedBooks: number;
  lastReadAt: number | null;
  perBookSeconds: Record<string, number>;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Number(value.toFixed(2))));
}

/**
 * Saves or updates a book's reading progress. If `totalReadSeconds` is omitted,
 * the previously recorded `totalReadSeconds` is preserved (defaulting to 0).
 */
export async function saveReadingProgress(
  input: SaveReadingProgressInput,
): Promise<ReadingProgress> {
  const existing = await getReadingProgress(input.bookId);
  const record: ReadingProgress = {
    bookId: input.bookId,
    spineIndex: Math.max(0, Math.floor(input.spineIndex)),
    chapterTitle: input.chapterTitle,
    scrollPercent: clampPercent(input.scrollPercent),
    overallPercent: clampPercent(input.overallPercent),
    locator: input.locator,
    totalReadSeconds: Math.max(
      0,
      Math.round(input.totalReadSeconds ?? existing?.totalReadSeconds ?? 0),
    ),
    lastReadAt: input.lastReadAt ?? Date.now(),
  };
  await dbPut('readingProgress', record);
  return record;
}

export async function getReadingProgress(bookId: string): Promise<ReadingProgress | null> {
  return dbGet<ReadingProgress>('readingProgress', bookId);
}

export async function listReadingProgress(): Promise<ReadingProgress[]> {
  const list = await dbGetAll<ReadingProgress>('readingProgress');
  return list.sort((a, b) => b.lastReadAt - a.lastReadAt);
}

export async function getReadingProgressMap(): Promise<Record<string, ReadingProgress>> {
  const list = await listReadingProgress();
  const map: Record<string, ReadingProgress> = {};
  for (const item of list) {
    map[item.bookId] = item;
  }
  return map;
}

export async function addReadingSeconds(
  bookId: string,
  deltaSeconds: number,
): Promise<ReadingProgress | null> {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
    return getReadingProgress(bookId);
  }
  const existing = await getReadingProgress(bookId);
  if (!existing) {
    return null;
  }
  return saveReadingProgress({
    ...existing,
    totalReadSeconds: existing.totalReadSeconds + Math.round(deltaSeconds),
    lastReadAt: Date.now(),
  });
}

export async function deleteReadingProgress(bookId: string): Promise<void> {
  await dbDelete('readingProgress', bookId);
}

/**
 * Records a new reading session or updates an existing one (when `id` is provided).
 */
export async function recordReadingSession(
  input: SaveReadingSessionInput,
): Promise<ReadingSessionRecord> {
  const startedAt = input.startedAt;
  const endedAt = Math.max(startedAt, input.endedAt);
  const computedDuration = Math.max(0, Math.round((endedAt - startedAt) / 1000));

  const record: ReadingSessionRecord = {
    id: input.id ?? generateId('session'),
    bookId: input.bookId,
    bookTitle: input.bookTitle,
    startedAt,
    endedAt,
    durationSeconds: Math.max(0, Math.round(input.durationSeconds ?? computedDuration)),
    startPercent: clampPercent(input.startPercent),
    endPercent: clampPercent(input.endPercent),
    spineIndex: input.spineIndex,
    chapterTitle: input.chapterTitle,
  };

  await dbPut('readingSessions', record);
  return record;
}

export const upsertReadingSession = recordReadingSession;

/**
 * Lists reading sessions sorted newest-first (by `endedAt`, then `startedAt`).
 */
export async function listReadingSessions(
  bookIdOrOptions?: string | ListReadingSessionsOptions,
): Promise<ReadingSessionRecord[]> {
  const options: ListReadingSessionsOptions =
    typeof bookIdOrOptions === 'string' ? { bookId: bookIdOrOptions } : (bookIdOrOptions ?? {});

  const sessions = options.bookId
    ? await dbGetAllByIndex<ReadingSessionRecord>('readingSessions', 'bookId', options.bookId)
    : await dbGetAll<ReadingSessionRecord>('readingSessions');

  const sorted = sessions.sort((a, b) => {
    if (b.endedAt !== a.endedAt) {
      return b.endedAt - a.endedAt;
    }
    return b.startedAt - a.startedAt;
  });

  if (options.limit !== undefined && options.limit >= 0) {
    return sorted.slice(0, options.limit);
  }
  return sorted;
}

export async function deleteReadingSession(sessionId: string): Promise<void> {
  await dbDelete('readingSessions', sessionId);
}

export async function clearReadingSessions(bookId?: string): Promise<void> {
  if (bookId) {
    await dbDeleteByIndex('readingSessions', 'bookId', bookId);
  } else {
    await dbClear('readingSessions');
  }
}

/**
 * Aggregates reading statistics across all books and sessions.
 */
export async function getReadingStats(): Promise<ReadingStats> {
  const [progressList, sessions] = await Promise.all([
    listReadingProgress(),
    listReadingSessions(),
  ]);

  const sessionSecondsByBook: Record<string, number> = {};
  let lastReadAt: number | null = null;

  for (const session of sessions) {
    sessionSecondsByBook[session.bookId] =
      (sessionSecondsByBook[session.bookId] ?? 0) + session.durationSeconds;
    if (lastReadAt === null || session.endedAt > lastReadAt) {
      lastReadAt = session.endedAt;
    }
  }

  const perBookSeconds: Record<string, number> = { ...sessionSecondsByBook };
  let completedBooks = 0;

  for (const progress of progressList) {
    perBookSeconds[progress.bookId] = Math.max(
      perBookSeconds[progress.bookId] ?? 0,
      progress.totalReadSeconds,
    );
    if (progress.overallPercent >= 99.5) {
      completedBooks += 1;
    }
    if (lastReadAt === null || progress.lastReadAt > lastReadAt) {
      lastReadAt = progress.lastReadAt;
    }
  }

  const totalReadSeconds = Object.values(perBookSeconds).reduce((sum, sec) => sum + sec, 0);

  return {
    totalReadSeconds,
    totalSessions: sessions.length,
    booksWithProgress: Object.keys(perBookSeconds).length,
    completedBooks,
    lastReadAt,
    perBookSeconds,
  };
}
