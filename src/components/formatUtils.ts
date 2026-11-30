import type { HighlightColor, ReaderTheme } from '../types/epub';

export interface ThemeOption {
  id: ReaderTheme;
  label: string;
  previewBg: string;
  previewText: string;
  previewBorder: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'light',
    label: '纸白',
    previewBg: '#fcfbf8',
    previewText: '#1f1c18',
    previewBorder: '#ded8cc',
  },
  {
    id: 'sepia',
    label: '羊皮纸',
    previewBg: '#f5ecd7',
    previewText: '#3b2d1f',
    previewBorder: '#d7c5a3',
  },
  {
    id: 'mint',
    label: '护眼绿',
    previewBg: '#e7f2e8',
    previewText: '#1a2d20',
    previewBorder: '#bdd6c0',
  },
  {
    id: 'dark',
    label: '夜间',
    previewBg: '#17191c',
    previewText: '#e6e2d8',
    previewBorder: '#353a42',
  },
];

export interface FontOption {
  id: string;
  label: string;
  value: string;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'serif',
    label: '宋体 / 衬线',
    value:
      '"Songti SC", "Noto Serif SC", "Source Han Serif SC", "SimSun", Georgia, "Times New Roman", serif',
  },
  {
    id: 'sans',
    label: '黑体 / 无衬线',
    value:
      '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif',
  },
  {
    id: 'kai',
    label: '楷体',
    value: '"Kaiti SC", "STKaiti", "KaiTi", "FangSong", Georgia, serif',
  },
  {
    id: 'latin',
    label: '文学英文',
    value: 'Georgia, "Charter", "Palatino Linotype", "Noto Serif SC", serif',
  },
  {
    id: 'mono',
    label: '等宽',
    value: '"JetBrains Mono", "Fira Code", Consolas, "PingFang SC", monospace',
  },
];

export const HIGHLIGHT_COLORS: Array<{
  id: HighlightColor;
  label: string;
  swatch: string;
}> = [
  { id: 'yellow', label: '明黄', swatch: '#fde047' },
  { id: 'green', label: '青绿', swatch: '#86efac' },
  { id: 'blue', label: '天蓝', swatch: '#93c5fd' },
  { id: 'pink', label: '粉樱', swatch: '#f9a8d4' },
];

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) {
    return `${safe}秒`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours}小时${mins}分` : `${hours}小时`;
  }
  return secs > 0 && mins < 5 ? `${mins}分${secs}秒` : `${mins}分钟`;
}

export function formatDateTime(timestamp?: number): string {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (sameDay) {
    return `今天 ${timeStr}`;
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${timeStr}`;
}

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'epub-notes';
}
