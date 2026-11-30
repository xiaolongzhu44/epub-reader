import { chromium } from 'playwright';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR || path.join(PROJECT_ROOT, 'tests', 'e2e', 'screenshots');
const FIXTURES_DIR = path.join(PROJECT_ROOT, 'tests', 'e2e', 'fixtures');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PREVIEW_PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

async function buildNativeTocEpub() {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    'OEBPS/styles/book.css',
    `body { line-height: 1.85; }
.lead { font-size: 1.05em; opacity: 0.9; }`
  );

  zip.file(
    'OEBPS/images/cover.svg',
    `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="480" height="680" viewBox="0 0 480 680">
  <rect width="480" height="680" fill="#1e293b"/>
  <rect x="28" y="28" width="424" height="624" rx="12" fill="none" stroke="#94a3b8" stroke-width="2"/>
  <text x="240" y="280" text-anchor="middle" font-size="34" fill="#f8fafc" font-family="serif">星海排版志</text>
  <text x="240" y="330" text-anchor="middle" font-size="16" fill="#cbd5e1" font-family="sans-serif">EPUB 3 Native TOC Edition</text>
</svg>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid-native">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid-native">urn:uuid:e2e-native-toc-001</dc:identifier>
    <dc:title id="main-title">星海排版志（原生目录版）</dc:title>
    <dc:creator id="creator-1">林清晏</dc:creator>
    <dc:publisher>墨韵数字出版社</dc:publisher>
    <dc:language>zh-CN</dc:language>
    <dc:date>2026-06-15</dc:date>
    <dc:subject>数字排版</dc:subject>
    <dc:subject>EPUB 3 标准</dc:subject>
    <dc:rights>CC BY-NC-SA 4.0</dc:rights>
    <dc:description>一部用于端到端验证 EPUB 3 原生目录、完整元数据、划线笔记与持久化导出的测试典籍。</dc:description>
    <meta property="dcterms:modified">2026-11-29T12:00:00Z</meta>
    <meta property="belongs-to-collection" id="col-1">墨韵典藏系列</meta>
    <meta refines="#col-1" property="collection-type">series</meta>
    <meta refines="#creator-1" property="role" scheme="marc:relators">aut</meta>
    <meta name="generator" content="E2E-Verifier-Builder 1.0"/>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="css" href="styles/book.css" media-type="text/css"/>
    <item id="cover-img" href="images/cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>`
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN">
<head><meta charset="utf-8"/><title>目录</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>目录</h1>
    <ol>
      <li><a href="text/ch1.xhtml">第一章：墨水与星光</a></li>
      <li><a href="text/ch2.xhtml">第二章：跨越页面的记忆</a></li>
    </ol>
  </nav>
  <nav epub:type="landmarks">
    <ol>
      <li><a epub:type="bodymatter" href="text/ch1.xhtml">正文开始</a></li>
    </ol>
  </nav>
</body>
</html>`
  );

  zip.file(
    'OEBPS/text/ch1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head>
  <meta charset="utf-8"/>
  <title>第一章：墨水与星光</title>
  <link rel="stylesheet" type="text/css" href="../styles/book.css"/>
</head>
<body>
  <h1>第一章：墨水与星光</h1>
  <p id="target-paragraph" class="lead">优秀的电子书阅读器应当忠实还原文字的呼吸感，同时将读者的批注、书签与阅读轨迹长久留存。</p>
  <p>在现代浏览器的 IndexedDB 沙盒中，二进制书卷与结构化元数据得以安静栖息，即便刷新页面也不会遗失任何思考。</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/text/ch2.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head>
  <meta charset="utf-8"/>
  <title>第二章：跨越页面的记忆</title>
  <link rel="stylesheet" type="text/css" href="../styles/book.css"/>
</head>
<body>
  <h1>第二章：跨越页面的记忆</h1>
  <p>当每一处划线与随笔都可以导出为清晰的 Markdown 与 JSON 文档，阅读便真正成为了可复用的知识资产。</p>
</body>
</html>`
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}

