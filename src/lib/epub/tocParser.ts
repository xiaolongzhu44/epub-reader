import type {
  LandmarkItem,
  ManifestItem,
  SpineItem,
  TocInfo,
  TocItem,
} from '../../types/epub';
import {
  getBaseName,
  normalizeZipPath,
  resolveRelativePath,
  safeDecodeURIComponent,
} from './pathUtils';
import {
  getAttrIgnoreNs,
  getDirectChildrenByLocalName,
  getElementsByLocalName,
  getFirstChildByLocalName,
  getLocalName,
} from './xmlUtils';

export interface ExtractedHeading {
  label: string;
  level: number;
  existingId?: string;
  generatedAnchorId: string;
}

export interface SpineHeadingScan {
  spineItem: SpineItem;
  headings: ExtractedHeading[];
  fallbackTitle: string;
}

function cleanText(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

function matchSpineIndex(
  resolvedPath: string | undefined,
  spine: SpineItem[],
): number | undefined {
  if (!resolvedPath) return undefined;
  const target = normalizeZipPath(resolvedPath);
  const exact = spine.findIndex((s) => normalizeZipPath(s.resolvedPath) === target);
  if (exact !== -1) return exact;

  const decodedTarget = safeDecodeURIComponent(target);
  const decodedIdx = spine.findIndex(
    (s) => safeDecodeURIComponent(normalizeZipPath(s.resolvedPath)) === decodedTarget,
  );
  return decodedIdx !== -1 ? decodedIdx : undefined;
}

function toOpfRelativeHref(
  resolvedPath: string,
  fragment: string | undefined,
  opfDir: string,
): string {
  const norm = normalizeZipPath(resolvedPath);
  const rel =
    opfDir && norm.startsWith(`${opfDir}/`) ? norm.slice(opfDir.length + 1) : norm;
  return fragment ? `${rel}#${fragment}` : rel;
}

export function parseNativeNavToc(
  navDoc: Document,
  navFilePath: string,
  opfDir: string,
  spine: SpineItem[],
): { items: TocItem[]; landmarks: LandmarkItem[] } {
  const navElements = getElementsByLocalName(navDoc, 'nav');

  let tocNav: Element | undefined;
  let landmarksNav: Element | undefined;

  for (const nav of navElements) {
    const epubType = (getAttrIgnoreNs(nav, 'type') ?? '').toLowerCase();
    const role = (nav.getAttribute('role') ?? '').toLowerCase();
    const tokens = epubType.split(/\s+/).filter(Boolean);

    if (!tocNav && (tokens.includes('toc') || role === 'doc-toc')) {
      tocNav = nav;
    }
    if (!landmarksNav && (tokens.includes('landmarks') || role === 'doc-landmarks')) {
      landmarksNav = nav;
    }
  }

  if (!tocNav) {
    tocNav = navElements.find((nav) => getFirstChildByLocalName(nav, 'ol') !== null);
  }

  let seq = 0;
  const parseOl = (ol: Element, level: number): TocItem[] => {
    const items: TocItem[] = [];
    const lis = getDirectChildrenByLocalName(ol, 'li');

    for (const li of lis) {
      const anchor =
        getFirstChildByLocalName(li, 'a') ??
        getElementsByLocalName(li, 'a').find((a) => {
          // Avoid picking an <a> from a nested <ol>
          let cur: Element | null = a.parentElement;
          while (cur && cur !== li) {
            if (getLocalName(cur) === 'ol') return false;
            cur = cur.parentElement;
          }
          return true;
        }) ??
        null;

      const span = getFirstChildByLocalName(li, 'span');
      const label = cleanText(anchor?.textContent ?? span?.textContent);
      const rawHref = anchor?.getAttribute('href')?.trim() ?? '';

      let resolvedPath: string | undefined;
      let fragment: string | undefined;
      let href = rawHref;
      let spineIndex: number | undefined;

      if (rawHref) {
        const resolved = resolveRelativePath(navFilePath, rawHref);
        resolvedPath = resolved.path;
        fragment = resolved.fragment;
        href = toOpfRelativeHref(resolved.path, resolved.fragment, opfDir);
        spineIndex = matchSpineIndex(resolvedPath, spine);
      }

      const nestedOl = getFirstChildByLocalName(li, 'ol');
      const subitems = nestedOl ? parseOl(nestedOl, level + 1) : [];

      if (!label && subitems.length === 0) {
        continue;
      }

      seq += 1;
      items.push({
        id: `nav-${seq}`,
        label: label || `章节 ${seq}`,
        href,
        resolvedPath,
        fragment,
        spineIndex,
        subitems,
        level,
        source: 'nav',
      });
    }

    return items;
  };

  const items: TocItem[] = [];
  if (tocNav) {
    const rootOl = getFirstChildByLocalName(tocNav, 'ol');
    if (rootOl) {
      items.push(...parseOl(rootOl, 1));
    }
  }

  const landmarks: LandmarkItem[] = [];
  if (landmarksNav) {
    const anchors = getElementsByLocalName(landmarksNav, 'a');
    for (const a of anchors) {
      const rawHref = a.getAttribute('href')?.trim();
      if (!rawHref) continue;
      const type = getAttrIgnoreNs(a, 'type') ?? 'other';
      const label = cleanText(a.textContent) || type;
      const resolved = resolveRelativePath(navFilePath, rawHref);
      landmarks.push({
        type,
        label,
        href: toOpfRelativeHref(resolved.path, resolved.fragment, opfDir),
        resolvedPath: resolved.path,
      });
    }
  }

  return { items, landmarks };
}

export function parseNcxToc(
  ncxDoc: Document,
  ncxFilePath: string,
  opfDir: string,
  spine: SpineItem[],
): TocItem[] {
  const navMap = getElementsByLocalName(ncxDoc, 'navMap')[0];
  if (!navMap) return [];

  let seq = 0;

  const parseNavPoints = (container: Element, level: number): TocItem[] => {
    const points = getDirectChildrenByLocalName(container, 'navPoint');
    const items: TocItem[] = [];

    for (const point of points) {
      const navLabel = getFirstChildByLocalName(point, 'navLabel');
      const textEl = navLabel ? getFirstChildByLocalName(navLabel, 'text') : null;
      const label = cleanText(textEl?.textContent ?? navLabel?.textContent);

      const contentEl = getFirstChildByLocalName(point, 'content');
      const rawSrc = contentEl?.getAttribute('src')?.trim() ?? '';

      let resolvedPath: string | undefined;
      let fragment: string | undefined;
      let href = rawSrc;
      let spineIndex: number | undefined;

      if (rawSrc) {
        const resolved = resolveRelativePath(ncxFilePath, rawSrc);
        resolvedPath = resolved.path;
        fragment = resolved.fragment;
        href = toOpfRelativeHref(resolved.path, resolved.fragment, opfDir);
        spineIndex = matchSpineIndex(resolvedPath, spine);
      }

      const subitems = parseNavPoints(point, level + 1);
      if (!label && subitems.length === 0) {
        continue;
      }

      seq += 1;
      const ncxId = point.getAttribute('id') ?? `ncx-${seq}`;
      items.push({
        id: ncxId,
        label: label || `章节 ${seq}`,
        href,
        resolvedPath,
        fragment,
        spineIndex,
        subitems,
        level,
        source: 'ncx',
      });
    }

    return items;
  };

  return parseNavPoints(navMap, 1);
}

const GENERIC_TITLES = new Set([
  'untitled',
  'unknown',
  'document',
  'chapter',
  'index',
  'cover',
]);

function isHeadingElement(el: Element): { isHeading: boolean; level: number } {
  const tag = getLocalName(el);
  if (/^h[1-6]$/.test(tag)) {
    return { isHeading: true, level: Number(tag[1]) };
  }

  const role = (el.getAttribute('role') ?? '').toLowerCase();
  if (role === 'heading') {
    const ariaLevel = Number(el.getAttribute('aria-level'));
    const level =
      Number.isFinite(ariaLevel) && ariaLevel >= 1 && ariaLevel <= 6
        ? Math.round(ariaLevel)
        : 2;
    return { isHeading: true, level };
  }

  const epubType = (getAttrIgnoreNs(el, 'type') ?? '').toLowerCase();
  if (epubType) {
    const tokens = epubType.split(/\s+/).filter(Boolean);
    const hasTitleToken = tokens.some((t) =>
      ['title', 'fulltitle', 'bridgehead'].includes(t),
    );
    const hasSubtitleToken = tokens.includes('subtitle');
    const hasSectionToken = tokens.some((t) =>
      [
        'chapter',
        'part',
        'prologue',
        'epilogue',
        'preface',
        'introduction',
        'appendix',
      ].includes(t),
    );

    if (hasTitleToken || hasSubtitleToken) {
      return { isHeading: true, level: hasSubtitleToken ? 2 : 1 };
    }

    // Only treat container-like epub:type="chapter" elements as headings when they are
    // short leaf/header blocks rather than wrapping an entire chapter's paragraphs.
    if (
      hasSectionToken &&
      !['section', 'article', 'body', 'main'].includes(tag) &&
      cleanText(el.textContent).length <= 120
    ) {
      return { isHeading: true, level: tokens.includes('part') ? 1 : 2 };
    }
  }

  return { isHeading: false, level: 1 };
}

export interface ExtractedHeadingWithElement extends ExtractedHeading {
  element: Element;
}

export function scanXhtmlHeadingElements(
  doc: Document,
  spineItem: SpineItem,
): { headings: ExtractedHeadingWithElement[]; fallbackTitle: string } {
  const root = doc.body ?? doc.documentElement;
  const headings: ExtractedHeadingWithElement[] = [];
  const seenElements = new Set<Element>();

  if (root) {
    const all = root.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (seenElements.has(el)) continue;

      const { isHeading, level } = isHeadingElement(el);
      if (!isHeading) continue;

      // Skip if an ancestor already matched as a heading
      let ancestorMatched = false;
      let cur = el.parentElement;
      while (cur && cur !== root) {
        if (seenElements.has(cur)) {
          ancestorMatched = true;
          break;
        }
        cur = cur.parentElement;
      }
      if (ancestorMatched) continue;

      const label = cleanText(el.textContent);
      if (!label) continue;

      seenElements.add(el);
      const existingId = el.getAttribute('id')?.trim() || undefined;
      const generatedAnchorId =
        existingId ?? `epub-auto-h-${spineItem.index}-${headings.length}`;

      headings.push({
        label,
        level,
        existingId,
        generatedAnchorId,
        element: el,
      });
    }
  }

  // Fallback title hierarchy:
  // 1) first heading
  // 2) <title> tag if non-empty & non-generic
  // 3) filename fallback
  let fallbackTitle = headings[0]?.label ?? '';

  if (!fallbackTitle) {
    const titleEl = getElementsByLocalName(doc, 'title')[0];
    const docTitle = cleanText(titleEl?.textContent);
    if (docTitle && !GENERIC_TITLES.has(docTitle.toLowerCase())) {
      fallbackTitle = docTitle;
    }
  }

  if (!fallbackTitle) {
    const base = safeDecodeURIComponent(getBaseName(spineItem.href))
      .replace(/[_-]+/g, ' ')
      .trim();
    fallbackTitle = base || `章节 ${spineItem.index + 1}`;
  }

  return {
    headings,
    fallbackTitle,
  };
}

