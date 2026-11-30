export {
  DB_NAME,
  DB_VERSION,
  clearAllStorage,
  closeDatabase,
  generateId,
  getStorageMode,
  openDatabase,
  toArrayBuffer,
  toBlob,
} from './db';
export type { BinaryInput, StoreName, StoredBookFile } from './db';

export {
  deleteBook,
  getBook,
  getBookArrayBuffer,
  getBookBlob,
  getBookCoverBlob,
  getBookWithFile,
  listBooks,
  saveBook,
  saveParsedBook,
  touchBookOpened,
  updateBook,
} from './books';
export type { BookWithFile, SaveParsedBookInput } from './books';

export {
  addReadingSeconds,
  clearReadingSessions,
  deleteReadingProgress,
  deleteReadingSession,
  getReadingProgress,
  getReadingProgressMap,
  getReadingStats,
  listReadingProgress,
  listReadingSessions,
  recordReadingSession,
  saveReadingProgress,
  upsertReadingSession,
} from './readingRecords';
export type {
  ListReadingSessionsOptions,
  ReadingStats,
  SaveReadingProgressInput,
  SaveReadingSessionInput,
} from './readingRecords';

export {
  addBookmark,
  deleteBookmark,
  deleteBookmarksForBook,
  findBookmarkNearPosition,
  getBookmark,
  listBookmarks,
  updateBookmark,
} from './bookmarks';
export type { AddBookmarkInput, UpdateBookmarkPatch } from './bookmarks';

export {
  addNoteHighlight,
  deleteNoteHighlight,
  deleteNotesForBook,
  getNoteHighlight,
  listNoteHighlights,
  updateNoteHighlight,
} from './notes';
export type {
  AddNoteHighlightInput,
  ListNoteHighlightsOptions,
  UpdateNoteHighlightPatch,
} from './notes';

export {
  DEFAULT_READER_SETTINGS,
  getReaderSettings,
  getReaderSettingsSync,
  normalizeReaderSettings,
  resetReaderSettings,
  saveReaderSettings,
} from './settings';

export {
  exportBookAnnotations,
  exportBookToJson,
  exportBookToMarkdown,
  sanitizeExportFilename,
} from './export';
export type { BookExportBundle, ExportResult } from './export';
