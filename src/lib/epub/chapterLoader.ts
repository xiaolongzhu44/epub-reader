import JSZip from 'jszip';
import type {
  ChapterAnchor,
  EpubMetadata,
  LoadedChapter,
  SearchResultItem,
  TocInfo,
} from '../../types/epub';
import {
  type EpubBinaryInput,
  getZipEntry,
  openEpubArchive,
} from './epubParser';
import {
  guessMediaType,
  isExternalOrDataUrl,
  resolveRelativePath,
  uint8ArrayToDataUrl,
} from './pathUtils';
import { scanXhtmlHeadingElements } from './tocParser';
import { getElementsByLocalName, parseXhtml } from './xmlUtils';

async function createResourceUrl(
  zip: JSZip,
  resolvedPath: string,
  manifestMediaByPath: Map<string, string>,
  urlCache: Map<string, string>,
  blobUrls: string[],
): Promise<string | null> {
  const cached = urlCache.get(resolvedPath);
  if (cached) return cached;

  const entry = getZipEntry(zip, resolvedPath);
  if (!entry) return null;

  const bytes = await entry.async('uint8array');
  const mediaType =
    manifestMediaByPath.get(resolvedPath) ?? guessMediaType(resolvedPath);

  let url: string;
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: mediaType });
    url = URL.createObjectURL(blob);
    blobUrls.push(url);
  } else {
    url = uint8ArrayToDataUrl(bytes, mediaType);
  }

  urlCache.set(resolvedPath, url);
  return url;
}

async function resolveCssContent(
  cssText: string,
  cssFilePath: string,
  zip: JSZip,
  manifestMediaByPath: Map<string, string>,
  urlCache: Map<string, string>,
  blobUrls: string[],
  visitedImports: Set<string>,
): Promise<string> {
  // Resolve @import rules first
  const importRegex = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi;
  let processed = '';
  let lastIndex = 0;

  for (const match of cssText.matchAll(importRegex)) {
    const idx = match.index ?? 0;
    processed += cssText.slice(lastIndex, idx);
    lastIndex = idx + match[0].length;

    const rawHref = (match[2] || match[4] || '').trim();
    if (!rawHref || isExternalOrDataUrl(rawHref)) {
      processed += match[0];
      continue;
    }

    const resolved = resolveRelativePath(cssFilePath, rawHref).path;
    if (visitedImports.has(resolved)) {
      continue;
    }

    const entry = getZipEntry(zip, resolved);
    if (!entry) {
      continue;
    }

    visitedImports.add(resolved);
    const importedText = await entry.async('string');
    const resolvedImport = await resolveCssContent(
      importedText,
      resolved,
      zip,
      manifestMediaByPath,
      urlCache,
      blobUrls,
      visitedImports,
    );
    processed += `${resolvedImport}\n`;
  }
  processed += cssText.slice(lastIndex);

  // Rewrite url(...) references
  const urlRegex = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
  let finalCss = '';
  lastIndex = 0;

  for (const match of processed.matchAll(urlRegex)) {
    const idx = match.index ?? 0;
    finalCss += processed.slice(lastIndex, idx);
    lastIndex = idx + match[0].length;

    const rawUrl = match[2].trim();
    if (!rawUrl || isExternalOrDataUrl(rawUrl)) {
      finalCss += match[0];
      continue;
    }

    const resolved = resolveRelativePath(cssFilePath, rawUrl).path;
    const blobUrl = await createResourceUrl(
      zip,
      resolved,
      manifestMediaByPath,
      urlCache,
      blobUrls,
    );
    finalCss += blobUrl ? `url("${blobUrl}")` : match[0];
  }
  finalCss += processed.slice(lastIndex);

  return finalCss;
}

function sanitizeDocumentScripts(doc: Document): void {
  const scripts = getElementsByLocalName(doc, 'script');
  for (const script of scripts) {
    script.remove();
  }

  const all = doc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const toRemove: string[] = [];
    for (let j = 0; j < el.attributes.length; j++) {
      const attr = el.attributes[j];
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        toRemove.push(attr.name);
      } else if (
        (name === 'href' || name === 'src' || name === 'xlink:href') &&
        /^\s*javascript:/i.test(attr.value)
      ) {
        toRemove.push(attr.name);
      }
    }
    for (const name of toRemove) {
      el.removeAttribute(name);
    }
  }
}

async function resolveInlineStylesheetAttrs(
  doc: Document,
  chapterPath: string,
  zip: JSZip,
  manifestMediaByPath: Map<string, string>,
  urlCache: Map<string, string>,
  blobUrls: string[],
): Promise<void> {
  const all = doc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const styleVal = el.getAttribute('style');
    if (styleVal && /url\(/i.test(styleVal)) {
      const rewritten = await resolveCssContent(
        styleVal,
        chapterPath,
        zip,
        manifestMediaByPath,
        urlCache,
        blobUrls,
        new Set<string>(),
      );
      el.setAttribute('style', rewritten);
    }
  }
}

