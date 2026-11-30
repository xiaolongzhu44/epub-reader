import { _electron as electron, chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const UNPACKED_EXE = path.join(PROJECT_ROOT, 'release', 'win-unpacked', 'EPUB Reader.exe');
const PORTABLE_EXE = path.join(PROJECT_ROOT, 'release', 'EPUB-Reader-0.1.0-portable.exe');
const NATIVE_EPUB = path.join(PROJECT_ROOT, 'tests', 'e2e', 'fixtures', 'native-toc-book.epub');
const NO_TOC_EPUB = path.join(PROJECT_ROOT, 'tests', 'e2e', 'fixtures', 'no-toc-book.epub');
const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR || path.join(PROJECT_ROOT, 'tests', 'e2e', 'screenshots');

async function verifyArtifacts() {
  const portableStat = await fs.stat(PORTABLE_EXE);
  const unpackedStat = await fs.stat(UNPACKED_EXE);
  assert(portableStat.isFile() && portableStat.size > 10_000_000, 'Portable .exe missing or too small');
  assert(unpackedStat.isFile() && unpackedStat.size > 10_000_000, 'Unpacked .exe missing or too small');
  console.log(
    `1. Verified artifacts: portable=${portableStat.size} bytes, unpacked=${unpackedStat.size} bytes`
  );
}

async function attachErrorCollectors(page, label) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => pageErrors.push(`[${label}] ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[${label}] ${msg.text()}`);
    }
  });
  return { pageErrors, consoleErrors };
}

