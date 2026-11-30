import type { BookRecord, ParsedEpub } from '../../types/epub';
import {
  type BinaryInput,
  type StoredBookFile,
  dbDelete,
  dbDeleteByIndex,
  dbGet,
  dbGetAll,
  dbPut,
  generateId,
  toArrayBuffer,
  toBlob,
} from './db';

export interface SaveParsedBookInput {
  id?: string;
  parsed: ParsedEpub;
  epubBinary: BinaryInput;
  fileName: string;
  fileSize?: number;
  addedAt?: number;
}

export interface BookWithFile {
  record: BookRecord;
  blob: Blob;
  buffer: ArrayBuffer;
  coverBlob?: Blob;
}

/**
 * Saves a BookRecord and its binary EPUB payload (plus optional cover blob) to storage.
 */
export async function saveBook(
  record: BookRecord,
  epubBinary: BinaryInput,
  coverBlob?: BinaryInput,
): Promise<BookRecord> {
  const buffer = await toArrayBuffer(epubBinary);
  const mimeType =
    epubBinary instanceof Blob && epubBinary.type ? epubBinary.type : 'application/epub+zip';

  let coverBuffer: ArrayBuffer | undefined;
  let coverMimeType: string | undefined;
  if (coverBlob) {
    coverBuffer = await toArrayBuffer(coverBlob);
    coverMimeType =
      coverBlob instanceof Blob && coverBlob.type
        ? coverBlob.type
        : record.metadata.cover?.mediaType || 'image/jpeg';
  }

  const normalizedRecord: BookRecord = {
    ...record,
    fileSize: record.fileSize || buffer.byteLength,
    addedAt: record.addedAt || Date.now(),
  };

  const filePayload: StoredBookFile = {
    bookId: normalizedRecord.id,
    buffer,
    mimeType,
    size: buffer.byteLength,
    coverBuffer,
    coverMimeType,
    updatedAt: Date.now(),
  };

  await dbPut('bookFiles', filePayload);
  await dbPut('books', normalizedRecord);
  return normalizedRecord;
}

/**
 * Convenience helper that builds a BookRecord from a ParsedEpub and persists it.
 */
export async function saveParsedBook(input: SaveParsedBookInput): Promise<BookRecord> {
  const buffer = await toArrayBuffer(input.epubBinary);
  const { parsed } = input;
  const record: BookRecord = {
    id: input.id ?? generateId('book'),
    title: parsed.metadata.title || input.fileName.replace(/\.epub$/i, '') || 'Untitled EPUB',
    authors: parsed.metadata.authors,
    language: parsed.metadata.language,
    publisher: parsed.metadata.publisher,
    description: parsed.metadata.description,
    coverDataUrl: parsed.coverDataUrl ?? parsed.metadata.cover?.dataUrl,
    fileName: input.fileName,
    fileSize: input.fileSize ?? buffer.byteLength,
    addedAt: input.addedAt ?? Date.now(),
    metadata: parsed.metadata,
    toc: parsed.toc,
    spineCount: parsed.spineCount,
  };

  return saveBook(record, buffer, parsed.coverBlob);
}

/**
 * Lists all saved books ordered by most recently opened or added.
 */
export async function listBooks(): Promise<BookRecord[]> {
  const books = await dbGetAll<BookRecord>('books');
  return books.sort((a, b) => {
    const timeA = a.lastOpenedAt ?? a.addedAt;
    const timeB = b.lastOpenedAt ?? b.addedAt;
    return timeB - timeA;
  });
}

export async function getBook(bookId: string): Promise<BookRecord | null> {
  return dbGet<BookRecord>('books', bookId);
}

export async function getBookArrayBuffer(bookId: string): Promise<ArrayBuffer | null> {
  const file = await dbGet<StoredBookFile>('bookFiles', bookId);
  return file ? file.buffer.slice(0) : null;
}

export async function getBookBlob(bookId: string): Promise<Blob | null> {
  const file = await dbGet<StoredBookFile>('bookFiles', bookId);
  if (!file) {
    return null;
  }
  return toBlob(file.buffer, file.mimeType || 'application/epub+zip');
}

export async function getBookCoverBlob(bookId: string): Promise<Blob | null> {
  const file = await dbGet<StoredBookFile>('bookFiles', bookId);
  if (!file?.coverBuffer) {
    return null;
  }
  return toBlob(file.coverBuffer, file.coverMimeType || 'image/jpeg');
}

export async function getBookWithFile(bookId: string): Promise<BookWithFile | null> {
  const [record, file] = await Promise.all([
    dbGet<BookRecord>('books', bookId),
    dbGet<StoredBookFile>('bookFiles', bookId),
  ]);
  if (!record || !file) {
    return null;
  }
  return {
    record,
    buffer: file.buffer.slice(0),
    blob: toBlob(file.buffer, file.mimeType || 'application/epub+zip'),
    coverBlob: file.coverBuffer
      ? toBlob(file.coverBuffer, file.coverMimeType || 'image/jpeg')
      : undefined,
  };
}

export async function updateBook(
  bookId: string,
  patch: Partial<Omit<BookRecord, 'id'>>,
): Promise<BookRecord | null> {
  const existing = await getBook(bookId);
  if (!existing) {
    return null;
  }
  const updated: BookRecord = {
    ...existing,
    ...patch,
    id: existing.id,
  };
  await dbPut('books', updated);
  return updated;
}

export async function touchBookOpened(
  bookId: string,
  openedAt = Date.now(),
): Promise<BookRecord | null> {
  return updateBook(bookId, { lastOpenedAt: openedAt });
}

/**
 * Deletes a book along with its binary file, cover, reading progress,
 * reading sessions, bookmarks, and notes/highlights.
 */
export async function deleteBook(bookId: string): Promise<void> {
  await Promise.all([
    dbDelete('books', bookId),
    dbDelete('bookFiles', bookId),
    dbDelete('readingProgress', bookId),
    dbDeleteByIndex('readingSessions', 'bookId', bookId),
    dbDeleteByIndex('bookmarks', 'bookId', bookId),
    dbDeleteByIndex('notes', 'bookId', bookId),
  ]);
}
