import React, { useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { SearchResultItem } from '../types/epub';

interface SearchPanelProps {
  onSearch: (query: string) => Promise<SearchResultItem[]>;
  onSelectResult: (result: SearchResultItem) => void;
  onClose: () => void;
}

export const SearchPanel: React.FC<SearchPanelProps> = ({
  onSearch,
  onSelectResult,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    try {
      const items = await onSearch(trimmed);
      setResults(items);
      setHasSearched(true);
    } finally {
      setSearching(false);
    }
  };

  const renderHighlightedExcerpt = (excerpt: string, match: string) => {
    if (!match) return excerpt;
    const idx = excerpt.toLowerCase().indexOf(match.toLowerCase());
    if (idx === -1) return excerpt;
    return (
      <>
        {excerpt.slice(0, idx)}
        <mark
          style={{
            background: 'var(--hl-yellow)',
            color: 'var(--text-primary)',
            padding: '0 2px',
            borderRadius: 3,
          }}
        >
          {excerpt.slice(idx, idx + match.length)}
        </mark>
        {excerpt.slice(idx + match.length)}
      </>
    );
  };

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="side-drawer right" aria-label="书内全文搜索" data-testid="search-panel">
        <div className="drawer-header">
          <h3 className="drawer-title">
            <Search size={18} style={{ color: 'var(--accent)' }} />
            书内全文搜索
          </h3>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭搜索面板"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input
              type="search"
              className="input"
              placeholder="输入关键词检索全书..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
              data-testid="book-search-input"
            />
            <button
              type="submit"
              disabled={searching || !query.trim()}
              className="btn btn-primary"
              data-testid="book-search-submit"
            >
              {searching ? <Loader2 size={15} className="animate-spin" /> : '搜索'}
            </button>
          </form>

          {hasSearched && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 10 }}>
              共找到 {results.length} 条匹配结果
            </div>
          )}

          {hasSearched && results.length === 0 ? (
            <div className="empty-state">
              <Search size={28} strokeWidth={1.5} />
              <div>未在全书正文中找到“{query}”</div>
            </div>
          ) : (
            <div>
              {results.map((item, idx) => (
                <button
                  key={`${item.spineIndex}-${item.matchIndex}-${idx}`}
                  type="button"
                  className="panel-card"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                  onClick={() => onSelectResult(item)}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--accent)' }}>
                    {item.chapterTitle || `第 ${item.spineIndex + 1} 节`}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
                    {renderHighlightedExcerpt(item.excerpt, item.matchText)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
