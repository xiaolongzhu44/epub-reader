import React from 'react';
import {
  BookOpen,
  Clock,
  History,
  NotebookPen,
  Play,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type { BookRecord, ReadingSessionRecord } from '../types/epub';
import type { ReadingStats } from '../lib/storage';
import { formatDateTime, formatDuration } from './formatUtils';

interface ReadingRecordsViewProps {
  books: BookRecord[];
  sessions: ReadingSessionRecord[];
  stats: ReadingStats | null;
  totalNotesCount: number;
  totalBookmarksCount: number;
  onResumeFromSession: (session: ReadingSessionRecord) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onClearSessions: () => Promise<void>;
}

export const ReadingRecordsView: React.FC<ReadingRecordsViewProps> = ({
  books,
  sessions,
  stats,
  totalNotesCount,
  totalBookmarksCount,
  onResumeFromSession,
  onDeleteSession,
  onClearSessions,
}) => {
  const bookById = React.useMemo(() => {
    const map = new Map<string, BookRecord>();
    for (const b of books) map.set(b.id, b);
    return map;
  }, [books]);

  return (
    <div data-testid="reading-records-view">
      {/* Stats cards */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">
            <Clock size={14} style={{ color: 'var(--accent)' }} /> 累计阅读时长
          </div>
          <div className="stat-value" data-testid="stat-total-duration">
            {formatDuration(stats?.totalReadSeconds ?? 0)}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <History size={14} style={{ color: 'var(--accent)' }} /> 阅读会话次数
          </div>
          <div className="stat-value" data-testid="stat-total-sessions">
            {stats?.totalSessions ?? sessions.length} 次
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <BookOpen size={14} style={{ color: 'var(--accent)' }} /> 在读 / 已藏书目
          </div>
          <div className="stat-value">
            {stats?.booksWithProgress ?? 0} / {books.length} 本
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <NotebookPen size={14} style={{ color: 'var(--accent)' }} /> 笔记划线与书签
          </div>
          <div className="stat-value">
            {totalNotesCount} 笔记 · {totalBookmarksCount} 书签
          </div>
        </div>
      </div>

      {/* Timeline header */}
      <div className="bookshelf-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>阅读记录时间线</h2>
          <span className="badge badge-muted">{sessions.length} 条记录</span>
        </div>

        {sessions.length > 0 && (
          <button
            type="button"
            className="btn btn-sm btn-danger-ghost"
            onClick={() => void onClearSessions()}
          >
            <Trash2 size={14} /> 清空历史记录
          </button>
        )}
      </div>

      {sessions.length === 0 ? (
        <div
          className="empty-state"
          style={{
            background: 'var(--bg-surface)',
            borderRadius: 16,
            border: '1px solid var(--border-subtle)',
            padding: '52px 24px',
          }}
        >
          <History size={38} strokeWidth={1.4} style={{ color: 'var(--accent)' }} />
          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            暂无阅读记录
          </div>
          <div style={{ fontSize: '0.86rem' }}>
            打开任意一本书籍开始阅读，系统将自动记录每次阅读时长与进度变化。
          </div>
        </div>
      ) : (
        <div className="timeline-list" data-testid="reading-sessions-timeline">
          {sessions.map((session) => {
            const book = bookById.get(session.bookId);
            const delta = Number((session.endPercent - session.startPercent).toFixed(1));
            const deltaLabel = delta > 0 ? `+${delta}%` : `${delta}%`;

            return (
              <div
                key={session.id}
                className="timeline-item"
                data-testid={`session-item-${session.id}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 240 }}>
                  <div
                    style={{
                      width: 44,
                      height: 62,
                      borderRadius: 6,
                      overflow: 'hidden',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-muted)',
                      flexShrink: 0,
                    }}
                  >
                    {book?.coverDataUrl ? (
                      <img
                        src={book.coverDataUrl}
                        alt={session.bookTitle}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div className="book-cover-fallback" style={{ padding: 4 }}>
                        <span style={{ fontSize: '0.58rem', fontWeight: 700 }}>
                          {session.bookTitle}
                        </span>
                      </div>
                    )}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                      {session.bookTitle}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      章节：{session.chapterTitle || '正文'}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 8,
                        marginTop: 5,
                        fontSize: '0.76rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>时长 {formatDuration(session.durationSeconds)}</span>
                      <span>·</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <TrendingUp size={12} style={{ color: 'var(--success)' }} />
                        进度 {Math.round(session.startPercent)}% → {Math.round(session.endPercent)}% (
                        {deltaLabel})
                      </span>
                      <span>·</span>
                      <span>{formatDateTime(session.endedAt)}</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {book && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onResumeFromSession(session)}
                    >
                      <Play size={13} /> 继续阅读
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-icon btn-sm"
                    onClick={() => void onDeleteSession(session.id)}
                    aria-label="删除该条记录"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