async function verifyUnpackedElectronLifecycle() {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'epub-electron-verify-'));
  const userDataDir = path.join(tempRoot, 'userData');
  const downloadDir = path.join(tempRoot, 'downloads');
  await fs.mkdir(userDataDir, { recursive: true });
  await fs.mkdir(downloadDir, { recursive: true });

  const env = {
    ...process.env,
    EPUB_READER_USER_DATA: userDataDir,
    EPUB_READER_DOWNLOAD_DIR: downloadDir,
    EPUB_READER_ALLOW_MULTI_INSTANCE: '1',
  };

  let app1;
  let app2;
  try {
    // Launch 1: pass native-toc-book.epub via CLI arg
    app1 = await electron.launch({
      executablePath: UNPACKED_EXE,
      args: [NATIVE_EPUB],
      env,
    });

    const page1 = await app1.firstWindow();
    const errs1 = await attachErrorCollectors(page1, 'electron-run1');
    await page1.waitForLoadState('domcontentloaded');

    const title1 = await page1.title();
    const url1 = page1.url();
    assert(url1.startsWith('file://'), `Expected file:// URL in Electron, got ${url1}`);
    assert(title1.includes('EPUB'), `Unexpected window title: ${title1}`);

    // Wait for CLI-passed EPUB to auto-import
    await page1.locator('[data-testid="books-grid"]').waitFor({ state: 'visible', timeout: 15000 });
    const nativeCard = page1
      .locator('[data-testid^="book-card-"]')
      .filter({ hasText: '星海排版志（原生目录版）' });
    await nativeCard.waitFor({ state: 'visible', timeout: 15000 });
    console.log('2. Unpacked Electron launched over file:// and auto-imported CLI .epub');

    // Also import no-toc-book.epub
    await page1.locator('[data-testid="epub-file-input"]').setInputFiles(NO_TOC_EPUB);
    const noTocCard = page1
      .locator('[data-testid^="book-card-"]')
      .filter({ hasText: '无目录手稿（自动补齐测试）' });
    await noTocCard.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await noTocCard.locator('text=已自动补齐目录').count(), 1);

    // Open native book, add bookmark, highlight + note, export MD & JSON
    await nativeCard.locator('[data-testid^="open-book-btn-"]').click();
    await page1.locator('[data-testid="reader-view"]').waitFor({ state: 'visible' });
    await page1
      .locator('[data-testid="epub-chapter-content"]')
      .getByText('优秀的电子书阅读器应当忠实还原文字的呼吸感')
      .waitFor({ state: 'visible' });

    await page1.locator('[data-testid="toggle-bookmarks-btn"]').click();
    const bmPanel = page1.locator('[data-testid="bookmarks-panel"]');
    await bmPanel.waitFor({ state: 'visible' });
    await bmPanel.locator('[data-testid="bookmark-label-input"]').fill('桌面端书签');
    await bmPanel.locator('[data-testid="bookmark-save-btn"]').click();
    await bmPanel.getByText('桌面端书签').waitFor({ state: 'visible' });
    await bmPanel.getByRole('button', { name: '关闭书签面板' }).click();

    await page1.evaluate(() => {
      const p = document.querySelector('[data-testid="epub-chapter-content"] #target-paragraph');
      if (!p || !p.firstChild) throw new Error('Target paragraph not found');
      const range = document.createRange();
      range.setStart(p.firstChild, 0);
      range.setEnd(p.firstChild, 21);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document
        .querySelector('[data-testid="epub-chapter-content"]')
        .dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    const hlToolbar = page1.locator('[data-testid="highlight-toolbar"]');
    await hlToolbar.waitFor({ state: 'visible' });
    await hlToolbar.locator('[data-testid="highlight-add-note-btn"]').click();
    await hlToolbar.locator('[data-testid="highlight-note-input"]').fill('Electron 桌面端持久化笔记');
    await hlToolbar.locator('[data-testid="highlight-note-save-btn"]').click();

    await page1
      .locator('[data-testid="epub-chapter-content"] mark.epub-highlight')
      .first()
      .waitFor({ state: 'visible' });

    await page1.locator('[data-testid="toggle-notes-btn"]').click();
    const notesPanel = page1.locator('[data-testid="notes-panel"]');
    await notesPanel.waitFor({ state: 'visible' });
    await notesPanel.getByText('Electron 桌面端持久化笔记').waitFor({ state: 'visible' });

    // Trigger Markdown & JSON export via Electron will-download -> EPUB_READER_DOWNLOAD_DIR
    await notesPanel.locator('[data-testid="export-markdown-btn"]').click();
    await notesPanel.locator('[data-testid="export-json-btn"]').click();

    // Wait briefly for download writes + reading timer tick (>= 1.5s)
    await page1.waitForTimeout(1800);

    const exportedFiles = await fs.readdir(downloadDir);
    const mdFile = exportedFiles.find((f) => f.endsWith('.md'));
    const jsonFile = exportedFiles.find((f) => f.endsWith('.json'));
    assert(mdFile, `Expected exported .md file in ${downloadDir}, found: ${exportedFiles.join(', ')}`);
    assert(jsonFile, `Expected exported .json file in ${downloadDir}, found: ${exportedFiles.join(', ')}`);

    const mdContent = await fs.readFile(path.join(downloadDir, mdFile), 'utf8');
    const jsonContent = JSON.parse(await fs.readFile(path.join(downloadDir, jsonFile), 'utf8'));
    assert(mdContent.includes('Electron 桌面端持久化笔记'), 'Exported MD missing note');
    assert(mdContent.includes('桌面端书签'), 'Exported MD missing bookmark');
    assert(
      jsonContent.notes?.some((n) => n.noteText === 'Electron 桌面端持久化笔记'),
      'Exported JSON missing note'
    );
    console.log('3. Electron highlight, note, bookmark, and will-download MD/JSON export verified');

    // Close notes panel & return to bookshelf to flush reading session before closing app1
    await notesPanel.getByRole('button', { name: '关闭笔记面板' }).click();
    await page1.locator('[data-testid="back-to-bookshelf-btn"]').click();
    await page1.locator('[data-testid="books-grid"]').waitFor({ state: 'visible' });
    await page1.waitForTimeout(400);

    assert.equal(errs1.pageErrors.length, 0, errs1.pageErrors.join('; '));
    assert.equal(errs1.consoleErrors.length, 0, errs1.consoleErrors.join('; '));
    await app1.close();
    app1 = null;

    // Launch 2: Relaunch with SAME userDataDir and NO CLI args to confirm persistence
    app2 = await electron.launch({
      executablePath: UNPACKED_EXE,
      args: [],
      env,
    });
    const page2 = await app2.firstWindow();
    const errs2 = await attachErrorCollectors(page2, 'electron-run2');
    await page2.locator('[data-testid="books-grid"]').waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await page2.locator('[data-testid^="book-card-"]').count(), 2);

    // Check Reading Records persisted
    await page2.locator('[data-testid="tab-reading-records"]').click();
    const recordsView = page2.locator('[data-testid="reading-records-view"]');
    await recordsView.waitFor({ state: 'visible' });
    assert((await recordsView.locator('[data-testid^="session-item-"]').count()) >= 1);

    // Resume native book and confirm highlight, bookmark, and note persisted
    await recordsView
      .locator('[data-testid^="session-item-"]')
      .filter({ hasText: '星海排版志（原生目录版）' })
      .first()
      .getByRole('button', { name: /继续阅读/ })
      .click();
    await page2.locator('[data-testid="reader-view"]').waitFor({ state: 'visible' });
    await page2
      .locator('[data-testid="epub-chapter-content"] mark.epub-highlight')
      .first()
      .waitFor({ state: 'visible' });

    await page2.locator('[data-testid="toggle-bookmarks-btn"]').click();
    await page2.locator('[data-testid="bookmarks-panel"]').getByText('桌面端书签').waitFor({ state: 'visible' });
    await page2.locator('[data-testid="bookmarks-panel"]').getByRole('button', { name: '关闭书签面板' }).click();

    await page2.locator('[data-testid="toggle-notes-btn"]').click();
    await page2.locator('[data-testid="notes-panel"]').getByText('Electron 桌面端持久化笔记').waitFor({ state: 'visible' });

    const shotPath = path.join(SCREENSHOT_DIR, 'electron-desktop-reader.png');
    await page2.screenshot({ path: shotPath });

    assert.equal(errs2.pageErrors.length, 0, errs2.pageErrors.join('; '));
    assert.equal(errs2.consoleErrors.length, 0, errs2.consoleErrors.join('; '));
    console.log('4. Unpacked Electron relaunch IndexedDB persistence verified! Screenshot:', shotPath);

    await app2.close();
    app2 = null;
  } finally {
    if (app1) await app1.close().catch(() => {});
    if (app2) await app2.close().catch(() => {});
    await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }
}

