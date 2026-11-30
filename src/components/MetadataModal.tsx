import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  FileCode2,
  Info,
  Layers,
  ListTree,
  Search,
  Tag,
  X,
} from 'lucide-react';
import type { BookRecord } from '../types/epub';
import { formatBytes, formatDateTime } from './formatUtils';

interface MetadataModalProps {
  book: BookRecord;
  onClose: () => void;
}

type MetadataTab = 'overview' | 'dc' | 'meta' | 'manifest' | 'spine';

export const MetadataModal: React.FC<MetadataModalProps> = ({ book, onClose }) => {
  const [activeTab, setActiveTab] = useState<MetadataTab>('overview');
  const [filterText, setFilterText] = useState('');

  const { metadata, toc } = book;
  const query = filterText.trim().toLowerCase();

  const filteredDcTags = useMemo(() => {
    if (!query) return metadata.dcTags;
    return metadata.dcTags.filter(
      (t) =>
        t.tagName.toLowerCase().includes(query) ||
        t.value.toLowerCase().includes(query) ||
        (t.id ?? '').toLowerCase().includes(query)
    );
  }, [metadata.dcTags, query]);

  const filteredMetaTags = useMemo(() => {
    if (!query) return metadata.metaTags;
    return metadata.metaTags.filter(
      (m) =>
        (m.property ?? '').toLowerCase().includes(query) ||
        (m.name ?? '').toLowerCase().includes(query) ||
        (m.refines ?? '').toLowerCase().includes(query) ||
        m.content.toLowerCase().includes(query)
    );
  }, [metadata.metaTags, query]);

  const filteredManifest = useMemo(() => {
    if (!query) return metadata.manifest;
    return metadata.manifest.filter(
      (item) =>
        item.id.toLowerCase().includes(query) ||
        item.href.toLowerCase().includes(query) ||
        item.mediaType.toLowerCase().includes(query) ||
        item.properties.some((p) => p.toLowerCase().includes(query))
    );
  }, [metadata.manifest, query]);

  const tocSourceLabel = useMemo(() => {
    switch (toc.source) {
      case 'nav':
        return 'EPUB 3 Navigation (nav)';
      case 'ncx':
        return 'EPUB 2 NCX (toc.ncx)';
      case 'generated':
        return '无原生目录 · 已自动生成';
      case 'mixed':
        return '原生目录 + 自动补齐缺失章节';
      default:
        return toc.source;
    }
  }, [toc.source]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="EPUB 全部信息"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" data-testid="metadata-modal">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Info size={20} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>EPUB 全部信息与技术元数据</h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {book.fileName} · EPUB {metadata.epubVersion || '未知版本'} ·{' '}
                {formatBytes(book.fileSize)}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭元数据弹窗"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            className={`nav-tab ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            <BookOpen size={14} /> 书目概览
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dc'}
            className={`nav-tab ${activeTab === 'dc' ? 'active' : ''}`}
            onClick={() => setActiveTab('dc')}
          >
            <Tag size={14} /> Dublin Core ({metadata.dcTags.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'meta'}
            className={`nav-tab ${activeTab === 'meta' ? 'active' : ''}`}
            onClick={() => setActiveTab('meta')}
          >
            <FileCode2 size={14} /> 扩展 Meta ({metadata.metaTags.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manifest'}
            className={`nav-tab ${activeTab === 'manifest' ? 'active' : ''}`}
            onClick={() => setActiveTab('manifest')}
          >
            <Layers size={14} /> Manifest 清单 ({metadata.manifest.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'spine'}
            className={`nav-tab ${activeTab === 'spine' ? 'active' : ''}`}
            onClick={() => setActiveTab('spine')}
          >
            <Compass size={14} /> Spine & 导航 ({metadata.spine.length})
          </button>
        </div>

        <div className="modal-body">
          {activeTab !== 'overview' && activeTab !== 'spine' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 14,
                maxWidth: 360,
              }}
            >
              <Search size={15} style={{ color: 'var(--text-muted)' }} />
              <input
                type="search"
                className="input"
                placeholder="筛选字段名称、属性或内容..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </div>
          )}

          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 20,
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    width: 120,
                    height: 168,
                    borderRadius: 10,
                    overflow: 'hidden',
                    border: '1px solid var(--border-default)',
                    background: 'var(--bg-muted)',
                    flexShrink: 0,
                  }}
                >
                  {book.coverDataUrl || metadata.cover?.dataUrl ? (
                    <img
                      src={book.coverDataUrl || metadata.cover?.dataUrl}
                      alt={book.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <div className="book-cover-fallback">
                      <span className="book-cover-fallback-title">{book.title}</span>
                      <span className="book-cover-fallback-author">
                        {book.authors.join(', ') || '未知作者'}
                      </span>
                    </div>
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 240 }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: '1.2rem' }}>
                    {metadata.title || book.title}
                  </h3>
                  <p style={{ margin: '0 0 10px', color: 'var(--text-secondary)' }}>
                    作者：{metadata.authors.join('、') || '未知'}
                  </p>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    <span className="badge badge-accent">EPUB {metadata.epubVersion}</span>
                    <span
                      className={`badge ${
                        toc.isAutoGenerated || toc.isSupplemented
                          ? 'badge-warning'
                          : 'badge-success'
                      }`}
                    >
                      <ListTree size={12} /> {tocSourceLabel}
                    </span>
                    {metadata.language && (
                      <span className="badge badge-muted">语言: {metadata.language}</span>
                    )}
                    <span className="badge badge-muted">
                      章节 Spine: {metadata.spine.length}
                    </span>
                  </div>

                  {metadata.description && (
                    <div
                      style={{
                        fontSize: '0.86rem',
                        color: 'var(--text-secondary)',
                        background: 'var(--bg-app)',
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        maxHeight: 130,
                        overflowY: 'auto',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {metadata.description}
                    </div>
                  )}
                </div>
              </div>

              <div className="meta-table-wrap">
                <table className="meta-table">
                  <tbody>
                    <tr>
                      <th style={{ width: 170 }}>主标题 / 所有标题</th>
                      <td>{metadata.titles.join(' | ') || book.title}</td>
                    </tr>
                    <tr>
                      <th>出版商 (Publisher)</th>
                      <td>{metadata.publisher || '—'}</td>
                    </tr>
                    <tr>
                      <th>出版日期 / 修改日期</th>
                      <td>
                        出版：{metadata.publishedDate || metadata.date || '—'} · 修改：
                        {metadata.modifiedDate || '—'}
                      </td>
                    </tr>
                    <tr>
                      <th>唯一标识符 (UID)</th>
                      <td className="mono-code">
                        {metadata.uniqueIdentifier || '—'}
                        {metadata.identifiers.length > 0 && (
                          <div style={{ marginTop: 4 }}>
                            {metadata.identifiers.map((ident, idx) => (
                              <div key={idx}>
                                [{ident.scheme || ident.id || 'id'}] {ident.value}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <th>主题分类 (Subjects)</th>
                      <td>
                        {metadata.subjects.length > 0 ? metadata.subjects.join(' · ') : '—'}
                      </td>
                    </tr>
                    <tr>
                      <th>版权信息 (Rights)</th>
                      <td>{metadata.rights || '—'}</td>
                    </tr>
                    <tr>
                      <th>其他核心 DC</th>
                      <td>
                        语言：{metadata.languages.join(', ') || '—'} · 来源：
                        {metadata.source || '—'} · 类型：{metadata.type || '—'} · 格式：
                        {metadata.format || '—'} · 覆盖：{metadata.coverage || '—'} · 关联：
                        {metadata.relation || '—'}
                      </td>
                    </tr>
                    <tr>
                      <th>OPF 路径 & 目录统计</th>
                      <td>
                        <span className="mono-code">{metadata.opfPath}</span>
                        <div>
                          原生目录项：{toc.nativeItemCount} · 自动生成项：
                          {toc.generatedItemCount} · 总目录状态：{tocSourceLabel}
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <th>封包文件统计</th>
                      <td>
                        总文件 {metadata.fileStats.totalFiles} 个 · 压缩体积{' '}
                        {formatBytes(metadata.fileStats.compressedFileBytes)} · 解压体积{' '}
                        {formatBytes(metadata.fileStats.totalUncompressedBytes)}
                        <div style={{ marginTop: 4, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          XHTML: {metadata.fileStats.xhtmlCount} (
                          {formatBytes(metadata.fileStats.resourceBytesByCategory.html)}) · 图片:{' '}
                          {metadata.fileStats.imageCount} (
                          {formatBytes(metadata.fileStats.resourceBytesByCategory.images)}) · 样式:{' '}
                          {metadata.fileStats.cssCount} (
                          {formatBytes(metadata.fileStats.resourceBytesByCategory.styles)}) · 字体:{' '}
                          {metadata.fileStats.fontCount} (
                          {formatBytes(metadata.fileStats.resourceBytesByCategory.fonts)})
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <th>导入 / 最近打开</th>
                      <td>
                        导入：{formatDateTime(book.addedAt)} · 最近打开：
                        {formatDateTime(book.lastOpenedAt)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'dc' && (
            <div className="meta-table-wrap">
              <table className="meta-table">
                <thead>
                  <tr>
                    <th>标签 (tagName)</th>
                    <th>值 (value)</th>
                    <th>ID</th>
                    <th>语言 (lang)</th>
                    <th>原始属性 (attributes)</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDcTags.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        无匹配的 Dublin Core 字段
                      </td>
                    </tr>
                  ) : (
                    filteredDcTags.map((tag, idx) => (
                      <tr key={`${tag.tagName}-${idx}`}>
                        <td className="mono-code">{tag.tagName}</td>
                        <td>{tag.value}</td>
                        <td className="mono-code">{tag.id || '—'}</td>
                        <td>{tag.lang || '—'}</td>
                        <td className="mono-code">
                          {Object.keys(tag.attributes).length > 0
                            ? JSON.stringify(tag.attributes)
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'meta' && (
            <div className="meta-table-wrap">
              <table className="meta-table">
                <thead>
                  <tr>
                    <th>Property (EPUB 3)</th>
                    <th>Name (EPUB 2)</th>
                    <th>Refines</th>
                    <th>Content / Value</th>
                    <th>ID / Scheme / Lang</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMetaTags.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        无匹配的 &lt;meta&gt; 标签
                      </td>
                    </tr>
                  ) : (
                    filteredMetaTags.map((meta, idx) => (
                      <tr key={idx}>
                        <td className="mono-code">{meta.property || '—'}</td>
                        <td className="mono-code">{meta.name || '—'}</td>
                        <td className="mono-code">{meta.refines || '—'}</td>
                        <td>{meta.content || '—'}</td>
                        <td className="mono-code">
                          {[meta.id && `id=${meta.id}`, meta.scheme && `scheme=${meta.scheme}`, meta.lang && `lang=${meta.lang}`]
                            .filter(Boolean)
                            .join(', ') || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'manifest' && (
            <div className="meta-table-wrap">
              <table className="meta-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Href</th>
                    <th>Media-Type</th>
                    <th>Properties</th>
                    <th>大小</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredManifest.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        无匹配的 Manifest 资源
                      </td>
                    </tr>
                  ) : (
                    filteredManifest.map((item) => (
                      <tr key={item.id}>
                        <td className="mono-code">{item.id}</td>
                        <td className="mono-code">{item.href}</td>
                        <td className="mono-code">{item.mediaType}</td>
                        <td className="mono-code">
                          {item.properties.length > 0 ? item.properties.join(', ') : '—'}
                        </td>
                        <td>{formatBytes(item.sizeBytes)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'spine' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div>
                <h4 style={{ margin: '0 0 8px' }}>Spine 阅读顺序 ({metadata.spine.length})</h4>
                <div className="meta-table-wrap">
                  <table className="meta-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>idref</th>
                        <th>标题 / 路径</th>
                        <th>Media-Type</th>
                        <th>Linear</th>
                        <th>Properties</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metadata.spine.map((sp) => (
                        <tr key={`${sp.index}-${sp.idref}`}>
                          <td>{sp.index + 1}</td>
                          <td className="mono-code">{sp.idref}</td>
                          <td>
                            {sp.title && <div style={{ fontWeight: 600 }}>{sp.title}</div>}
                            <div className="mono-code" style={{ color: 'var(--text-muted)' }}>
                              {sp.href}
                            </div>
                          </td>
                          <td className="mono-code">{sp.mediaType}</td>
                          <td>{sp.linear ? '是' : '否'}</td>
                          <td className="mono-code">
                            {sp.properties.length > 0 ? sp.properties.join(', ') : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {metadata.landmarks.length > 0 && (
                <div>
                  <h4 style={{ margin: '0 0 8px' }}>Landmarks 地标 ({metadata.landmarks.length})</h4>
                  <div className="meta-table-wrap">
                    <table className="meta-table">
                      <thead>
                        <tr>
                          <th>类型 (type)</th>
                          <th>名称 (label)</th>
                          <th>路径 (href)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {metadata.landmarks.map((lm, i) => (
                          <tr key={i}>
                            <td className="mono-code">{lm.type}</td>
                            <td>{lm.label}</td>
                            <td className="mono-code">{lm.href}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {metadata.guide.length > 0 && (
                <div>
                  <h4 style={{ margin: '0 0 8px' }}>Guide 引导 ({metadata.guide.length})</h4>
                  <div className="meta-table-wrap">
                    <table className="meta-table">
                      <thead>
                        <tr>
                          <th>类型 (type)</th>
                          <th>标题 (title)</th>
                          <th>路径 (href)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {metadata.guide.map((g, i) => (
                          <tr key={i}>
                            <td className="mono-code">{g.type}</td>
                            <td>{g.title || '—'}</td>
                            <td className="mono-code">{g.href}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