async function resolveElementMediaAttributes(
  doc: Document,
  chapterPath: string,
  zip: JSZip,
  manifestMediaByPath: Map<string, string>,
  urlCache: Map<string, string>,
  blobUrls: string[],
): Promise<void> {
  const resolveAttr = async (el: Element, attrName: string) => {
    const raw = el.getAttribute(attrName);
    if (!raw || isExternalOrDataUrl(raw)) return;
    const resolved = resolveRelativePath(chapterPath, raw).path;
    const blobUrl = await createResourceUrl(
      zip,
      resolved,
      manifestMediaByPath,
      urlCache,
      blobUrls,
    );
    if (blobUrl) {
      el.setAttribute(attrName, blobUrl);
    }
  };

  for (const img of getElementsByLocalName(doc, 'img')) {
    await resolveAttr(img, 'src');
    img.removeAttribute('srcset');
  }

  for (const svgImg of getElementsByLocalName(doc, 'image')) {
    const xlinkHref = svgImg.getAttribute('xlink:href');
    const href = svgImg.getAttribute('href');
    const raw = href ?? xlinkHref;
    if (raw && !isExternalOrDataUrl(raw)) {
      const resolved = resolveRelativePath(chapterPath, raw).path;
      const blobUrl = await createResourceUrl(
        zip,
        resolved,
        manifestMediaByPath,
        urlCache,
        blobUrls,
      );
      if (blobUrl) {
        svgImg.setAttribute('href', blobUrl);
        if (xlinkHref !== null) {
          svgImg.setAttribute('xlink:href', blobUrl);
        }
      }
    }
  }

  for (const source of getElementsByLocalName(doc, 'source')) {
    await resolveAttr(source, 'src');
  }

  for (const audio of getElementsByLocalName(doc, 'audio')) {
    await resolveAttr(audio, 'src');
  }

  for (const video of getElementsByLocalName(doc, 'video')) {
    await resolveAttr(video, 'src');
    await resolveAttr(video, 'poster');
  }

  for (const obj of getElementsByLocalName(doc, 'object')) {
    await resolveAttr(obj, 'data');
  }

  // Tag internal links with resolved path & fragment so UI can route cleanly
  for (const anchor of getElementsByLocalName(doc, 'a')) {
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || /^(?:https?:|mailto:|tel:|javascript:)/i.test(rawHref.trim())) {
      continue;
    }
    const resolved = resolveRelativePath(chapterPath, rawHref);
    anchor.setAttribute('data-epub-path', resolved.path);
    if (resolved.fragment) {
      anchor.setAttribute('data-epub-fragment', resolved.fragment);
    }
  }
}

export async function loadChapterFromZip(
  zip: JSZip,
  metadata: EpubMetadata,
  _toc: TocInfo,
  spineIndex: number,
): Promise<LoadedChapter> {
  const spineItem = metadata.spine[spineIndex];
  if (!spineItem) {
    throw new Error(`无效的章节索引: ${spineIndex}`);
  }

  const entry = getZipEntry(zip, spineItem.resolvedPath);
  if (!entry) {
    throw new Error(`找不到章节文件: ${spineItem.resolvedPath}`);
  }

  const rawXhtml = await entry.async('string');
  const doc = parseXhtml(rawXhtml);
  sanitizeDocumentScripts(doc);

  const manifestMediaByPath = new Map<string, string>();
  for (const item of metadata.manifest) {
    manifestMediaByPath.set(item.resolvedPath, item.mediaType);
  }

  const urlCache = new Map<string, string>();
  const blobUrls: string[] = [];

  // Collect & resolve linked stylesheets and <style> blocks
  const styleChunks: string[] = [];
  const visitedCss = new Set<string>();

  for (const link of getElementsByLocalName(doc, 'link')) {
    const rel = (link.getAttribute('rel') ?? '').toLowerCase();
    const href = link.getAttribute('href')?.trim();
    if (!href || (!rel.includes('stylesheet') && !href.toLowerCase().endsWith('.css'))) {
      continue;
    }
    if (isExternalOrDataUrl(href)) continue;

    const resolvedCssPath = resolveRelativePath(spineItem.resolvedPath, href).path;
    if (visitedCss.has(resolvedCssPath)) continue;
    visitedCss.add(resolvedCssPath);

    const cssEntry = getZipEntry(zip, resolvedCssPath);
    if (!cssEntry) continue;

    const cssText = await cssEntry.async('string');
    const resolvedCss = await resolveCssContent(
      cssText,
      resolvedCssPath,
      zip,
      manifestMediaByPath,
      urlCache,
      blobUrls,
      visitedCss,
    );
    styleChunks.push(resolvedCss);
  }

  for (const styleEl of getElementsByLocalName(doc, 'style')) {
    const rawStyle = styleEl.textContent ?? '';
    if (!rawStyle.trim()) continue;
    const resolvedStyle = await resolveCssContent(
      rawStyle,
      spineItem.resolvedPath,
      zip,
      manifestMediaByPath,
      urlCache,
      blobUrls,
      visitedCss,
    );
    styleChunks.push(resolvedStyle);
  }

  await resolveInlineStylesheetAttrs(
    doc,
    spineItem.resolvedPath,
    zip,
    manifestMediaByPath,
    urlCache,
    blobUrls,
  );
  await resolveElementMediaAttributes(
    doc,
    spineItem.resolvedPath,
    zip,
    manifestMediaByPath,
    urlCache,
    blobUrls,
  );

  // Inject deterministic anchor IDs for headings (especially auto-generated TOC targets)
  const { headings, fallbackTitle } = scanXhtmlHeadingElements(doc, spineItem);
  const anchors: ChapterAnchor[] = [];
  for (const heading of headings) {
    const anchorId = heading.existingId ?? heading.generatedAnchorId;
    if (!heading.existingId) {
      heading.element.setAttribute('id', anchorId);
    }
    anchors.push({
      id: anchorId,
      label: heading.label,
      level: heading.level,
    });
  }

  const body = doc.body ?? doc.documentElement;
  let html = '';
  if (body) {
    if (doc.body && typeof doc.body.innerHTML === 'string') {
      html = doc.body.innerHTML;
    } else {
      const serializer = new XMLSerializer();
      html = Array.from(body.childNodes)
        .map((n) => serializer.serializeToString(n))
        .join('');
    }
  }

  const plainText = (body?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const title = spineItem.title || fallbackTitle;

  return {
    spineIndex,
    idref: spineItem.idref,
    href: spineItem.href,
    resolvedPath: spineItem.resolvedPath,
    title,
    html,
    inlineStyleText: styleChunks.join('\n\n'),
    blobUrls,
    plainText,
    anchors,
  };
}

export async function loadChapter(
  input: EpubBinaryInput,
  metadata: EpubMetadata,
  toc: TocInfo,
  spineIndex: number,
): Promise<LoadedChapter> {
  const { zip } = await openEpubArchive(input);
  return loadChapterFromZip(zip, metadata, toc, spineIndex);
}

export function revokeChapterResources(chapter: Pick<LoadedChapter, 'blobUrls'>): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return;
  }
  for (const url of chapter.blobUrls) {
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }
}

