import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  createEpubSession,
  createSampleEpubBytes,
  normalizeZipPath,
  parseEpub,
  resolveRelativePath,
  revokeChapterResources,
} from '../index';

describe('pathUtils', () => {
  it('normalizes zip paths and resolves relative references with fragments', () => {
    expect(normalizeZipPath('OEBPS/text/../images/./cover.png')).toBe(
      'OEBPS/images/cover.png',
    );
    expect(
      resolveRelativePath('OEBPS/text/ch1.xhtml', '../images/pic.jpg#top'),
    ).toEqual({
      path: 'OEBPS/images/pic.jpg',
      fragment: 'top',
    });
  });
});

describe('chapterLoader & searchBook', () => {
  it('resolves CSS, images, and strips scripts safely when loading a chapter', async () => {
    const bytes = await createSampleEpubBytes({ variant: 'standard' });
    const parsed = await parseEpub(bytes);
    const session = await createEpubSession(bytes, parsed.metadata, parsed.toc);

    const ch0 = await session.loadChapter(0);
    expect(ch0.spineIndex).toBe(0);
    expect(ch0.title).toBe('第一章 纸页与星光');
    expect(ch0.inlineStyleText).toContain('.epub-quote');
    expect(ch0.html).toContain('digital reading');
    expect(ch0.plainText).toContain('纸页与星光');
    expect(ch0.html).toMatch(/(?:blob:|data:image\/svg\+xml)/);

    revokeChapterResources(ch0);
  });

  it('injects deterministic anchor IDs matching auto-generated TOC fragments', async () => {
    const bytes = await createSampleEpubBytes({ variant: 'no-toc' });
    const parsed = await parseEpub(bytes);
    const session = await createEpubSession(bytes, parsed.metadata, parsed.toc);

    const ch1 = await session.loadChapter(1);
    const secondRoot = parsed.toc.items[1];
    expect(secondRoot.fragment).toBeTruthy();
    expect(ch1.html).toContain(`id="${secondRoot.fragment}"`);
    expect(ch1.anchors.some((a) => a.id === secondRoot.fragment)).toBe(true);

    const nestedSub = secondRoot.subitems[0];
    expect(nestedSub.fragment).toBeTruthy();
    expect(ch1.html).toContain(`id="${nestedSub.fragment}"`);

    revokeChapterResources(ch1);
  });

  it('resolves @import and url() in CSS and sanitizes <script> / inline handlers', async () => {
    const zip = new JSZip();
    zip.file('META-INF/container.xml', `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`);
    zip.file(
      'OEBPS/content.opf',
      `<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>XSS &amp; CSS Test</dc:title></metadata>
        <manifest>
          <item id="css1" href="styles/main.css" media-type="text/css"/>
          <item id="css2" href="styles/base.css" media-type="text/css"/>
          <item id="bg" href="images/bg.png" media-type="image/png"/>
          <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
        </manifest>
        <spine><itemref idref="c1"/></spine>
      </package>`,
    );
    zip.file('OEBPS/styles/base.css', `.hero { background-image: url('../images/bg.png'); }`);
    zip.file('OEBPS/styles/main.css', `@import "./base.css";\np { color: #222; }`);
    zip.file('OEBPS/images/bg.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
    zip.file(
      'OEBPS/text/ch1.xhtml',
      `<html xmlns="http://www.w3.org/1999/xhtml">
        <head><link rel="stylesheet" href="../styles/main.css"/></head>
        <body onload="alert(1)">
          <h1>Safe Heading</h1>
          <script>window.hacked = true;</script>
          <a href="javascript:alert(2)" onclick="evil()">Click</a>
        </body>
      </html>`,
    );

    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const parsed = await parseEpub(bytes);
    const session = await createEpubSession(bytes, parsed.metadata, parsed.toc);
    const ch = await session.loadChapter(0);

    expect(ch.inlineStyleText).toContain('color: #222');
    expect(ch.inlineStyleText).toMatch(/url\("?(?:blob:|data:image\/png)/);
    expect(ch.html).not.toContain('<script');
    expect(ch.html).not.toContain('onclick');
    expect(ch.html).not.toContain('javascript:');

    revokeChapterResources(ch);
  });

  it('searches across all chapters case-insensitively with excerpts', async () => {
    const bytes = await createSampleEpubBytes({ variant: 'standard' });
    const parsed = await parseEpub(bytes);
    const session = await createEpubSession(bytes, parsed.metadata, parsed.toc);

    const enHits = await session.search('TYPOGRAPHY');
    expect(enHits.length).toBeGreaterThanOrEqual(1);
    expect(enHits[0].spineIndex).toBe(0);
    expect(enHits[0].excerpt.toLowerCase()).toContain('typography');

    const zhHits = await session.search('星光');
    expect(zhHits.length).toBeGreaterThanOrEqual(1);
    expect(zhHits[0].chapterTitle).toContain('第一章');
  });
});
