import type { HighlightColor, HighlightLocator, NoteHighlight } from '../../types/epub';
import { dbDelete, dbDeleteByIndex, dbGet, dbGetAll, dbGetAllByIndex, dbPut, generateId } from './db';

export type AddNoteHighlightInput = Omit<NoteHighlight, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  createdAt?: number;
  updatedAt?: number;
};

export type UpdateNoteHighlightPatch = Partial<
  Pick<NoteHighlight, 'quote' | 'noteText' | 'color' | 'chapterTitle' | 'locator' | 'isStandaloneNote'>
>;

export interface ListNoteHighlightsOptions {
  bookId?: string;
  spineIndex?: number;
  color?: HighlightColor;
  isStandaloneNote?: boolean;
  query?: string;
  sortBy?: 'createdAt' | 'position';
}

function cloneLocator(locator?: HighlightLocator): HighlightLocator | undefined {
  if (!locator) {
    return undefined;
  }
  return {
    startOffset: locator.startOffset,
    endOffset: locator.endOffset,
    containerPath: locator.containerPath,
    quotePrefix: locator.quotePrefix,
    quoteSuffix: locator.quoteSuffix,
  };
}

export async function addNoteHighlight(input: AddNoteHighlightInput): Promise<NoteHighlight> {
  const now = Date.now();
  const createdAt = input.createdAt ?? now;
  const note: NoteHighlight = {
    id: input.id ?? generateId('note'),
    bookId: input.bookId,
    spineIndex: Math.max(0, Math.floor(input.spineIndex)),
    chapterTitle: input.chapterTitle,
    quote: input.quote,
    noteText: input.noteText,
    color: input.color,
    locator: cloneLocator(input.locator),
    isStandaloneNote: input.isStandaloneNote,
    createdAt,
    updatedAt: input.updatedAt ?? createdAt,
  };
  await dbPut('notes', note);
  return note;
}

export async function getNoteHighlight(id: string): Promise<NoteHighlight | null> {
  return dbGet<NoteHighlight>('notes', id);
}

/**
 * Lists notes & highlights with optional filtering by book, chapter, color, or search query.
 */
export async function listNoteHighlights(
  bookIdOrOptions?: string | ListNoteHighlightsOptions,
  extraOptions?: Omit<ListNoteHighlightsOptions, 'bookId'>,
): Promise<NoteHighlight[]> {
  const options: ListNoteHighlightsOptions =
    typeof bookIdOrOptions === 'string'
      ? { bookId: bookIdOrOptions, ...extraOptions }
      : (bookIdOrOptions ?? {});

  let items = options.bookId
    ? await dbGetAllByIndex<NoteHighlight>('notes', 'bookId', options.bookId)
    : await dbGetAll<NoteHighlight>('notes');

  if (options.spineIndex !== undefined) {
    items = items.filter((item) => item.spineIndex === options.spineIndex);
  }
  if (options.color !== undefined) {
    items = items.filter((item) => item.color === options.color);
  }
  if (options.isStandaloneNote !== undefined) {
    items = items.filter((item) => Boolean(item.isStandaloneNote) === options.isStandaloneNote);
  }
  if (options.query && options.query.trim()) {
    const q = options.query.trim().toLowerCase();
    items = items.filter(
      (item) =>
        item.quote.toLowerCase().includes(q) ||
        item.noteText.toLowerCase().includes(q) ||
        item.chapterTitle.toLowerCase().includes(q),
    );
  }

  if (options.sortBy === 'position') {
    return items.sort((a, b) => {
      if (a.spineIndex !== b.spineIndex) {
        return a.spineIndex - b.spineIndex;
      }
      const offsetA = a.locator?.startOffset ?? 0;
      const offsetB = b.locator?.startOffset ?? 0;
      if (offsetA !== offsetB) {
        return offsetA - offsetB;
      }
      return a.createdAt - b.createdAt;
    });
  }

  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function updateNoteHighlight(
  id: string,
  patch: UpdateNoteHighlightPatch,
): Promise<NoteHighlight | null> {
  const existing = await getNoteHighlight(id);
  if (!existing) {
    return null;
  }
  const updated: NoteHighlight = {
    ...existing,
    ...patch,
    id: existing.id,
    bookId: existing.bookId,
    locator: patch.locator !== undefined ? cloneLocator(patch.locator) : existing.locator,
    updatedAt: Date.now(),
  };
  await dbPut('notes', updated);
  return updated;
}

export async function deleteNoteHighlight(id: string): Promise<void> {
  await dbDelete('notes', id);
}

export async function deleteNotesForBook(bookId: string): Promise<number> {
  return dbDeleteByIndex('notes', 'bookId', bookId);
}