export async function searchBookInZip(
  zip: JSZip,
  metadata: EpubMetadata,
  _toc: TocInfo,
  query: string,
  options: { maxResultsPerChapter?: number; maxTotalResults?: number } = {},
): Promise<SearchResultItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const maxPerChapter = options.maxResultsPerChapter ?? 8;
  const maxTotal = options.maxTotalResults ?? 100;
  const lowerQuery = trimmed.toLowerCase();
  const results: SearchResultItem[] = [];

  for (const spineItem of metadata.spine) {
    if (results.length >= maxTotal) break;
    const entry = getZipEntry(zip, spineItem.resolvedPath);
    if (!entry) continue;

    const rawXhtml = await entry.async('string');
    const doc = parseXhtml(rawXhtml);
    const body = doc.body ?? doc.documentElement;
    const plainText = (body?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!plainText) continue;

    const lowerText = plainText.toLowerCase();
    const { fallbackTitle } = scanXhtmlHeadingElements(doc, spineItem);
    const chapterTitle = spineItem.title || fallbackTitle;

    let searchFrom = 0;
    let chapterHits = 0;

    while (chapterHits < maxPerChapter && results.length < maxTotal) {
      const idx = lowerText.indexOf(lowerQuery, searchFrom);
      if (idx === -1) break;

      const start = Math.max(0, idx - 36);
      const end = Math.min(plainText.length, idx + trimmed.length + 52);
      const prefix = start > 0 ? '…' : '';
      const suffix = end < plainText.length ? '…' : '';
      const excerpt = `${prefix}${plainText.slice(start, end)}${suffix}`;

      results.push({
        spineIndex: spineItem.index,
        chapterTitle,
        excerpt,
        matchIndex: idx,
        matchText: plainText.slice(idx, idx + trimmed.length),
      });

      chapterHits += 1;
      searchFrom = idx + Math.max(1, trimmed.length);
    }
  }

  return results;
}

export async function searchBook(
  input: EpubBinaryInput,
  metadata: EpubMetadata,
  toc: TocInfo,
  query: string,
  options?: { maxResultsPerChapter?: number; maxTotalResults?: number },
): Promise<SearchResultItem[]> {
  const { zip } = await openEpubArchive(input);
  return searchBookInZip(zip, metadata, toc, query, options);
}

export interface EpubBookSession {
  readonly zip: JSZip;
  readonly metadata: EpubMetadata;
  readonly toc: TocInfo;
  loadChapter: (spineIndex: number) => Promise<LoadedChapter>;
  search: (
    query: string,
    options?: { maxResultsPerChapter?: number; maxTotalResults?: number },
  ) => Promise<SearchResultItem[]>;
}

export async function createEpubSession(
  input: EpubBinaryInput,
  metadata: EpubMetadata,
  toc: TocInfo,
): Promise<EpubBookSession> {
  const { zip } = await openEpubArchive(input);
  return {
    zip,
    metadata,
    toc,
    loadChapter: (spineIndex: number) =>
      loadChapterFromZip(zip, metadata, toc, spineIndex),
    search: (query, options) =>
      searchBookInZip(zip, metadata, toc, query, options),
  };
}
