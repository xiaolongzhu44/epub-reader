import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark as BookmarkIcon,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Info,
  ListTree,
  Loader2,
  Maximize2,
  Minimize2,
  NotebookPen,
  Search,
  Settings,
} from 'lucide-react';
import type {
  Bookmark,
  BookRecord,
  HighlightColor,
  HighlightLocator,
  LoadedChapter,
  NoteHighlight,
  ReaderSettings,
  ReadingProgress,
  SearchResultItem,
  TocItem,
} from '../types/epub';
import {
  createEpubSession,
  type EpubBookSession,
  revokeChapterResources,
} from '../lib/epub';
import {
  addBookmark,
  addNoteHighlight,
  deleteBookmark,
  deleteNoteHighlight,
  exportBookAnnotations,
  findBookmarkNearPosition,
  generateId,
  getBookArrayBuffer,
  getReadingProgress,
  listBookmarks,
  listNoteHighlights,
  saveReadingProgress,
  touchBookOpened,
  updateNoteHighlight,
  upsertReadingSession,
} from '../lib/storage';
import { BookmarksPanel } from './BookmarksPanel';
import { downloadTextFile, formatDuration } from './formatUtils';
import {
  applyHighlightsToDom,
  extractSelectionLocator,
  flashHighlightElement,
} from './highlightDom';
import { HighlightToolbar } from './HighlightToolbar';
import { MetadataModal } from './MetadataModal';
import { NotesPanel } from './NotesPanel';
import { SearchPanel } from './SearchPanel';
import { SettingsPopover } from './SettingsPopover';
import { TocDrawer } from './TocDrawer';

interface ReaderViewProps {
  book: BookRecord;
  initialSpineIndex?: number;
  settings: ReaderSettings;
  onUpdateSettings: (next: ReaderSettings) => void;
  onBackToBookshelf: () => void;
  onNotify: (message: string) => void;
}

type ActivePanel = 'none' | 'toc' | 'bookmarks' | 'notes' | 'search';

interface PendingTarget {
  anchorId?: string;
  scrollPercent?: number;
  highlightId?: string;
  goToLastPage?: boolean;
}

interface SelectionState {
  x: number;
  y: number;
  quote: string;
  locator: HighlightLocator;
}