async function verifyPortableExeLaunch() {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'epub-portable-verify-'));
  const userDataDir = path.join(tempRoot, 'userData');
  await fs.mkdir(userDataDir, { recursive: true });

  const cdpPort = 9231;
  const proc = spawn(PORTABLE_EXE, [`--remote-debugging-port=${cdpPort}`], {
    env: {
      ...process.env,
      EPUB_READER_USER_DATA: userDataDir,
      EPUB_READER_ALLOW_MULTI_INSTANCE: '1',
    },
    stdio: 'ignore',
  });

  let browser;
  try {
    const start = Date.now();
    let connected = false;
    while (Date.now() - start < 20000) {
      if (proc.exitCode !== null) {
        throw new Error(`Portable exe exited prematurely with code ${proc.exitCode}`);
      }
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
        connected = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    if (connected && browser) {
      const contexts = browser.contexts();
      const pages = contexts.flatMap((c) => c.pages());
      assert(pages.length > 0, 'Portable exe connected over CDP but has no window pages');
      const page = pages[0];
      await page.locator('[data-testid="tab-bookshelf"]').waitFor({ state: 'visible', timeout: 15000 });
      const url = page.url();
      assert(url.startsWith('file://'), `Expected file:// URL in portable exe, got ${url}`);
      console.log('5. Portable single-file .exe launched, rendered over file://, and verified via CDP');
    } else {
      throw new Error('Could not connect to portable exe over CDP within 20s');
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    // Portable stub spawns child process; kill process tree cleanly on Windows
    if (proc.pid) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
          stdio: 'ignore',
        });
        killer.on('close', resolve);
      });
    }
    await new Promise((r) => setTimeout(r, 400));
    await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  await verifyArtifacts();
  await verifyUnpackedElectronLifecycle();
  await verifyPortableExeLaunch();
  console.log('ALL ELECTRON DESKTOP VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('ELECTRON VERIFICATION FAILED:', err);
  process.exit(1);
});