export function scanXhtmlHeadings(
  doc: Document,
  spineItem: SpineItem,
): SpineHeadingScan {
  const { headings, fallbackTitle } = scanXhtmlHeadingElements(doc, spineItem);
  return {
    spineItem,
    headings: headings.map(({ element: _el, ...rest }) => rest),
    fallbackTitle,
  };
}

function buildTreeFromScannedChapters(
  scans: SpineHeadingScan[],
  idPrefix = 'auto',
): TocItem[] {
  interface StackEntry {
    headingLevel: number;
    item: TocItem;
  }

  const rootItems: TocItem[] = [];
  const stack: StackEntry[] = [];
  let seq = 0;

  for (const scan of scans) {
    const { spineItem, headings, fallbackTitle } = scan;

    if (headings.length === 0) {
      // Chapter has no explicit heading tags; create a single root chapter entry
      stack.length = 0;
      seq += 1;
      const item: TocItem = {
        id: `${idPrefix}-${seq}`,
        label: fallbackTitle,
        href: spineItem.href,
        resolvedPath: spineItem.resolvedPath,
        spineIndex: spineItem.index,
        subitems: [],
        level: 1,
        source: 'generated',
      };
      rootItems.push(item);
      continue;
    }

    for (const heading of headings) {
      seq += 1;
      const anchorId = heading.existingId ?? heading.generatedAnchorId;
      const href = `${spineItem.href}#${anchorId}`;

      while (
        stack.length > 0 &&
        stack[stack.length - 1].headingLevel >= heading.level
      ) {
        stack.pop();
      }

      const treeLevel = stack.length + 1;
      const item: TocItem = {
        id: `${idPrefix}-${seq}`,
        label: heading.label,
        href,
        resolvedPath: spineItem.resolvedPath,
        fragment: anchorId,
        spineIndex: spineItem.index,
        subitems: [],
        level: treeLevel,
        source: 'generated',
        generatedAnchorId: heading.existingId ? undefined : heading.generatedAnchorId,
      };

      if (stack.length === 0) {
        rootItems.push(item);
      } else {
        stack[stack.length - 1].item.subitems.push(item);
      }

      stack.push({ headingLevel: heading.level, item });
    }
  }

  return rootItems;
}