async function buildNoTocEpub() {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    'OEBPS/images/cover.svg',
    `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="480" height="680" viewBox="0 0 480 680">
  <rect width="480" height="680" fill="#4c1d95"/>
  <rect x="28" y="28" width="424" height="624" rx="12" fill="none" stroke="#c4b5fd" stroke-width="2"/>
  <text x="240" y="280" text-anchor="middle" font-size="32" fill="#f5f3ff" font-family="serif">无目录手稿</text>
  <text x="240" y="330" text-anchor="middle" font-size="16" fill="#ddd6fe" font-family="sans-serif">Missing NCX &amp; NAV Test</text>
</svg>`
  );

  // Deliberately NO toc.ncx and NO nav.xhtml
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid-notoc">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid-notoc">urn:uuid:e2e-no-toc-002</dc:identifier>
    <dc:title>无目录手稿（自动补齐测试）</dc:title>
    <dc:creator>沈墨言</dc:creator>
    <dc:publisher>测试工坊</dc:publisher>
    <dc:language>zh-CN</dc:language>
    <dc:description>此 EPUB 故意移除了 NCX 与 NAV 文件，用于测试自动提取章节标题并补齐目录树的能力。</dc:description>
    <meta property="dcterms:modified">2026-11-29T12:05:00Z</meta>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="cover-img" href="images/cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="s1" href="text/part1.xhtml" media-type="application/xhtml+xml"/>
    <item id="s2" href="text/part2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="s1"/>
    <itemref idref="s2"/>
  </spine>
</package>`
  );

  zip.file(
    'OEBPS/text/part1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head><meta charset="utf-8"/><title>卷一：失落的目录</title></head>
<body>
  <h1>卷一：失落的目录</h1>
  <p>本书没有提供 toc.ncx，也没有提供 EPUB 3 nav 文档。</p>
  <h2>1.1 标题嗅探机制</h2>
  <p>解析器会自动扫描 Spine 中的每个文档，提取 h1-h6 与语义标题，注入唯一锚点。</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/text/part2.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head><meta charset="utf-8"/><title>卷二：重塑的导航</title></head>
<body>
  <h1>卷二：重塑的导航</h1>
  <p>当你看到这一段文字时，说明自动生成的目录已成功完成章节跳转。</p>
</body>
</html>`
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

