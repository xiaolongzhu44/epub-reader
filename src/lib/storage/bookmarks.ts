import type { Bookmark } from '../../types/epub';
import { dbDelete, dbDeleteByIndex, dbGet, dbGetAll, dbGetAllByIndex, dbPut, generateId } from './db';

export type AddBookmarkInput = Omit<Bookmark, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: number;
};

export type UpdateBookmarkPatch = Partial<
  Pick<Bookmark, 'label' | 'excerpt' | 'spineIndex' | 'chapterTitle' | 'scrollPercent' | 'locator'>
>;

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Number(value.toFixed(2))));
}

export async function addBookmark(input: AddBookmarkInput): Promise<Bookmark> {
  const bookmark: Bookmark = {
    id: input.id ?? generateId('bm'),
    bookId: input.bookId,
    spineIndex: Math.max(0, Math.floor(input.spineIndex)),
    chapterTitle: input.chapterTitle,
    scrollPercent: clampPercent(input.scrollPercent),
    locator: input.locator,
    excerpt: input.excerpt,
    label: input.label,
    createdAt: input.createdAt ?? Date.now(),
  };
  await dbPut('bookmarks', bookmark);
  return bookmark;
}

export async function getBookmark(id: string): Promise<Bookmark | null> {
  return dbGet<Bookmark>('bookmarks', id);
}

/**
 * Lists bookmarks (optionally filtered by bookId) sorted newest-first.
 */
export async function listBookmarks(bookId?: string): Promise<Bookmark[]> {
  const items = bookId
    ? await dbGetAllByIndex<Bookmark>('bookmarks', 'bookId', bookId)
    : await dbGetAll<Bookmark>('bookmarks');

  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function updateBookmark(
  id: string,
  patch: UpdateBookmarkPatch,
): Promise<Bookmark | null> {
  const existing = await getBookmark(id);
  if (!existing) {
    return null;
  }
  const updated: Bookmark = {
    ...existing,
    ...patch,
    id: existing.id,
    bookId: existing.bookId,
    scrollPercent:
      patch.scrollPercent !== undefined
        ? clampPercent(patch.scrollPercent)
        : existing.scrollPercent,
  };
  await dbPut('bookmarks', updated);
  return updated;
}

export async function deleteBookmark(id: string): Promise<void> {
  await dbDelete('bookmarks', id);
}

export async function deleteBookmarksForBook(bookId: string): Promise<number> {
  return dbDeleteByIndex('bookmarks', 'bookId', bookId);
}

/**
 * Finds an existing bookmark in the same chapter within `tolerancePercent` of `scrollPercent`.
 */
export async function findBookmarkNearPosition(
  bookId: string,
  spineIndex: number,
  scrollPercent: number,
  tolerancePercent = 2.5,
): Promise<Bookmark | null> {
  const bookmarks = await listBookmarks(bookId);
  return (
    bookmarks.find(
      (bm) =>
        bm.spineIndex === spineIndex &&
        Math.abs(bm.scrollPercent - scrollPercent) <= tolerancePercent,
    ) ?? null
  );
}
