import type {
  BookRecord,
  Bookmark,
  NoteHighlight,
  ReadingProgress,
  ReadingSessionRecord,
} from '../../types/epub';
import { getBook } from './books';
import { listBookmarks } from './bookmarks';
import { listNoteHighlights } from './notes';
import { getReadingProgress, listReadingSessions } from './readingRecords';

export interface BookExportBundle {
  book: BookRecord;
  progress?: ReadingProgress | null;
  bookmarks: Bookmark[];
  notes: NoteHighlight[];
  sessions?: ReadingSessionRecord[];
  exportedAt?: number;
}

export interface ExportResult {
  filename: string;
  content: string;
  mimeType: string;
}

const COLOR_LABELS: Record<NoteHighlight['color'], string> = {
  yellow: '黄色 / Yellow',
  green: '绿色 / Green',
  blue: '蓝色 / Blue',
  pink: '粉色 / Pink',
};

function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m ${secs}s`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

function toBlockquote(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');
}

export function sanitizeExportFilename(name: string, extension: 'md' | 'json'): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const base = cleaned || 'epub-notes';
  return `${base}.${extension}`;
}

/**
 * Formats a book's metadata, reading progress, bookmarks, and notes/highlights into clean Markdown.
 */
export function exportBookToMarkdown(bundle: BookExportBundle): string {
  const exportedAt = bundle.exportedAt ?? Date.now();
  const { book, progress, bookmarks, notes } = bundle;
  const lines: string[] = [];

  lines.push(`# ${book.title}`);
  lines.push('');

  lines.push('## 书籍信息 / Metadata');
  lines.push('');
  lines.push(`- **作者 / Authors**: ${book.authors.length ? book.authors.join(', ') : 'Unknown'}`);
  if (book.publisher) {
    lines.push(`- **出版社 / Publisher**: ${book.publisher}`);
  }
  if (book.language) {
    lines.push(`- **语言 / Language**: ${book.language}`);
  }
  if (book.metadata.publishedDate || book.metadata.date) {
    lines.push(`- **出版日期 / Date**: ${book.metadata.publishedDate || book.metadata.date}`);
  }
  if (book.metadata.identifiers.length > 0) {
    lines.push(
      `- **标识符 / Identifiers**: ${book.metadata.identifiers.map((id) => (id.scheme ? `${id.scheme}: ${id.value}` : id.value)).join('; ')}`,
    );
  }
  lines.push(`- **文件名 / File**: ${book.fileName}`);
  lines.push(`- **EPUB 版本 / Version**: ${book.metadata.epubVersion || 'Unknown'}`);
  if (progress) {
    lines.push(
      `- **阅读进度 / Progress**: ${progress.overallPercent.toFixed(1)}% (${progress.chapterTitle})`,
    );
    lines.push(`- **累计阅读时长 / Reading Time**: ${formatDuration(progress.totalReadSeconds)}`);
  }
  lines.push(`- **导出时间 / Exported At**: ${formatDateTime(exportedAt)}`);

  if (book.description) {
    lines.push('');
    lines.push(toBlockquote(book.description.trim()));
  }

  lines.push('');
  lines.push(`## 笔记与划线 / Notes & Highlights (${notes.length})`);
  lines.push('');

  if (notes.length === 0) {
    lines.push('_暂无笔记或划线 / No notes or highlights._');
  } else {
    const sortedNotes = [...notes].sort((a, b) => {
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

    let currentChapterKey = '';
    for (const note of sortedNotes) {
      const chapterKey = `${note.spineIndex}:${note.chapterTitle}`;
      if (chapterKey !== currentChapterKey) {
        currentChapterKey = chapterKey;
        lines.push(`### ${note.chapterTitle || `章节 ${note.spineIndex + 1}`}`);
        lines.push('');
      }

      if (note.quote.trim()) {
        lines.push(toBlockquote(note.quote.trim()));
        lines.push('');
      }

      if (note.noteText.trim()) {
        lines.push(`**笔记 / Note**: ${note.noteText.trim()}`);
        lines.push('');
      }

      const metaParts = [
        `颜色: ${COLOR_LABELS[note.color] ?? note.color}`,
        note.isStandaloneNote ? '独立笔记' : '正文划线',
        `时间: ${formatDateTime(note.updatedAt || note.createdAt)}`,
      ];
      lines.push(`- _${metaParts.join(' · ')}_`);
      lines.push('');
    }
  }

  lines.push(`## 书签 / Bookmarks (${bookmarks.length})`);
  lines.push('');

  if (bookmarks.length === 0) {
    lines.push('_暂无书签 / No bookmarks._');
  } else {
    const sortedBookmarks = [...bookmarks].sort((a, b) => {
      if (a.spineIndex !== b.spineIndex) {
        return a.spineIndex - b.spineIndex;
      }
      return a.scrollPercent - b.scrollPercent;
    });

    for (const bm of sortedBookmarks) {
      const title = bm.label?.trim() || bm.chapterTitle || `章节 ${bm.spineIndex + 1}`;
      lines.push(
        `- **${title}** (${bm.chapterTitle} · ${bm.scrollPercent.toFixed(1)}% · ${formatDateTime(bm.createdAt)})`,
      );
      if (bm.excerpt.trim()) {
        lines.push(`  > ${bm.excerpt.trim().replace(/\r?\n+/g, ' ')}`);
      }
    }
  }

  lines.push('');
  return lines.join('\n');
}

/**
 * Formats a book's metadata, reading progress, bookmarks, and notes/highlights into JSON.
 */
export function exportBookToJson(bundle: BookExportBundle): string {
  const exportedAt = bundle.exportedAt ?? Date.now();
  const payload = {
    schemaVersion: 1,
    exportedAt: new Date(exportedAt).toISOString(),
    book: {
      id: bundle.book.id,
      title: bundle.book.title,
      authors: bundle.book.authors,
      language: bundle.book.language,
      publisher: bundle.book.publisher,
      description: bundle.book.description,
      fileName: bundle.book.fileName,
      fileSize: bundle.book.fileSize,
      addedAt: bundle.book.addedAt,
      spineCount: bundle.book.spineCount,
      epubVersion: bundle.book.metadata.epubVersion,
      identifiers: bundle.book.metadata.identifiers,
      subjects: bundle.book.metadata.subjects,
      dcTags: bundle.book.metadata.dcTags,
      metaTags: bundle.book.metadata.metaTags,
    },
    progress: bundle.progress ?? null,
    notes: [...bundle.notes].sort((a, b) => a.createdAt - b.createdAt),
    bookmarks: [...bundle.bookmarks].sort((a, b) => a.createdAt - b.createdAt),
    sessions: bundle.sessions ?? [],
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Loads a book's metadata, progress, bookmarks, notes, and sessions from storage
 * and exports them in the requested format ('markdown' or 'json').
 */
export async function exportBookAnnotations(
  bookId: string,
  format: 'markdown' | 'json',
): Promise<ExportResult | null> {
  const book = await getBook(bookId);
  if (!book) {
    return null;
  }

  const [progress, bookmarks, notes, sessions] = await Promise.all([
    getReadingProgress(bookId),
    listBookmarks(bookId),
    listNoteHighlights({ bookId, sortBy: 'position' }),
    listReadingSessions(bookId),
  ]);

  const bundle: BookExportBundle = {
    book,
    progress,
    bookmarks,
    notes,
    sessions,
    exportedAt: Date.now(),
  };

  if (format === 'json') {
    return {
      filename: sanitizeExportFilename(`${book.title}-notes`, 'json'),
      content: exportBookToJson(bundle),
      mimeType: 'application/json;charset=utf-8',
    };
  }

  return {
    filename: sanitizeExportFilename(`${book.title}-notes`, 'md'),
    content: exportBookToMarkdown(bundle),
    mimeType: 'text/markdown;charset=utf-8',
  };
}
