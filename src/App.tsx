import React, { useCallback, useEffect, useState } from 'react';
import { BookMarked, History, Library, Moon, Sun } from 'lucide-react';
import type {
  BookRecord,
  ReaderSettings,
  ReadingProgress,
  ReadingSessionRecord,
} from './types/epub';
import { createSampleEpub, parseEpub } from './lib/epub';
import {
  clearReadingSessions,
  deleteBook,
  deleteReadingSession,
  getReaderSettings,
  getReaderSettingsSync,
  getReadingProgressMap,
  getReadingStats,
  listBookmarks,
  listBooks,
  listNoteHighlights,
  listReadingSessions,
  type ReadingStats,
  saveParsedBook,
  saveReaderSettings,
} from './lib/storage';
import { BookshelfView } from './components/BookshelfView';
import { MetadataModal } from './components/MetadataModal';
import { ReaderView } from './components/ReaderView';
import { ReadingRecordsView } from './components/ReadingRecordsView';

type HomeTab = 'bookshelf' | 'records';

export const App: React.FC = () => {
  const [settings, setSettings] = useState<ReaderSettings>(() =>
    getReaderSettingsSync()
  );
  const [homeTab, setHomeTab] = useState<HomeTab>('bookshelf');

  const [books, setBooks] = useState<BookRecord[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>({});
  const [sessions, setSessions] = useState<ReadingSessionRecord[]>([]);
  const [stats, setStats] = useState<ReadingStats | null>(null);
  const [totalNotesCount, setTotalNotesCount] = useState(0);
  const [totalBookmarksCount, setTotalBookmarksCount] = useState(0);

  const [importing, setImporting] = useState(false);
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [resumeSpineIndex, setResumeSpineIndex] = useState<number | undefined>(
    undefined
  );
  const [inspectBook, setInspectBook] = useState<BookRecord | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Apply theme attribute globally
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Hydrate initial settings & library data
  const refreshLibraryData = useCallback(async () => {
    const [bookList, progMap, sessionList, readingStats, allNotes, allBookmarks] =
      await Promise.all([
        listBooks(),
        getReadingProgressMap(),
        listReadingSessions({ limit: 200 }),
        getReadingStats(),
        listNoteHighlights(),
        listBookmarks(),
      ]);

    setBooks(bookList);
    setProgressMap(progMap);
    setSessions(sessionList);
    setStats(readingStats);
    setTotalNotesCount(allNotes.length);
    setTotalBookmarksCount(allBookmarks.length);
  }, []);

  useEffect(() => {
    void getReaderSettings().then(setSettings);
    void refreshLibraryData();
  }, [refreshLibraryData]);

  const handleUpdateSettings = useCallback((next: ReaderSettings) => {
    setSettings(next);
    void saveReaderSettings(next);
  }, []);

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files).filter((f) =>
        f.name.toLowerCase().endsWith('.epub') || f.type === 'application/epub+zip'
      );
      if (fileArray.length === 0) {
        notify('请选择有效的 .epub 文件');
        return;
      }

      setImporting(true);
      let importedCount = 0;
      try {
        for (const file of fileArray) {
          const buffer = await file.arrayBuffer();
          const parsed = await parseEpub(buffer, { includeCoverDataUrl: true });
          await saveParsedBook({
            parsed,
            epubBinary: buffer,
            fileName: file.name,
            fileSize: file.size,
          });
          importedCount += 1;
        }
        await refreshLibraryData();
        notify(`成功导入 ${importedCount} 本电子书`);
      } catch (err) {
        notify(err instanceof Error ? `导入失败：${err.message}` : '导入 EPUB 失败');
      } finally {
        setImporting(false);
      }
    },
    [notify, refreshLibraryData]
  );

  // Desktop (Electron) CLI / File-Open .epub integration & global drag-and-drop fallback
  useEffect(() => {
    const importDesktopPayloads = (
      payloads: Array<{ name: string; data: Uint8Array | ArrayBuffer }>
    ) => {
      if (!payloads || payloads.length === 0) return;
      const files = payloads.map((item) => {
        const bytes =
          item.data instanceof Uint8Array
            ? new Uint8Array(item.data)
            : new Uint8Array(item.data);
        return new File([bytes], item.name, { type: 'application/epub+zip' });
      });
      void handleImportFiles(files);
    };

    const desktopApi = window.epubDesktop;
    let unsubscribe: (() => void) | undefined;
    if (desktopApi) {
      unsubscribe = desktopApi.onOpenEpubFiles(importDesktopPayloads);
      void desktopApi.consumePendingEpubFiles().then(importDesktopPayloads);
    }

    const onWindowDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    const onWindowDrop = (e: DragEvent) => {
      if (e.defaultPrevented) return;
      const dropped = e.dataTransfer?.files;
      if (dropped && dropped.length > 0) {
        const hasEpub = Array.from(dropped).some(
          (f) =>
            f.name.toLowerCase().endsWith('.epub') ||
            f.type === 'application/epub+zip'
        );
        if (hasEpub) {
          e.preventDefault();
          void handleImportFiles(dropped);
        }
      }
    };

    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);

    return () => {
      unsubscribe?.();
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
    };
  }, [handleImportFiles]);

  const handleLoadSampleBooks = useCallback(async () => {
    setImporting(true);
    try {
      const existingNames = new Set(books.map((b) => b.fileName));
      let added = 0;

      if (!existingNames.has('sample-standard-book.epub')) {
        const standardBlob = await createSampleEpub({
          variant: 'standard',
          title: '星尘与排版志（示例精装版）',
          author: '林墨遥 / Ink & Starlight',
        });
        const buffer = await standardBlob.arrayBuffer();
        const parsed = await parseEpub(buffer, { includeCoverDataUrl: true });
        await saveParsedBook({
          parsed,
          epubBinary: buffer,
          fileName: 'sample-standard-book.epub',
          fileSize: buffer.byteLength,
        });
        added += 1;
      }

      if (!existingNames.has('sample-no-toc-book.epub')) {
        const noTocBlob = await createSampleEpub({
          variant: 'no-toc',
          title: '无目录测试集（自动生成目录）',
          author: '测试工坊',
        });
        const buffer = await noTocBlob.arrayBuffer();
        const parsed = await parseEpub(buffer, { includeCoverDataUrl: true });
        await saveParsedBook({
          parsed,
          epubBinary: buffer,
          fileName: 'sample-no-toc-book.epub',
          fileSize: buffer.byteLength,
        });
        added += 1;
      }

      await refreshLibraryData();
      notify(
        added > 0
          ? `已加载 ${added} 本示例图书（含原生目录与无目录自动补齐测试）`
          : '示例图书已在书架中'
      );
    } catch (err) {
      notify(err instanceof Error ? `示例加载失败：${err.message}` : '示例加载失败');
    } finally {
      setImporting(false);
    }
  }, [books, notify, refreshLibraryData]);

  const handleOpenBook = useCallback(
    (bookId: string, spineIdx?: number) => {
      const found = books.find((b) => b.id === bookId);
      if (!found) {
        notify('未找到该书籍记录');
        return;
      }
      setResumeSpineIndex(spineIdx);
      setActiveBook(found);
    },
    [books, notify]
  );

  const handleDeleteBook = useCallback(
    async (bookId: string) => {
      await deleteBook(bookId);
      await refreshLibraryData();
      notify('已从书架删除该书及其阅读数据');
    },
    [notify, refreshLibraryData]
  );

  const handleBackToBookshelf = useCallback(() => {
    setActiveBook(null);
    setResumeSpineIndex(undefined);
    void refreshLibraryData();
  }, [refreshLibraryData]);

  if (activeBook) {
    return (
      <>
        <ReaderView
          book={activeBook}
          initialSpineIndex={resumeSpineIndex}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onBackToBookshelf={handleBackToBookshelf}
          onNotify={notify}
        />
        {toast && (
          <div className="toast-banner" role="status" data-testid="toast-banner">
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-block">
            <div className="brand-logo">
              <BookMarked size={20} />
            </div>
            <div>
              <h1 className="brand-title">墨韵 EPUB 阅读器</h1>
              <p className="brand-subtitle">
                全元数据解析 · 智能目录补齐 · 沉浸阅读与笔记导出
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <nav className="nav-tabs" aria-label="主导航">
              <button
                type="button"
                className={`nav-tab ${homeTab === 'bookshelf' ? 'active' : ''}`}
                onClick={() => setHomeTab('bookshelf')}
                data-testid="tab-bookshelf"
              >
                <Library size={15} /> 我的书架
              </button>
              <button
                type="button"
                className={`nav-tab ${homeTab === 'records' ? 'active' : ''}`}
                onClick={() => setHomeTab('records')}
                data-testid="tab-reading-records"
              >
                <History size={15} /> 阅读记录
              </button>
            </nav>

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title={settings.theme === 'dark' ? '切换纸白主题' : '切换夜间主题'}
              onClick={() =>
                handleUpdateSettings({
                  ...settings,
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              aria-label="切换明暗主题"
            >
              {settings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </div>
      </header>

      <main className="app-content">
        {homeTab === 'bookshelf' ? (
          <BookshelfView
            books={books}
            progressMap={progressMap}
            importing={importing}
            onImportFiles={handleImportFiles}
            onLoadSampleBooks={handleLoadSampleBooks}
            onOpenBook={(bookId) => handleOpenBook(bookId)}
            onInspectBook={(b) => setInspectBook(b)}
            onDeleteBook={handleDeleteBook}
          />
        ) : (
          <ReadingRecordsView
            books={books}
            sessions={sessions}
            stats={stats}
            totalNotesCount={totalNotesCount}
            totalBookmarksCount={totalBookmarksCount}
            onResumeFromSession={(session) =>
              handleOpenBook(session.bookId, session.spineIndex)
            }
            onDeleteSession={async (id) => {
              await deleteReadingSession(id);
              await refreshLibraryData();
              notify('已删除阅读记录');
            }}
            onClearSessions={async () => {
              await clearReadingSessions();
              await refreshLibraryData();
              notify('已清空阅读记录');
            }}
          />
        )}
      </main>

      {inspectBook && (
        <MetadataModal book={inspectBook} onClose={() => setInspectBook(null)} />
      )}

      {toast && (
        <div className="toast-banner" role="status" data-testid="toast-banner">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
