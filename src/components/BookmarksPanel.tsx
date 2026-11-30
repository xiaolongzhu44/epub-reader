import React, { useState } from 'react';
import { Bookmark as BookmarkIcon, BookmarkCheck, Plus, Trash2, X } from 'lucide-react';
import type { Bookmark } from '../types/epub';
import { formatDateTime } from './formatUtils';

interface BookmarksPanelProps {
  bookmarks: Bookmark[];
  currentSpineIndex: number;
  currentChapterTitle: string;
  currentScrollPercent: number;
  hasNearBookmark: boolean;
  onToggleCurrentBookmark: (customLabel?: string) => Promise<void>;
  onJumpToBookmark: (bookmark: Bookmark) => void;
  onDeleteBookmark: (id: string) => Promise<void>;
  onClose: () => void;
}

export const BookmarksPanel: React.FC<BookmarksPanelProps> = ({
  bookmarks,
  currentSpineIndex,
  currentChapterTitle,
  currentScrollPercent,
  hasNearBookmark,
  onToggleCurrentBookmark,
  onJumpToBookmark,
  onDeleteBookmark,
  onClose,
}) => {
  const [labelInput, setLabelInput] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onToggleCurrentBookmark(labelInput.trim() || undefined);
      setLabelInput('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="side-drawer right" aria-label="书签管理" data-testid="bookmarks-panel">
        <div className="drawer-header">
          <h3 className="drawer-title">
            <BookmarkIcon size={18} style={{ color: 'var(--accent)' }} />
            书签 ({bookmarks.length})
          </h3>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭书签面板"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <form
            onSubmit={handleAdd}
            style={{
              background: 'var(--bg-app)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 12,
              padding: 12,
              marginBottom: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              当前位置：{currentChapterTitle || `第 ${currentSpineIndex + 1} 节`} (
              {Math.round(currentScrollPercent)}%)
            </div>
            <input
              type="text"
              className="input"
              placeholder="自定义书签名称（可选）..."
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              data-testid="bookmark-label-input"
            />
            <button
              type="submit"
              disabled={saving}
              className={`btn btn-sm ${hasNearBookmark ? 'btn-active' : 'btn-primary'}`}
              data-testid="bookmark-save-btn"
            >
              {hasNearBookmark ? (
                <>
                  <BookmarkCheck size={14} /> 移除当前位置书签
                </>
              ) : (
                <>
                  <Plus size={14} /> 添加当前位置书签
                </>
              )}
            </button>
          </form>

          {bookmarks.length === 0 ? (
            <div className="empty-state">
              <BookmarkIcon size={30} strokeWidth={1.5} />
              <div>暂无书签，点击上方按钮即可记录当前阅读位置</div>
            </div>
          ) : (
            <div>
              {bookmarks.map((bm) => (
                <div key={bm.id} className="panel-card" data-testid={`bookmark-item-${bm.id}`}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToBookmark(bm)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        color: 'var(--text-primary)',
                        flex: 1,
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                        {bm.label || bm.chapterTitle}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {bm.chapterTitle} · {Math.round(bm.scrollPercent)}% ·{' '}
                        {formatDateTime(bm.createdAt)}
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-icon"
                      style={{ width: 28, height: 28, padding: 0 }}
                      onClick={() => onDeleteBookmark(bm.id)}
                      aria-label="删除书签"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {bm.excerpt && (
                    <div
                      onClick={() => onJumpToBookmark(bm)}
                      style={{
                        fontSize: '0.8rem',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        borderLeft: '2px solid var(--border-default)',
                        paddingLeft: 8,
                      }}
                    >
                      {bm.excerpt}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
