import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  FileJson,
  FileText,
  NotebookPen,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { HighlightColor, NoteHighlight } from '../types/epub';
import { formatDateTime, HIGHLIGHT_COLORS } from './formatUtils';

interface NotesPanelProps {
  notes: NoteHighlight[];
  currentSpineIndex: number;
  currentChapterTitle: string;
  focusedNoteId: string | null;
  onAddStandaloneNote: (noteText: string, color: HighlightColor) => Promise<void>;
  onUpdateNote: (id: string, noteText: string, color?: HighlightColor) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onJumpToNote: (note: NoteHighlight) => void;
  onExportNotes: (format: 'markdown' | 'json') => Promise<void>;
  onClose: () => void;
}

export const NotesPanel: React.FC<NotesPanelProps> = ({
  notes,
  currentSpineIndex,
  currentChapterTitle,
  focusedNoteId,
  onAddStandaloneNote,
  onUpdateNote,
  onDeleteNote,
  onJumpToNote,
  onExportNotes,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'highlights' | 'notes'>('all');

  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteColor, setNewNoteColor] = useState<HighlightColor>('yellow');
  const [addingStandalone, setAddingStandalone] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (colorFilter !== 'all' && n.color !== colorFilter) return false;
      if (typeFilter === 'highlights' && n.isStandaloneNote) return false;
      if (typeFilter === 'notes' && !n.noteText.trim() && !n.isStandaloneNote) return false;
      if (q) {
        const hay = `${n.quote} ${n.noteText} ${n.chapterTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notes, searchQuery, colorFilter, typeFilter]);

  const handleCreateStandalone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;
    setAddingStandalone(true);
    try {
      await onAddStandaloneNote(newNoteText.trim(), newNoteColor);
      setNewNoteText('');
    } finally {
      setAddingStandalone(false);
    }
  };

  const startEdit = (note: NoteHighlight) => {
    setEditingId(note.id);
    setEditingText(note.noteText);
  };

  const commitEdit = async (note: NoteHighlight) => {
    await onUpdateNote(note.id, editingText.trim());
    setEditingId(null);
  };

  const getColorBorder = (color: HighlightColor) => {
    switch (color) {
      case 'yellow':
        return 'var(--hl-yellow-border)';
      case 'green':
        return 'var(--hl-green-border)';
      case 'blue':
        return 'var(--hl-blue-border)';
      case 'pink':
        return 'var(--hl-pink-border)';
    }
  };

  const getColorBg = (color: HighlightColor) => {
    switch (color) {
      case 'yellow':
        return 'var(--hl-yellow)';
      case 'green':
        return 'var(--hl-green)';
      case 'blue':
        return 'var(--hl-blue)';
      case 'pink':
        return 'var(--hl-pink)';
    }
  };

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="side-drawer right" aria-label="笔记与划线" data-testid="notes-panel">
        <div className="drawer-header">
          <h3 className="drawer-title">
            <NotebookPen size={18} style={{ color: 'var(--accent)' }} />
            笔记与划线 ({notes.length})
          </h3>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭笔记面板"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {/* Export bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 12,
            }}
          >
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              导出整书笔记与书签
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onExportNotes('markdown')}
                data-testid="export-markdown-btn"
              >
                <FileText size={13} /> Markdown
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onExportNotes('json')}
                data-testid="export-json-btn"
              >
                <FileJson size={13} /> JSON
              </button>
            </div>
          </div>

          {/* Standalone chapter note composer */}
          <form
            onSubmit={handleCreateStandalone}
            style={{
              background: 'var(--bg-app)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 12,
              padding: 12,
              marginBottom: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '0.78rem',
                color: 'var(--text-secondary)',
              }}
            >
              <span>添加章节笔记（{currentChapterTitle || `第 ${currentSpineIndex + 1} 节`}）</span>
              <div style={{ display: 'flex', gap: 5 }}>
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`color-swatch-btn ${c.id} ${
                      newNoteColor === c.id ? 'active' : ''
                    }`}
                    style={{ width: 16, height: 16 }}
                    onClick={() => setNewNoteColor(c.id)}
                    aria-label={c.label}
                  />
                ))}
              </div>
            </div>
            <textarea
              className="textarea"
              rows={2}
              placeholder="记录本章读后感、摘要或批注..."
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              data-testid="standalone-note-input"
            />
            <button
              type="submit"
              disabled={addingStandalone || !newNoteText.trim()}
              className="btn btn-sm btn-primary"
              data-testid="standalone-note-submit"
            >
              <Plus size={14} /> 添加章节笔记
            </button>
          </form>

          {/* Search and Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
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
                style={{ paddingLeft: 30 }}
                placeholder="搜索摘录或笔记..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="notes-search-input"
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', gap: 4 }}>
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'highlights', label: '划线' },
                    { id: 'notes', label: '有笔记' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`btn btn-sm ${typeFilter === t.id ? 'btn-active' : 'btn-ghost'}`}
                    onClick={() => setTypeFilter(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${colorFilter === 'all' ? 'btn-active' : 'btn-ghost'}`}
                  style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                  onClick={() => setColorFilter('all')}
                >
                  全色
                </button>
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`color-swatch-btn ${c.id} ${
                      colorFilter === c.id ? 'active' : ''
                    }`}
                    style={{ width: 17, height: 17 }}
                    onClick={() =>
                      setColorFilter((prev) => (prev === c.id ? 'all' : c.id))
                    }
                    aria-label={`筛选${c.label}`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Notes list */}
          {filteredNotes.length === 0 ? (
            <div className="empty-state">
              <Download size={26} strokeWidth={1.5} style={{ opacity: 0.5 }} />
              <div>
                {notes.length === 0
                  ? '选中正文中的文字即可划线或写笔记'
                  : '没有符合筛选条件的笔记'}
              </div>
            </div>
          ) : (
            <div>
              {filteredNotes.map((note) => {
                const isEditing = editingId === note.id;
                const isFocused = focusedNoteId === note.id;

                return (
                  <div
                    key={note.id}
                    className={`panel-card ${isFocused ? 'focused' : ''}`}
                    style={{ borderLeft: `4px solid ${getColorBorder(note.color)}` }}
                    data-testid={`note-card-${note.id}`}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.75rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToNote(note)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          color: 'var(--accent)',
                          cursor: 'pointer',
                          fontWeight: 600,
                          fontSize: '0.76rem',
                          textAlign: 'left',
                        }}
                      >
                        {note.chapterTitle || `第 ${note.spineIndex + 1} 节`}
                      </button>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span>{formatDateTime(note.updatedAt)}</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          style={{ width: 24, height: 24, padding: 0 }}
                          onClick={() => startEdit(note)}
                          aria-label="编辑笔记"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-icon"
                          style={{ width: 24, height: 24, padding: 0 }}
                          onClick={() => onDeleteNote(note.id)}
                          aria-label="删除笔记"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {note.quote && (
                      <div
                        className="panel-quote"
                        style={{ background: getColorBg(note.color) }}
                        onClick={() => onJumpToNote(note)}
                        title="点击跳转到正文位置"
                      >
                        “{note.quote}”
                      </div>
                    )}

                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <textarea
                          className="textarea"
                          rows={3}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          autoFocus
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditingId(null)}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => commitEdit(note)}
                          >
                            <Check size={13} /> 保存
                          </button>
                        </div>
                      </div>
                    ) : (
                      note.noteText && (
                        <div
                          style={{
                            fontSize: '0.86rem',
                            color: 'var(--text-primary)',
                            whiteSpace: 'pre-wrap',
                            lineHeight: 1.55,
                          }}
                        >
                          {note.noteText}
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
