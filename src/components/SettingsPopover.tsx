import React from 'react';
import { Minus, Plus, Settings, X } from 'lucide-react';
import type { ReaderSettings, ReadingMode } from '../types/epub';
import { FONT_OPTIONS, THEME_OPTIONS } from './formatUtils';

interface SettingsPopoverProps {
  settings: ReaderSettings;
  onChange: (next: ReaderSettings) => void;
  onClose: () => void;
}

export const SettingsPopover: React.FC<SettingsPopoverProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const update = (patch: Partial<ReaderSettings>) => {
    onChange({ ...settings, ...patch });
  };

  return (
    <div
      className="settings-popover"
      role="dialog"
      aria-label="阅读排版设置"
      data-testid="settings-popover"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
          <Settings size={16} style={{ color: 'var(--accent)' }} />
          排版与阅读设置
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onClose}
          aria-label="关闭设置"
        >
          <X size={16} />
        </button>
      </div>

      {/* Theme */}
      <div>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 6 }}>
          阅读主题
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          {THEME_OPTIONS.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => update({ theme: t.id })}
                data-testid={`theme-btn-${t.id}`}
                style={{
                  padding: '8px 4px',
                  borderRadius: 9,
                  border: active
                    ? '2px solid var(--accent)'
                    : `1px solid ${t.previewBorder}`,
                  background: t.previewBg,
                  color: t.previewText,
                  fontSize: '0.78rem',
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Reading mode */}
      <div>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 6 }}>
          阅读模式
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {(
            [
              { id: 'scrolled', label: '滚动阅读' },
              { id: 'paginated', label: '仿真翻页' },
            ] as Array<{ id: ReadingMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`mode-btn-${m.id}`}
              className={`btn btn-sm ${settings.readingMode === m.id ? 'btn-active' : ''}`}
              onClick={() => update({ readingMode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Font Family */}
      <div>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 6 }}>
          正文字体
        </div>
        <select
          className="select"
          value={settings.fontFamily}
          onChange={(e) => update({ fontFamily: e.target.value })}
          aria-label="正文字体"
        >
          {FONT_OPTIONS.map((font) => (
            <option key={font.id} value={font.value}>
              {font.label}
            </option>
          ))}
        </select>
      </div>

      {/* Font Size */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
            marginBottom: 6,
          }}
        >
          <span>字号</span>
          <span>{settings.fontSize} px</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => update({ fontSize: Math.max(14, settings.fontSize - 1) })}
            aria-label="减小字号"
          >
            <Minus size={14} />
          </button>
          <input
            type="range"
            min={14}
            max={28}
            step={1}
            value={settings.fontSize}
            onChange={(e) => update({ fontSize: Number(e.target.value) })}
            style={{ flex: 1, accentColor: 'var(--accent)' }}
          />
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => update({ fontSize: Math.min(28, settings.fontSize + 1) })}
            aria-label="增大字号"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      {/* Line Height */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
            marginBottom: 6,
          }}
        >
          <span>行距</span>
          <span>{settings.lineHeight.toFixed(1)}</span>
        </div>
        <input
          type="range"
          min={1.4}
          max={2.4}
          step={0.1}
          value={settings.lineHeight}
          onChange={(e) => update({ lineHeight: Number(e.target.value) })}
          style={{ width: '100%', accentColor: 'var(--accent)' }}
        />
      </div>

      {/* Content Width */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
            marginBottom: 6,
          }}
        >
          <span>版心宽度</span>
          <span>{settings.pageWidth} px</span>
        </div>
        <input
          type="range"
          min={540}
          max={1060}
          step={20}
          value={settings.pageWidth}
          onChange={(e) => update({ pageWidth: Number(e.target.value) })}
          style={{ width: '100%', accentColor: 'var(--accent)' }}
        />
      </div>
    </div>
  );
};