function countTocItems(items: TocItem[]): { total: number; native: number; generated: number } {
  let total = 0;
  let native = 0;
  let generated = 0;

  const walk = (list: TocItem[]) => {
    for (const item of list) {
      total += 1;
      if (item.source === 'generated') {
        generated += 1;
      } else {
        native += 1;
      }
      if (item.subitems.length > 0) {
        walk(item.subitems);
      }
    }
  };

  walk(items);
  return { total, native, generated };
}

function collectCoveredSpineIndices(items: TocItem[]): Set<number> {
  const covered = new Set<number>();
  const walk = (list: TocItem[]) => {
    for (const item of list) {
      if (typeof item.spineIndex === 'number') {
        covered.add(item.spineIndex);
      }
      if (item.subitems.length > 0) {
        walk(item.subitems);
      }
    }
  };
  walk(items);
  return covered;
}

function insertSupplementedItemsInOrder(
  nativeItems: TocItem[],
  generatedItems: TocItem[],
): TocItem[] {
  if (generatedItems.length === 0) return nativeItems;

  const merged = [...nativeItems];
  for (const gen of generatedItems) {
    const genIdx = gen.spineIndex ?? Number.MAX_SAFE_INTEGER;
    let insertAt = merged.length;

    for (let i = 0; i < merged.length; i++) {
      const curIdx = merged[i].spineIndex ?? -1;
      if (curIdx > genIdx) {
        insertAt = i;
        break;
      }
    }

    merged.splice(insertAt, 0, gen);
  }
  return merged;
}

