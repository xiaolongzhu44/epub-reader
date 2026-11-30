import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FileUp,
  Info,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { BookRecord, ReadingProgress } from '../types/epub';
import { formatBytes, formatDateTime, formatDuration } from './formatUtils';

interface BookshelfViewProps {
  books: BookRecord[];
  progressMap: Record<string, ReadingProgress>;
  importing: boolean;
  onImportFiles: (files: FileList | File[]) => Promise<void>;
  onLoadSampleBooks: () => Promise<void>;
  onOpenBook: (bookId: string) => void;
  onInspectBook: (book: BookRecord) => void;
  onDeleteBook: (bookId: string) => Promise<void>;
}

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  books,
  progressMap,
  importing,
  onImportFiles,
  onLoadSampleBooks,
  onOpenBook,
  onInspectBook,
  onDeleteBook,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...books].sort(
      (a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt)
    );
    if (!q) return sorted;
    return sorted.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.authors.join(' ').toLowerCase().includes(q) ||
        (b.publisher ?? '').toLowerCase().includes(q)
    );
  }, [books, searchQuery]);

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onImportFiles(e.dataTransfer.files);
    }
  };

  return (
    <div>
      {/* Drag & drop import zone */}
      <div
        className={`import-dropzone ${isDragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        data-testid="epub-dropzone"
      >
        <div className="import-dropzone-info">
          <div className="import-dropzone-icon">
            {importing ? (
              <Loader2 size={24} className="animate-spin" />
            ) : (
              <UploadCloud size={24} />
            )}
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1rem' }}>
              拖拽 EPUB 文件到此处，或点击导入本地电子书
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              支持 EPUB 2 / EPUB 3 标准，自动提取完整元数据并在缺失目录时智能补齐章节导航
            </div>
          </div>
        </div>

        <div className="import-dropzone-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept=".epub,application/epub+zip"
            multiple
            style={{ display: 'none' }}
            data-testid="epub-file-input"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void onImportFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            data-testid="import-epub-btn"
          >
            <FileUp size={16} /> 导入 EPUB
          </button>
          <button
            type="button"
            className="btn"
            disabled={importing}
            onClick={() => void onLoadSampleBooks()}
            data-testid="load-sample-books-btn"
          >
            <Sparkles size={16} style={{ color: 'var(--accent)' }} />
            加载示例图书 (含无目录测试)
          </button>
        </div>
      </div>

      {/* Bookshelf toolbar */}
      <div className="bookshelf-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>我的书架</h2>
          <span className="badge badge-muted">{books.length} 本</span>
        </div>

        {books.length > 0 && (
          <div style={{ position: 'relative', width: 'min(280px, 100%)' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="search"
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="筛选书名、作者或出版社..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Empty state or Grid */}
      {filteredBooks.length === 0 ? (
        <div
          className="empty-state"
          style={{
            background: 'var(--bg-surface)',
            borderRadius: 16,
            border: '1px solid var(--border-subtle)',
            padding: '56px 24px',
          }}
        >
          <BookOpen size={42} strokeWidth={1.4} style={{ color: 'var(--accent)' }} />
          <div style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            {books.length === 0 ? '书架空空如也' : '没有找到匹配的书籍'}
          </div>
          <div style={{ fontSize: '0.86rem', maxWidth: 420 }}>
            {books.length === 0
              ? '拖入任意 .epub 电子书开始沉浸阅读，或点击“加载示例图书 (含无目录测试)”体验原生目录与自动生成目录功能。'
              : '尝试更换其他关键词筛选书架。'}
          </div>
          {books.length === 0 && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={importing}
              onClick={() => void onLoadSampleBooks()}
            >
              <Sparkles size={15} /> 立即体验示例图书
            </button>
          )}
        </div>
      ) : (
        <div className="books-grid" data-testid="books-grid">
          {filteredBooks.map((book) => {
            const prog = progressMap[book.id];
            const percent = Math.round(prog?.overallPercent ?? 0);
            const hasStarted = Boolean(prog && (prog.overallPercent > 0 || prog.spineIndex > 0));
            const isDeleting = confirmDeleteId === book.id;

            return (
              <article key={book.id} className="book-card" data-testid={`book-card-${book.id}`}>
                <div className="book-card-top">
                  <div
                    className="book-cover-wrap"
                    style={{ cursor: 'pointer' }}
                    onClick={() => onOpenBook(book.id)}
                  >
                    {book.coverDataUrl ? (
                      <img
                        src={book.coverDataUrl}
                        alt={book.title}
                        className="book-cover-img"
                      />
                    ) : (
                      <div className="book-cover-fallback">
                        <span className="book-cover-fallback-title">{book.title}</span>
                        <span className="book-cover-fallback-author">
                          {book.authors.join('、') || '未知作者'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="book-card-meta">
                    <h3
                      className="book-card-title"
                      style={{ cursor: 'pointer' }}
                      onClick={() => onOpenBook(book.id)}
                      title={book.title}
                    >
                      {book.title}
                    </h3>
                    <p className="book-card-author" title={book.authors.join('、')}>
                      {book.authors.join('、') || '未知作者'}
                    </p>

                    <div className="book-card-badges">
                      <span className="badge badge-muted">
                        {book.spineCount} 节 · {formatBytes(book.fileSize)}
                      </span>
                      {book.toc.isAutoGenerated && (
                        <span className="badge badge-warning">
                          <Sparkles size={10} /> 已自动补齐目录
                        </span>
                      )}
                      {!book.toc.isAutoGenerated && book.toc.isSupplemented && (
                        <span className="badge badge-warning">部分补齐目录</span>
                      )}
                    </div>

                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 'auto' }}>
                      {prog?.lastReadAt
                        ? `最近阅读：${formatDateTime(prog.lastReadAt)}`
                        : `导入于：${formatDateTime(book.addedAt)}`}
                    </div>
                  </div>
                </div>

                <div className="book-card-progress">
                  <div className="book-card-progress-row">
                    <span>
                      {prog?.chapterTitle
                        ? `当前：${prog.chapterTitle}`
                        : '尚未开始阅读'}
                    </span>
                    <span>
                      {percent}%
                      {prog && prog.totalReadSeconds > 0
                        ? ` · 已读 ${formatDuration(prog.totalReadSeconds)}`
                        : ''}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${percent}%` }} />
                  </div>
                </div>

                <div className="book-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => onOpenBook(book.id)}
                    data-testid={`open-book-btn-${book.id}`}
                  >
                    <BookOpen size={14} /> {hasStarted ? '继续阅读' : '开始阅读'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onInspectBook(book)}
                    title="查看 EPUB 全部信息"
                    data-testid={`inspect-book-btn-${book.id}`}
                  >
                    <Info size={14} /> 信息
                  </button>

                  {isDeleting ? (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                        onClick={() => {
                          void onDeleteBook(book.id);
                          setConfirmDeleteId(null);
                        }}
                        data-testid={`confirm-delete-book-${book.id}`}
                      >
                        确认
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-icon btn-sm"
                      onClick={() => setConfirmDeleteId(book.id)}
                      title="从书架删除"
                      aria-label={`删除 ${book.title}`}
                      data-testid={`delete-book-btn-${book.id}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
