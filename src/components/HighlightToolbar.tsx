import React, { useState } from 'react';
import { Highlighter, MessageSquarePlus, X } from 'lucide-react';
import type { HighlightColor } from '../types/epub';
import { HIGHLIGHT_COLORS } from './formatUtils';

interface HighlightToolbarProps {
  x: number;
  y: number;
  quotePreview: string;
  onHighlight: (color: HighlightColor, noteText: string) => void;
  onClose: () => void;
}

export const HighlightToolbar: React.FC<HighlightToolbarProps> = ({
  x,
  y,
  quotePreview,
  onHighlight,
  onClose,
}) => {
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('yellow');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [noteText, setNoteText] = useState('');

  // Clamp coordinates safely inside viewport
  const safeLeft = Math.max(140, Math.min(window.innerWidth - 140, x));
  const safeTop = Math.max(88, y);

  return (
    <div
      className="highlight-floating-toolbar"
      style={{ left: safeLeft, top: safeTop }}
      data-testid="highlight-toolbar"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="highlight-toolbar-row" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Highlighter size={14} style={{ color: 'var(--accent)' }} />
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              title={`使用${c.label}高亮`}
              aria-label={`使用${c.label}高亮`}
              data-testid={`highlight-color-${c.id}`}
              className={`color-swatch-btn ${c.id} ${
                selectedColor === c.id ? 'active' : ''
              }`}
              onClick={() => {
                setSelectedColor(c.id);
                if (!showNoteInput) {
                  onHighlight(c.id, '');
                }
              }}
            />
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className={`btn btn-sm ${showNoteInput ? 'btn-active' : 'btn-ghost'}`}
            onClick={() => setShowNoteInput((v) => !v)}
            data-testid="highlight-add-note-btn"
          >
            <MessageSquarePlus size={14} /> 记笔记
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={{ width: 26, height: 26, padding: 0 }}
            onClick={onClose}
            aria-label="关闭划线工具栏"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {showNoteInput && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            style={{
              fontSize: '0.74rem',
              color: 'var(--text-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            “{quotePreview}”
          </div>
          <textarea
            className="textarea"
            rows={3}
            placeholder="写下想法或批注..."
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            autoFocus
            data-testid="highlight-note-input"
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              data-testid="highlight-note-save-btn"
              onClick={() => onHighlight(selectedColor, noteText.trim())}
            >
              保存划线与笔记
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