export interface TocBuildInput {
  nativeItems: TocItem[];
  nativeSource: 'nav' | 'ncx' | null;
  spine: SpineItem[];
  manifestById: Map<string, ManifestItem>;
  readSpineDoc: (spineItem: SpineItem) => Promise<Document | null>;
}

export async function completeOrGenerateToc(input: TocBuildInput): Promise<TocInfo> {
  const { nativeItems, nativeSource, spine, manifestById, readSpineDoc } = input;
  const hasNative = nativeItems.length > 0 && nativeSource !== null;

  // Determine spine items eligible for TOC (skip nav document itself and non-linear cover-only pages if native exists)
  const isNavSpineItem = (s: SpineItem): boolean => {
    const item = manifestById.get(s.idref);
    return item?.properties.includes('nav') ?? false;
  };

  if (!hasNative) {
    const scans: SpineHeadingScan[] = [];
    for (const spineItem of spine) {
      if (isNavSpineItem(spineItem)) continue;
      const doc = await readSpineDoc(spineItem);
      if (doc) {
        scans.push(scanXhtmlHeadings(doc, spineItem));
      } else {
        scans.push({
          spineItem,
          headings: [],
          fallbackTitle:
            safeDecodeURIComponent(getBaseName(spineItem.href)) ||
            `章节 ${spineItem.index + 1}`,
        });
      }
    }

    const generated = buildTreeFromScannedChapters(scans, 'auto');
    const counts = countTocItems(generated);

    return {
      hasNativeToc: false,
      isAutoGenerated: true,
      isSupplemented: false,
      source: 'generated',
      nativeItemCount: 0,
      generatedItemCount: counts.generated,
      items: generated,
    };
  }

  // Native TOC exists: check if any linear spine chapters are missing
  const covered = collectCoveredSpineIndices(nativeItems);
  const missingSpine = spine.filter(
    (s) => s.linear && !isNavSpineItem(s) && !covered.has(s.index),
  );

  if (missingSpine.length === 0) {
    const counts = countTocItems(nativeItems);
    return {
      hasNativeToc: true,
      isAutoGenerated: false,
      isSupplemented: false,
      source: nativeSource,
      nativeItemCount: counts.native,
      generatedItemCount: 0,
      items: nativeItems,
    };
  }

  // Supplement missing chapters in reading order
  const scans: SpineHeadingScan[] = [];
  for (const spineItem of missingSpine) {
    const doc = await readSpineDoc(spineItem);
    if (doc) {
      scans.push(scanXhtmlHeadings(doc, spineItem));
    } else {
      scans.push({
        spineItem,
        headings: [],
        fallbackTitle:
          safeDecodeURIComponent(getBaseName(spineItem.href)) ||
          `章节 ${spineItem.index + 1}`,
      });
    }
  }

  const generatedMissing = buildTreeFromScannedChapters(scans, 'supp');
  const merged = insertSupplementedItemsInOrder(nativeItems, generatedMissing);
  const counts = countTocItems(merged);

  return {
    hasNativeToc: true,
    isAutoGenerated: true,
    isSupplemented: true,
    source: 'mixed',
    nativeItemCount: counts.native,
    generatedItemCount: counts.generated,
    items: merged,
  };
}