function scopeChapterCss(rawCss: string): string {
  if (!rawCss.trim()) return '';
  // Replace standalone body/html selectors with .epub-chapter-content so book CSS stays scoped
  return rawCss.replace(/(^|[},])\s*(html|body)\b/gi, '$1 .epub-chapter-content');
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  book,
  initialSpineIndex,
  settings,
  onUpdateSettings,
  onBackToBookshelf,
  onNotify,
}) => {
  const [session, setSession] = useState<EpubBookSession | null>(null);
  const [loadingBook, setLoadingBook] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [spineIndex, setSpineIndex] = useState<number>(initialSpineIndex ?? 0);
  const [chapter, setChapter] = useState<LoadedChapter | null>(null);
  const [loadingChapter, setLoadingChapter] = useState(false);

  const [scrollPercent, setScrollPercent] = useState(0);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [scrollerWidth, setScrollerWidth] = useState(720);

  const [activePanel, setActivePanel] = useState<ActivePanel>('none');
  const [showSettings, setShowSettings] = useState(false);
  const [showMetadata, setShowMetadata] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [notes, setNotes] = useState<NoteHighlight[]>([]);
  const [focusedNoteId, setFocusedNoteId] = useState<string | null>(null);
  const [selectionState, setSelectionState] = useState<SelectionState | null>(null);
  const [sessionSeconds, setSessionSeconds] = useState(0);

  const scrolledViewportRef = useRef<HTMLDivElement | null>(null);
  const paginatedScrollerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const chapterRef = useRef<LoadedChapter | null>(null);
  const pendingTargetRef = useRef<PendingTarget | null>(null);

  // Refs for session & progress tracking without stale closures
  const sessionIdRef = useRef<string>(generateId('sess'));
  const sessionStartedAtRef = useRef<number>(Date.now());
  const sessionStartPercentRef = useRef<number>(0);
  const baseTotalSecondsRef = useRef<number>(0);
  const activeSecondsRef = useRef<number>(0);
  const spineIndexRef = useRef<number>(spineIndex);
  const scrollPercentRef = useRef<number>(scrollPercent);
  const chapterTitleRef = useRef<string>('');
  const progressInitializedRef = useRef<boolean>(false);

  const spineCount = Math.max(1, book.spineCount || book.metadata.spine.length || 1);

  const overallPercent = useMemo(() => {
    const raw = ((spineIndex + scrollPercent / 100) / spineCount) * 100;
    return Math.max(0, Math.min(100, Number(raw.toFixed(1))));
  }, [spineIndex, scrollPercent, spineCount]);

  const overallPercentRef = useRef<number>(overallPercent);
  useEffect(() => {
    spineIndexRef.current = spineIndex;
    scrollPercentRef.current = scrollPercent;
    overallPercentRef.current = overallPercent;
  }, [spineIndex, scrollPercent, overallPercent]);

  const currentChapterTitle = useMemo(() => {
    return (
      chapter?.title ||
      book.metadata.spine[spineIndex]?.title ||
      `第 ${spineIndex + 1} 节`
    );
  }, [chapter?.title, book.metadata.spine, spineIndex]);

  useEffect(() => {
    chapterTitleRef.current = currentChapterTitle;
  }, [currentChapterTitle]);

  const chapterNotes = useMemo(
    () => notes.filter((n) => n.spineIndex === spineIndex),
    [notes, spineIndex]
  );

  const nearBookmark = useMemo(() => {
    return (
      bookmarks.find(
        (b) =>
          b.spineIndex === spineIndex &&
          Math.abs(b.scrollPercent - scrollPercent) <= 5
      ) ?? null
    );
  }, [bookmarks, spineIndex, scrollPercent]);

  // Initialize book binary, session, progress, bookmarks, and notes
  useEffect(() => {
    let cancelled = false;

    async function init() {
      setLoadingBook(true);
      setLoadError(null);
      try {
        const [buffer, savedProgress, savedBookmarks, savedNotes] = await Promise.all([
          getBookArrayBuffer(book.id),
          getReadingProgress(book.id),
          listBookmarks(book.id),
          listNoteHighlights(book.id),
          touchBookOpened(book.id),
        ]);

        if (!buffer) {
          throw new Error('未在本地存储中找到该电子书文件，请重新导入。');
        }

        const epubSession = await createEpubSession(buffer, book.metadata, book.toc);
        if (cancelled) return;

        setSession(epubSession);
        setBookmarks(savedBookmarks);
        setNotes(savedNotes);

        const startSpine =
          initialSpineIndex !== undefined
            ? Math.max(0, Math.min(spineCount - 1, initialSpineIndex))
            : Math.max(0, Math.min(spineCount - 1, savedProgress?.spineIndex ?? 0));

        baseTotalSecondsRef.current = savedProgress?.totalReadSeconds ?? 0;
        sessionStartPercentRef.current = savedProgress?.overallPercent ?? 0;
        sessionStartedAtRef.current = Date.now();
        sessionIdRef.current = generateId('sess');
        activeSecondsRef.current = 0;
        setSessionSeconds(0);

        if (initialSpineIndex === undefined && savedProgress && savedProgress.scrollPercent > 0) {
          pendingTargetRef.current = { scrollPercent: savedProgress.scrollPercent };
        }

        setSpineIndex(startSpine);
        progressInitializedRef.current = true;
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : '加载电子书失败');
        }
      } finally {
        if (!cancelled) setLoadingBook(false);
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [book.id, book.metadata, book.toc, initialSpineIndex, spineCount]);

  // Flush reading progress + reading session helper
  const flushSessionAndProgress = useCallback(async () => {
    if (!progressInitializedRef.current) return;
    const activeSecs = activeSecondsRef.current;
    const totalSecs = baseTotalSecondsRef.current + activeSecs;

    const progressPayload: Omit<ReadingProgress, 'lastReadAt'> = {
      bookId: book.id,
      spineIndex: spineIndexRef.current,
      chapterTitle: chapterTitleRef.current || `第 ${spineIndexRef.current + 1} 节`,
      scrollPercent: scrollPercentRef.current,
      overallPercent: overallPercentRef.current,
      totalReadSeconds: totalSecs,
    };

    await saveReadingProgress(progressPayload);

    if (activeSecs > 0) {
      await upsertReadingSession({
        id: sessionIdRef.current,
        bookId: book.id,
        bookTitle: book.title,
        startedAt: sessionStartedAtRef.current,
        endedAt: Date.now(),
        durationSeconds: activeSecs,
        startPercent: sessionStartPercentRef.current,
        endPercent: overallPercentRef.current,
        spineIndex: spineIndexRef.current,
        chapterTitle: chapterTitleRef.current || `第 ${spineIndexRef.current + 1} 节`,
      });
    }
  }, [book.id, book.title]);

  // Active reading timer (ticks every 1s when tab is visible, flushes every 10s and on unmount)
  useEffect(() => {
    if (loadingBook || loadError) return;

    const tick = setInterval(() => {
      if (document.visibilityState === 'visible') {
        activeSecondsRef.current += 1;
        setSessionSeconds(activeSecondsRef.current);
      }
    }, 1000);

    const periodicFlush = setInterval(() => {
      void flushSessionAndProgress();
    }, 10000);

    return () => {
      clearInterval(tick);
      clearInterval(periodicFlush);
      void flushSessionAndProgress();
    };
  }, [loadingBook, loadError, flushSessionAndProgress]);

  // Debounced progress save on scroll/chapter change
  useEffect(() => {
    if (!progressInitializedRef.current || loadingBook) return;
    const timer = setTimeout(() => {
      void saveReadingProgress({
        bookId: book.id,
        spineIndex,
        chapterTitle: currentChapterTitle,
        scrollPercent,
        overallPercent,
        totalReadSeconds: baseTotalSecondsRef.current + activeSecondsRef.current,
      });
    }, 450);
    return () => clearTimeout(timer);
  }, [book.id, spineIndex, currentChapterTitle, scrollPercent, overallPercent, loadingBook]);

  // Load chapter whenever session or spineIndex changes
  useEffect(() => {
    if (!session) return;
    let cancelled = false;

    async function fetchChapter() {
      setLoadingChapter(true);
      setSelectionState(null);
      try {
        const loaded = await session!.loadChapter(spineIndex);
        if (cancelled) {
          revokeChapterResources(loaded);
          return;
        }
        if (chapterRef.current) {
          revokeChapterResources(chapterRef.current);
        }
        chapterRef.current = loaded;
        setChapter(loaded);
      } catch (err) {
        if (!cancelled) {
          onNotify(err instanceof Error ? err.message : '加载章节内容失败');
        }
      } finally {
        if (!cancelled) setLoadingChapter(false);
      }
    }

    void fetchChapter();

    return () => {
      cancelled = true;
    };
  }, [session, spineIndex, onNotify]);

  // Revoke chapter Blob URLs on unmount
  useEffect(() => {
    return () => {
      if (chapterRef.current) {
        revokeChapterResources(chapterRef.current);
        chapterRef.current = null;
      }
    };
  }, []);

  // Measure paginated scroller width
  useEffect(() => {
    if (settings.readingMode !== 'paginated') return;
    const el = paginatedScrollerRef.current;
    if (!el) return;

    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setScrollerWidth(el.clientWidth);
      }
    };
    updateWidth();

    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [settings.readingMode, settings.pageWidth, chapter]);

  const recomputePages = useCallback(() => {
    const scroller = paginatedScrollerRef.current;
    if (!scroller) return;
    const stride = scroller.clientWidth + 48;
    if (stride <= 48) return;
    const pages = Math.max(1, Math.round((scroller.scrollWidth + 48) / stride));
    setTotalPages(pages);
    setCurrentPage((prev) => {
      const clamped = Math.max(0, Math.min(pages - 1, prev));
      scroller.scrollLeft = clamped * stride;
      return clamped;
    });
  }, []);

  // Inject chapter HTML into DOM, apply highlights, and resolve pending jump target
  useEffect(() => {
    const el = contentRef.current;
    if (!el || !chapter) return;

    el.innerHTML = chapter.html;
    applyHighlightsToDom(el, chapterNotes);

    const target = pendingTargetRef.current;
    pendingTargetRef.current = null;

    requestAnimationFrame(() => {
      if (settings.readingMode === 'paginated') {
        const scroller = paginatedScrollerRef.current;
        if (scroller) {
          const stride = scroller.clientWidth + 48;
          const pages = Math.max(1, Math.round((scroller.scrollWidth + 48) / stride));
          setTotalPages(pages);

          let targetPage = 0;
          if (target?.goToLastPage) {
            targetPage = pages - 1;
          } else if (target?.anchorId) {
            const anchorEl = el.querySelector<HTMLElement>(`#${CSS.escape(target.anchorId)}`);
            if (anchorEl) {
              const offset = anchorEl.offsetLeft;
              targetPage = Math.max(0, Math.min(pages - 1, Math.floor(offset / stride)));
            }
          } else if (target?.highlightId) {
            const mark = el.querySelector<HTMLElement>(
              `mark[data-highlight-id="${CSS.escape(target.highlightId)}"]`
            );
            if (mark) {
              targetPage = Math.max(0, Math.min(pages - 1, Math.floor(mark.offsetLeft / stride)));
              mark.classList.add('epub-highlight--flash');
              setTimeout(() => mark.classList.remove('epub-highlight--flash'), 1600);
            }
          } else if (target?.scrollPercent !== undefined) {
            targetPage = Math.round(((target.scrollPercent ?? 0) / 100) * (pages - 1));
          }

          scroller.scrollLeft = targetPage * stride;
          setCurrentPage(targetPage);
          setScrollPercent(pages <= 1 ? 0 : (targetPage / (pages - 1)) * 100);
        }
      } else {
        const viewport = scrolledViewportRef.current;
        if (viewport) {
          if (target?.anchorId) {
            const anchorEl = el.querySelector<HTMLElement>(`#${CSS.escape(target.anchorId)}`);
            if (anchorEl) {
              anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
              viewport.scrollTop = 0;
            }
          } else if (target?.highlightId) {
            flashHighlightElement(el, target.highlightId);
          } else if (target?.scrollPercent !== undefined) {
            const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
            viewport.scrollTop = (target.scrollPercent / 100) * maxScroll;
            setScrollPercent(target.scrollPercent);
          } else {
            viewport.scrollTop = 0;
            setScrollPercent(0);
          }
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, settings.readingMode]);

  // Re-apply highlights when notes change without resetting scroll position
  useEffect(() => {
    const el = contentRef.current;
    if (!el || !chapter) return;
    applyHighlightsToDom(el, chapterNotes);
    if (settings.readingMode === 'paginated') {
      requestAnimationFrame(recomputePages);
    }
  }, [chapterNotes, chapter, settings.readingMode, recomputePages]);

  // Recompute pages when typography settings change in paginated mode
  useEffect(() => {
    if (settings.readingMode === 'paginated' && chapter) {
      requestAnimationFrame(recomputePages);
    }
  }, [
    settings.readingMode,
    settings.fontFamily,
    settings.fontSize,
    settings.lineHeight,
    settings.pageWidth,
    scrollerWidth,
    chapter,
    recomputePages,
  ]);

  const goToChapter = useCallback(
    (nextIndex: number, target?: PendingTarget) => {
      const clamped = Math.max(0, Math.min(spineCount - 1, nextIndex));
      pendingTargetRef.current = target ?? null;
      if (clamped === spineIndex) {
        // Same chapter jump (e.g., anchor or highlight inside current chapter)
        const el = contentRef.current;
        if (el && target?.anchorId) {
          const anchorEl = el.querySelector<HTMLElement>(`#${CSS.escape(target.anchorId)}`);
          if (anchorEl) anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (el && target?.highlightId) {
          flashHighlightElement(el, target.highlightId);
        } else if (target?.scrollPercent !== undefined && scrolledViewportRef.current) {
          const vp = scrolledViewportRef.current;
          vp.scrollTop = (target.scrollPercent / 100) * Math.max(0, vp.scrollHeight - vp.clientHeight);
        }
        return;
      }
      setSpineIndex(clamped);
    },
    [spineCount, spineIndex]
  );

  const goToPage = useCallback(
    (nextPage: number) => {
      if (nextPage < 0) {
        if (spineIndex > 0) {
          goToChapter(spineIndex - 1, { goToLastPage: true });
        }
        return;
      }
      if (nextPage >= totalPages) {
        if (spineIndex < spineCount - 1) {
          goToChapter(spineIndex + 1);
        }
        return;
      }
      const scroller = paginatedScrollerRef.current;
      if (!scroller) return;
      const stride = scroller.clientWidth + 48;
      scroller.scrollLeft = nextPage * stride;
      setCurrentPage(nextPage);
      setScrollPercent(totalPages <= 1 ? 0 : (nextPage / (totalPages - 1)) * 100);
    },
    [spineIndex, spineCount, totalPages, goToChapter]
  );

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (e.key === 'Escape') {
        setSelectionState(null);
        setShowSettings(false);
        setShowMetadata(false);
        setActivePanel('none');
        return;
      }

      if (showMetadata) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (settings.readingMode === 'paginated') {
          goToPage(currentPage - 1);
        } else if (spineIndex > 0) {
          goToChapter(spineIndex - 1);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (settings.readingMode === 'paginated') {
          goToPage(currentPage + 1);
        } else if (spineIndex < spineCount - 1) {
          goToChapter(spineIndex + 1);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    settings.readingMode,
    currentPage,
    spineIndex,
    spineCount,
    showMetadata,
    goToPage,
    goToChapter,
  ]);

  const handleScrolledScroll = () => {
    const vp = scrolledViewportRef.current;
    if (!vp) return;
    const maxScroll = vp.scrollHeight - vp.clientHeight;
    if (maxScroll <= 2) {
      setScrollPercent(0);
      return;
    }
    setScrollPercent(Math.min(100, Math.max(0, (vp.scrollTop / maxScroll) * 100)));
  };

  // Text selection & click on existing highlights
  const handleContentMouseUp = () => {
    const root = contentRef.current;
    if (!root) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      return;
    }

    const range = sel.getRangeAt(0);
    const extracted = extractSelectionLocator(root, range);
    if (!extracted) {
      setSelectionState(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    setSelectionState({
      x: rect.left + rect.width / 2,
      y: rect.top - 10,
      quote: extracted.quote,
      locator: extracted.locator,
    });
  };

  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const mark = target?.closest<HTMLElement>('mark[data-highlight-id]');
    if (mark?.dataset.highlightId) {
      setFocusedNoteId(mark.dataset.highlightId);
      setActivePanel('notes');
      setSelectionState(null);
      return;
    }

    // Intercept internal anchor links inside EPUB chapter
    const anchor = target?.closest<HTMLAnchorElement>('a[href]');
    if (anchor) {
      const href = anchor.getAttribute('href') || '';
      if (href.startsWith('#')) {
        e.preventDefault();
        const id = href.slice(1);
        const targetEl = contentRef.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
        targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handleCreateHighlight = async (color: HighlightColor, noteText: string) => {
    if (!selectionState) return;
    const created = await addNoteHighlight({
      bookId: book.id,
      spineIndex,
      chapterTitle: currentChapterTitle,
      quote: selectionState.quote,
      noteText,
      color,
      locator: selectionState.locator,
      isStandaloneNote: false,
    });
    setNotes((prev) => [created, ...prev]);
    setSelectionState(null);
    window.getSelection()?.removeAllRanges();
    onNotify(noteText ? '已保存划线与笔记' : '已添加划线高亮');
  };

  const handleToggleBookmark = async (customLabel?: string) => {
    const existing = await findBookmarkNearPosition(book.id, spineIndex, scrollPercent, 5);
    if (existing && !customLabel) {
      await deleteBookmark(existing.id);
      setBookmarks((prev) => prev.filter((b) => b.id !== existing.id));
      onNotify('已移除当前位置书签');
      return;
    }

    const excerpt =
      chapter?.plainText.replace(/\s+/g, ' ').trim().slice(0, 72) || currentChapterTitle;
    const created = await addBookmark({
      bookId: book.id,
      spineIndex,
      chapterTitle: currentChapterTitle,
      scrollPercent,
      excerpt,
      label: customLabel || `${currentChapterTitle} (${Math.round(scrollPercent)}%)`,
    });
    setBookmarks((prev) => [created, ...prev]);
    onNotify('已添加书签');
  };

  const handleSelectTocItem = (item: TocItem) => {
    setActivePanel('none');
    const targetSpine = item.spineIndex ?? 0;
    const anchorId = item.fragment || item.generatedAnchorId;
    goToChapter(targetSpine, anchorId ? { anchorId } : undefined);
  };

  const handleExportNotes = async (format: 'markdown' | 'json') => {
    const res = await exportBookAnnotations(book.id, format);
    if (!res) {
      onNotify('导出失败：未找到书籍记录');
      return;
    }
    downloadTextFile(res.filename, res.content, res.mimeType);
    onNotify(`已导出 ${res.filename}`);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial in restricted browsers
    }
  };

  const scopedChapterCss = useMemo(
    () => (chapter?.inlineStyleText ? scopeChapterCss(chapter.inlineStyleText) : ''),
    [chapter?.inlineStyleText]
  );

  const chapterTypographyStyle: React.CSSProperties = {
    ['--reader-font-family' as string]: settings.fontFamily,
    ['--reader-font-size' as string]: `${settings.fontSize}px`,
    ['--reader-line-height' as string]: String(settings.lineHeight),
  };

  return (
    <div className="reader-shell" data-testid="reader-view">
      {/* Top Bar */}
      <header className="reader-topbar">
        <div className="reader-topbar-left">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              void flushSessionAndProgress().finally(onBackToBookshelf);
            }}
            data-testid="back-to-bookshelf-btn"
          >
            <ArrowLeft size={16} /> 书架
          </button>

          <button
            type="button"
            className={`btn btn-ghost btn-sm ${activePanel === 'toc' ? 'btn-active' : ''}`}
            onClick={() => setActivePanel((p) => (p === 'toc' ? 'none' : 'toc'))}
            data-testid="toggle-toc-btn"
          >
            <ListTree size={16} /> 目录
            {book.toc.isAutoGenerated && (
              <span className="badge badge-warning" style={{ padding: '0 5px', fontSize: '0.65rem' }}>
                自动
              </span>
            )}
          </button>
        </div>

        <div className="reader-topbar-center">
          <div className="reader-book-title">{book.title}</div>
          <div className="reader-chapter-subtitle">
            <span>{currentChapterTitle}</span>
            <span>·</span>
            <span>{overallPercent}%</span>
          </div>
        </div>

        <div className="reader-topbar-right">
          <button
            type="button"
            className={`btn btn-ghost btn-icon ${nearBookmark ? 'btn-active' : ''}`}
            title={nearBookmark ? '移除当前位置书签' : '一键添加书签'}
            onClick={() => void handleToggleBookmark()}
            data-testid="quick-bookmark-btn"
          >
            {nearBookmark ? <BookmarkCheck size={17} /> : <BookmarkIcon size={17} />}
          </button>

          <button
            type="button"
            className={`btn btn-ghost btn-sm ${activePanel === 'bookmarks' ? 'btn-active' : ''}`}
            onClick={() =>
              setActivePanel((p) => (p === 'bookmarks' ? 'none' : 'bookmarks'))
            }
            data-testid="toggle-bookmarks-btn"
          >
            书签 ({bookmarks.length})
          </button>

          <button
            type="button"
            className={`btn btn-ghost btn-sm ${activePanel === 'notes' ? 'btn-active' : ''}`}
            onClick={() => setActivePanel((p) => (p === 'notes' ? 'none' : 'notes'))}
            data-testid="toggle-notes-btn"
          >
            <NotebookPen size={15} /> 笔记 ({notes.length})
          </button>

          <button
            type="button"
            className={`btn btn-ghost btn-icon ${activePanel === 'search' ? 'btn-active' : ''}`}
            title="书内搜索"
            onClick={() => setActivePanel((p) => (p === 'search' ? 'none' : 'search'))}
            data-testid="toggle-search-btn"
          >
            <Search size={17} />
          </button>

          <button
            type="button"
            className={`btn btn-ghost btn-icon ${showSettings ? 'btn-active' : ''}`}
            title="阅读设置"
            onClick={() => setShowSettings((v) => !v)}
            data-testid="toggle-settings-btn"
          >
            <Settings size={17} />
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title="EPUB 全部信息"
            onClick={() => setShowMetadata(true)}
            data-testid="open-metadata-btn"
          >
            <Info size={17} />
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title={isFullscreen ? '退出全屏' : '全屏阅读'}
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </header>

      {/* Main Reader Area */}
      <main className="reader-main-area">
        {scopedChapterCss && <style>{scopedChapterCss}</style>}

        {loadingBook ? (
          <div className="empty-state" style={{ flex: 1, justifyContent: 'center' }}>
            <Loader2 size={32} className="animate-spin" style={{ color: 'var(--accent)' }} />
            <div>正在解析并打开电子书...</div>
          </div>
        ) : loadError ? (
          <div className="empty-state" style={{ flex: 1, justifyContent: 'center' }}>
            <div style={{ color: 'var(--danger)', fontWeight: 600 }}>{loadError}</div>
            <button type="button" className="btn btn-primary" onClick={onBackToBookshelf}>
              返回书架
            </button>
          </div>
        ) : settings.readingMode === 'scrolled' ? (
          <div
            ref={scrolledViewportRef}
            className="reader-viewport-scrolled"
            onScroll={handleScrolledScroll}
            onMouseDown={() => setSelectionState(null)}
            data-testid="reader-viewport-scrolled"
          >
            <div
              className="reader-article-wrapper"
              style={{ maxWidth: settings.pageWidth }}
            >
              {loadingChapter && !chapter ? (
                <div className="empty-state">
                  <Loader2 size={24} className="animate-spin" />
                  <div>加载章节中...</div>
                </div>
              ) : (
                <>
                  <div
                    ref={contentRef}
                    className="epub-chapter-content"
                    style={chapterTypographyStyle}
                    onMouseUp={handleContentMouseUp}
                    onTouchEnd={handleContentMouseUp}
                    onClick={handleContentClick}
                    data-testid="epub-chapter-content"
                  />

                  <div className="reader-chapter-footer">
                    <button
                      type="button"
                      className="btn"
                      disabled={spineIndex <= 0}
                      onClick={() => goToChapter(spineIndex - 1)}
                      data-testid="prev-chapter-btn"
                    >
                      <ChevronLeft size={16} /> 上一章
                    </button>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      第 {spineIndex + 1} / {spineCount} 节
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={spineIndex >= spineCount - 1}
                      onClick={() => goToChapter(spineIndex + 1)}
                      data-testid="next-chapter-btn"
                    >
                      下一章 <ChevronRight size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div
            className="reader-viewport-paginated"
            onMouseDown={() => setSelectionState(null)}
            data-testid="reader-viewport-paginated"
          >
            <button
              type="button"
              className="reader-page-nav-btn prev"
              disabled={spineIndex === 0 && currentPage === 0}
              onClick={() => goToPage(currentPage - 1)}
              aria-label="上一页"
              data-testid="prev-page-btn"
            >
              <ChevronLeft size={22} />
            </button>

            <div
              ref={paginatedScrollerRef}
              className="reader-paginated-scroller"
              style={{ maxWidth: settings.pageWidth }}
            >
              <div
                ref={contentRef}
                className="epub-chapter-content reader-paginated-columns"
                style={{
                  ...chapterTypographyStyle,
                  columnWidth: `${scrollerWidth}px`,
                }}
                onMouseUp={handleContentMouseUp}
                onTouchEnd={handleContentMouseUp}
                onClick={handleContentClick}
                data-testid="epub-chapter-content"
              />
            </div>

            <button
              type="button"
              className="reader-page-nav-btn next"
              disabled={spineIndex >= spineCount - 1 && currentPage >= totalPages - 1}
              onClick={() => goToPage(currentPage + 1)}
              aria-label="下一页"
              data-testid="next-page-btn"
            >
              <ChevronRight size={22} />
            </button>
          </div>
        )}
      </main>

      {/* Bottom Status Bar */}
      <footer className="reader-statusbar">
        <div>
          第 {spineIndex + 1} / {spineCount} 节
          {settings.readingMode === 'paginated'
            ? ` · 本章第 ${currentPage + 1} / ${totalPages} 页`
            : ` · 本章 ${Math.round(scrollPercent)}%`}
        </div>

        <div className="reader-statusbar-progress">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${overallPercent}%` }} />
          </div>
          <span>全书 {overallPercent}%</span>
        </div>

        <div>本次阅读 {formatDuration(sessionSeconds)}</div>
      </footer>

      {/* Floating Highlight Selection Toolbar */}
      {selectionState && (
        <HighlightToolbar
          x={selectionState.x}
          y={selectionState.y}
          quotePreview={selectionState.quote}
          onHighlight={(color, noteText) => void handleCreateHighlight(color, noteText)}
          onClose={() => {
            setSelectionState(null);
            window.getSelection()?.removeAllRanges();
          }}
        />
      )}

      {/* Settings Popover */}
      {showSettings && (
        <SettingsPopover
          settings={settings}
          onChange={onUpdateSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Side Drawers */}
      {activePanel === 'toc' && (
        <TocDrawer
          toc={book.toc}
          currentSpineIndex={spineIndex}
          onSelectTocItem={handleSelectTocItem}
          onClose={() => setActivePanel('none')}
        />
      )}

      {activePanel === 'bookmarks' && (
        <BookmarksPanel
          bookmarks={bookmarks}
          currentSpineIndex={spineIndex}
          currentChapterTitle={currentChapterTitle}
          currentScrollPercent={scrollPercent}
          hasNearBookmark={Boolean(nearBookmark)}
          onToggleCurrentBookmark={handleToggleBookmark}
          onJumpToBookmark={(bm) => {
            setActivePanel('none');
            goToChapter(bm.spineIndex, { scrollPercent: bm.scrollPercent });
          }}
          onDeleteBookmark={async (id) => {
            await deleteBookmark(id);
            setBookmarks((prev) => prev.filter((b) => b.id !== id));
            onNotify('已删除书签');
          }}
          onClose={() => setActivePanel('none')}
        />
      )}

      {activePanel === 'notes' && (
        <NotesPanel
          notes={notes}
          currentSpineIndex={spineIndex}
          currentChapterTitle={currentChapterTitle}
          focusedNoteId={focusedNoteId}
          onAddStandaloneNote={async (noteText, color) => {
            const created = await addNoteHighlight({
              bookId: book.id,
              spineIndex,
              chapterTitle: currentChapterTitle,
              quote: '',
              noteText,
              color,
              isStandaloneNote: true,
            });
            setNotes((prev) => [created, ...prev]);
            onNotify('已添加章节笔记');
          }}
          onUpdateNote={async (id, noteText, color) => {
            const updated = await updateNoteHighlight(id, {
              noteText,
              ...(color ? { color } : {}),
            });
            if (updated) {
              setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
              onNotify('已更新笔记');
            }
          }}
          onDeleteNote={async (id) => {
            await deleteNoteHighlight(id);
            setNotes((prev) => prev.filter((n) => n.id !== id));
            onNotify('已删除笔记');
          }}
          onJumpToNote={(note) => {
            setFocusedNoteId(note.id);
            setActivePanel('none');
            goToChapter(note.spineIndex, note.isStandaloneNote ? undefined : { highlightId: note.id });
          }}
          onExportNotes={handleExportNotes}
          onClose={() => setActivePanel('none')}
        />
      )}

      {activePanel === 'search' && (
        <SearchPanel
          onSearch={async (query): Promise<SearchResultItem[]> => {
            if (!session) return [];
            return session.search(query, { maxTotalResults: 80 });
          }}
          onSelectResult={(res) => {
            setActivePanel('none');
            goToChapter(res.spineIndex);
          }}
          onClose={() => setActivePanel('none')}
        />
      )}

      {/* Full EPUB Metadata Modal */}
      {showMetadata && (
        <MetadataModal book={book} onClose={() => setShowMetadata(false)} />
      )}
    </div>
  );
};