async function main() {
  await fs.mkdir(FIXTURES_DIR, { recursive: true });
  await fs.mkdir(SCREENSHOT_DIR, { recursive: true });

  const nativeEpubPath = path.join(FIXTURES_DIR, 'native-toc-book.epub');
  const noTocEpubPath = path.join(FIXTURES_DIR, 'no-toc-book.epub');
  await fs.writeFile(nativeEpubPath, await buildNativeTocEpub());
  await fs.writeFile(noTocEpubPath, await buildNoTocEpub());

  // Start vite preview server
  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort'],
    {
      cwd: PROJECT_ROOT,
      stdio: 'pipe',
      shell: process.platform === 'win32',
    }
  );

  let browser;
  const pageErrors = [];
  const consoleErrors = [];

  try {
    await waitForServer(BASE_URL);
    console.log('1. Vite preview server ready at', BASE_URL);

    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    const failedResponses = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    // 2. Import both native-TOC and no-TOC EPUB files
    const fileInput = page.locator('[data-testid="epub-file-input"]');
    await fileInput.setInputFiles([nativeEpubPath, noTocEpubPath]);

    await page.locator('[data-testid="books-grid"]').waitFor({ state: 'visible' });
    const cards = page.locator('[data-testid^="book-card-"]');
    await cards.nth(1).waitFor({ state: 'visible' });
    const cardCount = await cards.count();
    assert.equal(cardCount, 2, `Expected 2 imported books, got ${cardCount}`);

    // Verify auto-completed TOC badge appears ONLY on the no-TOC card
    const noTocCard = cards.filter({ hasText: '无目录手稿（自动补齐测试）' });
    const nativeCard = cards.filter({ hasText: '星海排版志（原生目录版）' });
    await noTocCard.waitFor({ state: 'visible' });
    await nativeCard.waitFor({ state: 'visible' });
    assert.equal(
      await noTocCard.locator('text=已自动补齐目录').count(),
      1,
      'No-TOC book card should display 已自动补齐目录 badge'
    );
    assert.equal(
      await nativeCard.locator('text=已自动补齐目录').count(),
      0,
      'Native-TOC book card should NOT display 已自动补齐目录 badge'
    );
    console.log('2. Imported native-TOC and no-TOC EPUBs verified on Bookshelf');

    // 3. Verify Book Info / Full Metadata Inspector
    await nativeCard.locator('[data-testid^="inspect-book-btn-"]').click();
    const modal = page.locator('[data-testid="metadata-modal"]');
    await modal.waitFor({ state: 'visible' });

    // Check Overview fields
    const modalTextOverview = await modal.innerText();
    assert(modalTextOverview.includes('星海排版志（原生目录版）'), 'Missing title in overview');
    assert(modalTextOverview.includes('墨韵数字出版社'), 'Missing publisher in overview');
    assert(modalTextOverview.includes('urn:uuid:e2e-native-toc-001'), 'Missing UID in overview');
    assert(modalTextOverview.includes('EPUB 3 Navigation'), 'Missing TOC source in overview');

    // Check Dublin Core tab
    await modal.getByRole('tab', { name: /Dublin Core/ }).click();
    const dcText = await modal.innerText();
    assert(dcText.includes('dc:title'), 'Missing dc:title');
    assert(dcText.includes('dc:creator'), 'Missing dc:creator');
    assert(dcText.includes('dc:publisher'), 'Missing dc:publisher');
    assert(dcText.includes('dc:subject'), 'Missing dc:subject');
    assert(dcText.includes('dc:rights'), 'Missing dc:rights');

    // Check Extended Meta tab
    await modal.getByRole('tab', { name: /扩展 Meta/ }).click();
    const metaText = await modal.innerText();
    assert(metaText.includes('dcterms:modified'), 'Missing dcterms:modified');
    assert(metaText.includes('belongs-to-collection'), 'Missing belongs-to-collection');
    assert(metaText.includes('generator'), 'Missing meta generator');

    // Capture full-window screenshot of Full EPUB Metadata view (on Extended Meta tab or Overview - let's capture Extended Meta + also check Manifest & Spine)
    const metadataShotPath = path.join(SCREENSHOT_DIR, 'full-metadata-inspector.png');
    await page.screenshot({ path: metadataShotPath, fullPage: false });

    // Check Manifest tab
    await modal.getByRole('tab', { name: /Manifest 清单/ }).click();
    const manifestText = await modal.innerText();
    assert(manifestText.includes('nav.xhtml'), 'Missing nav.xhtml in manifest');
    assert(manifestText.includes('text/ch1.xhtml'), 'Missing ch1.xhtml in manifest');

    // Check Spine tab
    await modal.getByRole('tab', { name: /Spine/ }).click();
    const spineText = await modal.innerText();
    assert(spineText.includes('ch1') && spineText.includes('ch2'), 'Missing spine entries');
    assert(spineText.includes('正文开始'), 'Missing landmark label');

    await modal.getByRole('button', { name: '关闭元数据弹窗' }).click();
    await modal.waitFor({ state: 'hidden' });
    console.log('3. Full Metadata Inspector verified across all 5 tabs');

    // 4. Open no-TOC book, verify auto-generated TOC drawer + chapter navigation
    await noTocCard.locator('[data-testid^="open-book-btn-"]').click();
    await page.locator('[data-testid="reader-view"]').waitFor({ state: 'visible' });
    await page.locator('[data-testid="epub-chapter-content"]').waitFor({ state: 'visible' });

    await page.locator('[data-testid="toggle-toc-btn"]').click();
    const tocDrawer = page.locator('[data-testid="toc-drawer"]');
    await tocDrawer.waitFor({ state: 'visible' });
    await tocDrawer.locator('[data-testid="toc-auto-banner"]').waitFor({ state: 'visible' });
    const tocText = await tocDrawer.innerText();
    assert(tocText.includes('已自动补齐目录'), 'Missing auto-TOC banner');
    assert(tocText.includes('卷一：失落的目录'), 'Missing auto-generated chapter 1');
    assert(tocText.includes('1.1 标题嗅探机制'), 'Missing auto-generated h2 subitem');
    assert(tocText.includes('卷二：重塑的导航'), 'Missing auto-generated chapter 2');

    // Capture screenshot of Reader with auto-generated TOC drawer
    const readerTocShotPath = path.join(SCREENSHOT_DIR, 'reader-auto-toc.png');
    await page.screenshot({ path: readerTocShotPath, fullPage: false });

    // Click chapter 2 in auto-generated TOC and verify content updates
    await tocDrawer.getByRole('button', { name: /卷二：重塑的导航/ }).click();
    await page
      .locator('[data-testid="epub-chapter-content"]')
      .getByText('自动生成的目录已成功完成章节跳转')
      .waitFor({ state: 'visible' });

    // Wait 1.5s so reading timer records >= 1s session
    await page.waitForTimeout(1500);
    await page.locator('[data-testid="back-to-bookshelf-btn"]').click();
    await page.locator('[data-testid="books-grid"]').waitFor({ state: 'visible' });
    console.log('4. No-TOC auto-generated TOC & chapter navigation verified');

    // 5. Open native-TOC book, add bookmark, create text highlight + note, export, reload & verify persistence
    await nativeCard.locator('[data-testid^="open-book-btn-"]').click();
    await page.locator('[data-testid="reader-view"]').waitFor({ state: 'visible' });
    await page
      .locator('[data-testid="epub-chapter-content"]')
      .getByText('优秀的电子书阅读器应当忠实还原文字的呼吸感')
      .waitFor({ state: 'visible' });

    // Add bookmark
    await page.locator('[data-testid="toggle-bookmarks-btn"]').click();
    const bmPanel = page.locator('[data-testid="bookmarks-panel"]');
    await bmPanel.waitFor({ state: 'visible' });
    await bmPanel.locator('[data-testid="bookmark-label-input"]').fill('重要书签-第一章');
    await bmPanel.locator('[data-testid="bookmark-save-btn"]').click();
    await bmPanel.getByText('重要书签-第一章').waitFor({ state: 'visible' });
    await bmPanel.getByRole('button', { name: '关闭书签面板' }).click();

    // Select text inside chapter content to trigger HighlightToolbar
    await page.evaluate(() => {
      const p = document.querySelector('[data-testid="epub-chapter-content"] #target-paragraph');
      if (!p || !p.firstChild) throw new Error('Target paragraph not found');
      const range = document.createRange();
      const textNode = p.firstChild;
      range.setStart(textNode, 0);
      range.setEnd(textNode, 21);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const contentEl = document.querySelector('[data-testid="epub-chapter-content"]');
      contentEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    const hlToolbar = page.locator('[data-testid="highlight-toolbar"]');
    await hlToolbar.waitFor({ state: 'visible' });
    await hlToolbar.locator('[data-testid="highlight-add-note-btn"]').click();
    await hlToolbar.locator('[data-testid="highlight-note-input"]').fill('这是一条持久化验证笔记');
    await hlToolbar.locator('[data-testid="highlight-note-save-btn"]').click();

    // Verify inline <mark> highlight rendered in chapter
    const inlineMark = page.locator('[data-testid="epub-chapter-content"] mark.epub-highlight');
    await inlineMark.first().waitFor({ state: 'visible' });

    // Open Notes panel
    await page.locator('[data-testid="toggle-notes-btn"]').click();
    const notesPanel = page.locator('[data-testid="notes-panel"]');
    await notesPanel.waitFor({ state: 'visible' });
    await notesPanel.getByText('这是一条持久化验证笔记').waitFor({ state: 'visible' });

    // Wait >= 1.5s for reading session timer
    await page.waitForTimeout(1600);

    // Capture screenshot of Reader with inline highlight + Notes & Highlights panel open
    const readerNotesShotPath = path.join(SCREENSHOT_DIR, 'reader-notes-highlights.png');
    await page.screenshot({ path: readerNotesShotPath, fullPage: false });

    // Verify Markdown and JSON export downloads
    const [mdDownload] = await Promise.all([
      page.waitForEvent('download'),
      notesPanel.locator('[data-testid="export-markdown-btn"]').click(),
    ]);
    const mdPath = await mdDownload.path();
    const mdContent = await fs.readFile(mdPath, 'utf8');
    assert(mdContent.includes('星海排版志'), 'Exported Markdown missing book title');
    assert(mdContent.includes('这是一条持久化验证笔记'), 'Exported Markdown missing note text');
    assert(mdContent.includes('重要书签-第一章'), 'Exported Markdown missing bookmark');

    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      notesPanel.locator('[data-testid="export-json-btn"]').click(),
    ]);
    const jsonPath = await jsonDownload.path();
    const jsonParsed = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
    assert.equal(jsonParsed.book?.title, '星海排版志（原生目录版）');
    assert(
      jsonParsed.notes?.some((n) => n.noteText === '这是一条持久化验证笔记'),
      'Exported JSON missing note'
    );
    assert(
      jsonParsed.bookmarks?.some((b) => b.label === '重要书签-第一章'),
      'Exported JSON missing bookmark'
    );
    console.log('5. Bookmarks, text highlight + note, and MD/JSON export verified');

    // Close notes drawer then return to bookshelf to flush reading session
    await notesPanel.getByRole('button', { name: '关闭笔记面板' }).click();
    await page.locator('[data-testid="back-to-bookshelf-btn"]').click();
    await page.locator('[data-testid="books-grid"]').waitFor({ state: 'visible' });

    // 6. Reload page to verify IndexedDB persistence
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-testid="books-grid"]').waitFor({ state: 'visible' });
    assert.equal(
      await page.locator('[data-testid^="book-card-"]').count(),
      2,
      'Books should persist after page reload'
    );

    // Capture Bookshelf screenshot after reload
    const bookshelfShotPath = path.join(SCREENSHOT_DIR, 'bookshelf-after-reload.png');
    await page.screenshot({ path: bookshelfShotPath, fullPage: false });

    // Check Reading Records tab after reload
    await page.locator('[data-testid="tab-reading-records"]').click();
    const recordsView = page.locator('[data-testid="reading-records-view"]');
    await recordsView.waitFor({ state: 'visible' });
    const sessionItems = recordsView.locator('[data-testid^="session-item-"]');
    const sessionCount = await sessionItems.count();
    assert(sessionCount >= 2, `Expected >= 2 persisted reading sessions, got ${sessionCount}`);

    // Capture Reading Records screenshot
    const recordsShotPath = path.join(SCREENSHOT_DIR, 'reading-records-timeline.png');
    await page.screenshot({ path: recordsShotPath, fullPage: false });

    // Resume native-TOC book from Reading Records and confirm highlight + bookmark + note persisted
    await sessionItems
      .filter({ hasText: '星海排版志（原生目录版）' })
      .first()
      .getByRole('button', { name: /继续阅读/ })
      .click();
    await page.locator('[data-testid="reader-view"]').waitFor({ state: 'visible' });
    await page
      .locator('[data-testid="epub-chapter-content"] mark.epub-highlight')
      .first()
      .waitFor({ state: 'visible' });

    await page.locator('[data-testid="toggle-bookmarks-btn"]').click();
    await page.locator('[data-testid="bookmarks-panel"]').getByText('重要书签-第一章').waitFor({
      state: 'visible',
    });
    await page.locator('[data-testid="bookmarks-panel"]').getByRole('button', { name: '关闭书签面板' }).click();

    await page.locator('[data-testid="toggle-notes-btn"]').click();
    await page.locator('[data-testid="notes-panel"]').getByText('这是一条持久化验证笔记').waitFor({
      state: 'visible',
    });
    console.log('6. IndexedDB persistence across reload (books, sessions, bookmarks, highlights, notes) verified');

    console.log('HTTP >=400 responses:', failedResponses);
    const nonFavicon400s = failedResponses.filter((u) => !u.endsWith('/favicon.ico'));
    assert.equal(pageErrors.length, 0, `Page errors occurred: ${pageErrors.join('; ')}`);
    assert.equal(
      nonFavicon400s.length,
      0,
      `Unexpected HTTP >=400 responses: ${nonFavicon400s.join('; ')}`
    );
    const nonFaviconConsoleErrors = consoleErrors.filter(
      (txt) =>
        !(
          txt.includes('status of 404') &&
          failedResponses.every((u) => u.endsWith('/favicon.ico'))
        )
    );
    assert.equal(
      nonFaviconConsoleErrors.length,
      0,
      `Console errors occurred: ${nonFaviconConsoleErrors.join('; ')}`
    );

    console.log('ALL E2E CHECKS PASSED!');
    console.log('Screenshots:', {
      bookshelfShotPath,
      recordsShotPath,
      readerTocShotPath,
      readerNotesShotPath,
      metadataShotPath,
    });
  } finally {
    if (browser) await browser.close();
    serverProc.kill();
  }
}

main().catch((err) => {
  console.error('E2E VERIFICATION FAILED:', err);
  process.exit(1);
});
