import JSZip from 'jszip';

export type SampleEpubVariant = 'standard' | 'no-toc' | 'partial-toc';

export interface SampleEpubOptions {
  variant?: SampleEpubVariant;
  title?: string;
  author?: string;
}

function buildCoverSvg(title: string, subtitle: string, accent: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1b263b"/>
      <stop offset="55%" stop-color="#273b59"/>
      <stop offset="100%" stop-color="${accent}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="840" fill="url(#bg)"/>
  <rect x="36" y="36" width="528" height="768" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2" rx="12"/>
  <circle cx="300" cy="270" r="95" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
  <circle cx="300" cy="270" r="62" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.55)" stroke-width="1.5"/>
  <path d="M250 270 Q300 210 350 270 Q300 330 250 270 Z" fill="rgba(255,255,255,0.22)"/>
  <text x="300" y="470" text-anchor="middle" font-family="serif" font-size="38" font-weight="bold" fill="#f8fafc">${escapeXml(title)}</text>
  <text x="300" y="522" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#cbd5e1">${escapeXml(subtitle)}</text>
  <text x="300" y="742" text-anchor="middle" font-family="sans-serif" font-size="14" letter-spacing="3" fill="#94a3b8">INK &amp; STARLIGHT PRESS</text>
</svg>`;
}

function buildDiagramSvg(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="520" height="200" viewBox="0 0 520 200">
  <rect width="520" height="200" rx="12" fill="#f1f5f9" stroke="#cbd5e1"/>
  <circle cx="110" cy="100" r="44" fill="#dbeafe" stroke="#3b82f6" stroke-width="2"/>
  <text x="110" y="105" text-anchor="middle" font-size="14" fill="#1e3a8a">EPUB ZIP</text>
  <line x1="160" y1="100" x2="215" y2="100" stroke="#64748b" stroke-width="2"/>
  <rect x="220" y="62" width="100" height="76" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
  <text x="270" y="105" text-anchor="middle" font-size="14" fill="#92400e">OPF / TOC</text>
  <line x1="325" y1="100" x2="375" y2="100" stroke="#64748b" stroke-width="2"/>
  <rect x="380" y="62" width="105" height="76" rx="8" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="432" y="105" text-anchor="middle" font-size="14" fill="#166534">沉浸阅读</text>
</svg>`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapXhtml(title: string, bodyContent: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="../styles/book.css" />
</head>
<body>
${bodyContent}
</body>
</html>`;
}

export async function createSampleEpubBytes(
  options: SampleEpubOptions = {},
): Promise<Uint8Array> {
  const variant = options.variant ?? 'standard';
  const isNoToc = variant === 'no-toc';
  const isPartialToc = variant === 'partial-toc';

  const defaultTitle = isNoToc
    ? '无目录手稿：失落的排版'
    : isPartialToc
      ? '残卷目录测试集'
      : '墨韵星海录 · Chronicles of Starlight';
  const bookTitle = options.title ?? defaultTitle;
  const author = options.author ?? (isNoToc ? '沈墨言 · Lin Shu' : '林清晏 · Clara Lin');

  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  zip.file(
    'OEBPS/styles/book.css',
    `body { line-height: 1.8; }
.epub-quote { border-left: 3px solid #6366f1; padding: 0.4em 1em; margin: 1em 0; opacity: 0.9; font-style: italic; }
.diagram-box { text-align: center; margin: 1.5em 0; }
.diagram-box img { max-width: 100%; height: auto; border-radius: 8px; }
.bilingual-en { opacity: 0.82; font-size: 0.95em; }`,
  );

  const coverSvg = buildCoverSvg(
    bookTitle,
    isNoToc ? 'Auto-TOC Generation Edition' : 'Bilingual Interactive EPUB Demo',
    isNoToc ? '#7c3aed' : '#0f766e',
  );
  zip.file('OEBPS/images/cover.svg', coverSvg);
  zip.file('OEBPS/images/diagram.svg', buildDiagramSvg());

  // Chapters
  const ch1 = wrapXhtml(
    isNoToc ? '序章：没有目录的古卷' : '第一章 纸页与星光',
    `<section epub:type="chapter">
  <h1>${isNoToc ? '序章：没有目录的古卷' : '第一章 纸页与星光'}</h1>
  <p>在数字阅读的世界里，一本结构清晰的电子书如同一座安静的图书馆。无论是清晨的纸白主题，还是深夜的护眼柔光，良好的排版总能让思想缓缓沉淀。</p>
  <p class="bilingual-en">In the quiet architecture of digital reading, typography acts as an invisible bridge between the author's voice and the reader's reflection.</p>
  <h2>1.1 光影与墨迹</h2>
  <p>你可以尝试选中任意一段文字，为它添加不同颜色的高亮划线，或者记下此刻的灵感批注。每一条笔记都会保存在本地，随时可导出为 Markdown。</p>
  <div class="epub-quote">“书籍是人类进步的阶梯，而批注则是思维留下的脚印。” — Reading is a conversation across time.</div>
  <div class="diagram-box"><img src="../images/diagram.svg" alt="EPUB 结构示意图" /></div>
</section>`,
  );

  const ch2 = wrapXhtml(
    isNoToc ? '第二章 排版与呼吸感' : '第二章 流式排版与阅读节奏',
    `<section epub:type="chapter">
  <h1>${isNoToc ? '第二章 排版与呼吸感' : '第二章 流式排版与阅读节奏'}</h1>
  <p>优秀的阅读器应当兼顾长文沉浸滚动与仿真翻页体验。调整行距、字号与版心宽度，让每一页都拥有恰到好处的留白。</p>
  <p class="bilingual-en">Generous margins and balanced line height allow the eye to glide smoothly from line to line without fatigue.</p>
  <div role="heading" aria-level="2">2.1 多维目录与结构解析</div>
  <p>EPUB 3 标准通过 nav 文档描述目录树，而早期 EPUB 2 书籍则依赖 toc.ncx。当两者都缺失时，自动解析正文中的标题层级尤为重要。</p>
  <h3>2.1.1 锚点定位机制</h3>
  <p>即使原书正文中的标题没有预设 id 属性，加载器也会注入确定性锚点，确保点击目录时精准跳转到对应的段落标题。</p>
</section>`,
  );

  const ch3 = wrapXhtml(
    '第三章 知识网络与笔记沉淀',
    `<section epub:type="chapter">
  <div epub:type="title">第三章 知识网络与笔记沉淀</div>
  <p>阅读的价值不仅在于读过多少页，更在于留下了多少可检索、可回顾的思考切片。通过书签与阅读时长记录，每一次翻开都有迹可循。</p>
  <p class="bilingual-en">Highlights, margin notes, and reading timelines transform fleeting impressions into durable personal knowledge.</p>
  <h2>3.1 跨章节全文检索</h2>
  <p>试试在右上角的搜索框中输入“星光”或“typography”，即可瞬间定位全书所有章节中的匹配段落。</p>
</section>`,
  );

  const ch4 = wrapXhtml(
    '第四章 尾声与致谢',
    `<div>
  <p>这是一段没有使用 h1-h6 标签的正文章节，用于验证当正文中缺少显式标题标签时，系统会自动回退到 &lt;title&gt; 标签生成目录项。</p>
  <p class="bilingual-en">When a spine document contains no explicit heading tags, the parser cleanly falls back to the document title or filename.</p>
</div>`,
  );

  zip.file('OEBPS/text/ch1.xhtml', ch1);
  zip.file('OEBPS/text/ch2.xhtml', ch2);
  zip.file('OEBPS/text/ch3.xhtml', ch3);
  zip.file('OEBPS/text/ch4.xhtml', ch4);

  if (!isNoToc) {
    const navItems = isPartialToc
      ? `      <li><a href="text/ch1.xhtml">第一章 纸页与星光</a></li>
      <li><a href="text/ch2.xhtml">第二章 流式排版与阅读节奏</a></li>`
      : `      <li>
        <a href="text/ch1.xhtml">第一章 纸页与星光</a>
        <ol>
          <li><a href="text/ch1.xhtml">1.1 光影与墨迹</a></li>
        </ol>
      </li>
      <li>
        <a href="text/ch2.xhtml">第二章 流式排版与阅读节奏</a>
        <ol>
          <li><a href="text/ch2.xhtml">2.1 多维目录与结构解析</a></li>
        </ol>
      </li>
      <li><a href="text/ch3.xhtml">第三章 知识网络与笔记沉淀</a></li>
      <li><a href="text/ch4.xhtml">第四章 尾声与致谢</a></li>`;

    zip.file(
      'OEBPS/nav.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN">
<head><meta charset="utf-8" /><title>目录</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>目录</h1>
    <ol>
${navItems}
    </ol>
  </nav>
  <nav epub:type="landmarks">
    <ol>
      <li><a epub:type="cover" href="images/cover.svg">封面</a></li>
      <li><a epub:type="bodymatter" href="text/ch1.xhtml">正文开始</a></li>
    </ol>
  </nav>
</body>
</html>`,
    );

    if (!isPartialToc) {
      zip.file(
        'OEBPS/toc.ncx',
        `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:uuid:ink-starlight-001"/>
    <meta name="dtb:depth" content="2"/>
  </head>
  <docTitle><text>${escapeXml(bookTitle)}</text></docTitle>
  <navMap>
    <navPoint id="np-1" playOrder="1"><navLabel><text>第一章 纸页与星光</text></navLabel><content src="text/ch1.xhtml"/></navPoint>
    <navPoint id="np-2" playOrder="2"><navLabel><text>第二章 流式排版与阅读节奏</text></navLabel><content src="text/ch2.xhtml"/></navPoint>
    <navPoint id="np-3" playOrder="3"><navLabel><text>第三章 知识网络与笔记沉淀</text></navLabel><content src="text/ch3.xhtml"/></navPoint>
    <navPoint id="np-4" playOrder="4"><navLabel><text>第四章 尾声与致谢</text></navLabel><content src="text/ch4.xhtml"/></navPoint>
  </navMap>
</ncx>`,
      );
    }
  }

  const navManifest = isNoToc
    ? ''
    : `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>\n` +
      (isPartialToc
        ? ''
        : `    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>\n`);

  const spineTocAttr = !isNoToc && !isPartialToc ? ' toc="ncx"' : '';

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="zh-CN">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:identifier id="bookid">urn:uuid:ink-starlight-${variant}</dc:identifier>
    <dc:title id="main-title">${escapeXml(bookTitle)}</dc:title>
    <dc:creator id="creator-1">${escapeXml(author)}</dc:creator>
    <meta refines="#creator-1" property="role" scheme="marc:relators">aut</meta>
    <meta refines="#creator-1" property="file-as">Lin, Clara</meta>
    <dc:contributor id="contrib-1">墨韵编辑部</dc:contributor>
    <meta refines="#contrib-1" property="role" scheme="marc:relators">edt</meta>
    <dc:language>zh-CN</dc:language>
    <dc:language>en</dc:language>
    <dc:publisher>Ink &amp; Starlight Press</dc:publisher>
    <dc:date>2026-06-15</dc:date>
    <dc:subject>文学</dc:subject>
    <dc:subject>数字阅读</dc:subject>
    <dc:description>${
      isNoToc
        ? '一本故意省略了原生目录文件的示例 EPUB，用于演示自动解析标题与补齐目录树功能。'
        : '一本包含完整 EPUB 3 元数据、双语正文、矢量插图与层级目录的示例电子书。'
    }</dc:description>
    <dc:rights>CC BY-NC-SA 4.0</dc:rights>
    <meta property="dcterms:modified">2026-11-29T12:00:00Z</meta>
    <meta property="schema:accessMode">textual</meta>
    <meta name="cover" content="cover-img"/>
    <meta name="generator" content="epub-reader-sample-generator"/>
  </metadata>
  <manifest>
${navManifest}    <item id="cover-img" href="images/cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="diagram-img" href="images/diagram.svg" media-type="image/svg+xml"/>
    <item id="css-main" href="styles/book.css" media-type="text/css"/>
    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="text/ch3.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch4" href="text/ch4.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine${spineTocAttr}>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
    <itemref idref="ch4"/>
  </spine>
  <guide>
    <reference type="cover" title="封面" href="images/cover.svg"/>
    <reference type="text" title="正文" href="text/ch1.xhtml"/>
  </guide>
</package>`,
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function createSampleEpub(
  options: SampleEpubOptions = {},
): Promise<Blob> {
  const bytes = await createSampleEpubBytes(options);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: 'application/epub+zip' });
}
