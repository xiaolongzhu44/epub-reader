import JSZip from 'jszip';
import type {
  CoverInfo,
  DublinCoreTag,
  EpubCreator,
  EpubFileStats,
  EpubIdentifier,
  EpubMetadata,
  EpubMetaTag,
  GuideReference,
  LandmarkItem,
  ManifestItem,
  ParsedEpub,
  SpineItem,
  TocItem,
} from '../../types/epub';
import {
  getDirName,
  guessMediaType,
  normalizeZipPath,
  resolveRelativePath,
  safeDecodeURIComponent,
  uint8ArrayToDataUrl,
} from './pathUtils';
import {
  completeOrGenerateToc,
  parseNativeNavToc,
  parseNcxToc,
} from './tocParser';
import {
  getAttrIgnoreNs,
  getAttributesMap,
  getDirectChildrenByLocalName,
  getElementsByLocalName,
  getLocalName,
  parseXhtml,
  parseXml,
} from './xmlUtils';

const DC_NAMESPACE = 'http://purl.org/dc/elements/1.1/';

export type EpubBinaryInput = ArrayBuffer | Uint8Array | Blob;

export async function openEpubArchive(input: EpubBinaryInput): Promise<{
  zip: JSZip;
  compressedFileBytes: number;
}> {
  let compressedFileBytes = 0;
  if (input instanceof Blob) {
    compressedFileBytes = input.size;
  } else if (input instanceof ArrayBuffer) {
    compressedFileBytes = input.byteLength;
  } else {
    compressedFileBytes = input.byteLength;
  }

  const zip = await JSZip.loadAsync(input);
  return { zip, compressedFileBytes };
}

export function getZipEntry(zip: JSZip, path: string): JSZip.JSZipObject | null {
  const normalized = normalizeZipPath(path);
  const direct = zip.file(normalized);
  if (direct) return direct;

  const decoded = safeDecodeURIComponent(normalized);
  const decodedEntry = zip.file(decoded);
  if (decodedEntry) return decodedEntry;

  // Case-insensitive fallback lookup
  const lower = decoded.toLowerCase();
  for (const [key, entry] of Object.entries(zip.files)) {
    if (!entry.dir && safeDecodeURIComponent(normalizeZipPath(key)).toLowerCase() === lower) {
      return entry;
    }
  }
  return null;
}

async function readZipText(zip: JSZip, path: string): Promise<string | null> {
  const entry = getZipEntry(zip, path);
  if (!entry) return null;
  return entry.async('string');
}

async function readZipBytes(zip: JSZip, path: string): Promise<Uint8Array | null> {
  const entry = getZipEntry(zip, path);
  if (!entry) return null;
  return entry.async('uint8array');
}

function getZipEntrySize(zip: JSZip, path: string): number | undefined {
  const entry = getZipEntry(zip, path) as
    | (JSZip.JSZipObject & { _data?: { uncompressedSize?: number } })
    | null;
  const size = entry?._data?.uncompressedSize;
  return typeof size === 'number' && size >= 0 ? size : undefined;
}

async function findOpfPath(zip: JSZip): Promise<string> {
  const containerXml = await readZipText(zip, 'META-INF/container.xml');
  if (containerXml) {
    const doc = parseXml(containerXml);
    const rootfiles = getElementsByLocalName(doc, 'rootfile');
    const preferred =
      rootfiles.find(
        (rf) =>
          rf.getAttribute('media-type')?.toLowerCase() ===
          'application/oebps-package+xml',
      ) ?? rootfiles[0];

    const fullPath = preferred?.getAttribute('full-path')?.trim();
    if (fullPath) {
      return normalizeZipPath(fullPath);
    }
  }

  // Fallback: locate any .opf file in archive
  const opfKey = Object.keys(zip.files).find(
    (k) => !zip.files[k].dir && k.toLowerCase().endsWith('.opf'),
  );
  if (opfKey) {
    return normalizeZipPath(opfKey);
  }

  throw new Error('无效的 EPUB 文件：未找到 META-INF/container.xml 或 OPF 包文件。');
}

function isDublinCoreElement(el: Element): boolean {
  if (el.namespaceURI === DC_NAMESPACE) return true;
  const tag = el.tagName.toLowerCase();
  if (tag.startsWith('dc:')) return true;
  return false;
}

function computeFileStats(
  zip: JSZip,
  compressedFileBytes: number,
  manifest: ManifestItem[],
): EpubFileStats {
  const manifestMediaByPath = new Map<string, string>();
  for (const item of manifest) {
    manifestMediaByPath.set(normalizeZipPath(item.resolvedPath), item.mediaType);
  }

  let totalFiles = 0;
  let totalUncompressedBytes = 0;
  let xhtmlCount = 0;
  let imageCount = 0;
  let cssCount = 0;
  let fontCount = 0;
  let otherCount = 0;

  const resourceCountsByMediaType: Record<string, number> = {};
  const resourceBytesByCategory = {
    html: 0,
    images: 0,
    styles: 0,
    fonts: 0,
    other: 0,
  };

  for (const [rawPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    totalFiles += 1;

    const norm = normalizeZipPath(rawPath);
    const size =
      (entry as JSZip.JSZipObject & { _data?: { uncompressedSize?: number } })._data
        ?.uncompressedSize ?? 0;
    totalUncompressedBytes += size;

    const mediaType =
      manifestMediaByPath.get(norm) ?? guessMediaType(norm);
    resourceCountsByMediaType[mediaType] =
      (resourceCountsByMediaType[mediaType] ?? 0) + 1;

    if (
      mediaType.includes('xhtml') ||
      mediaType === 'text/html' ||
      norm.toLowerCase().endsWith('.xhtml') ||
      norm.toLowerCase().endsWith('.html')
    ) {
      xhtmlCount += 1;
      resourceBytesByCategory.html += size;
    } else if (mediaType.startsWith('image/')) {
      imageCount += 1;
      resourceBytesByCategory.images += size;
    } else if (mediaType === 'text/css') {
      cssCount += 1;
      resourceBytesByCategory.styles += size;
    } else if (
      mediaType.startsWith('font/') ||
      mediaType.includes('font') ||
      /\.(woff2?|ttf|otf|eot)$/i.test(norm)
    ) {
      fontCount += 1;
      resourceBytesByCategory.fonts += size;
    } else {
      otherCount += 1;
      resourceBytesByCategory.other += size;
    }
  }

  return {
    totalFiles,
    totalUncompressedBytes,
    compressedFileBytes,
    xhtmlCount,
    imageCount,
    cssCount,
    fontCount,
    otherCount,
    resourceCountsByMediaType,
    resourceBytesByCategory,
  };
}

function buildRefinesMap(metaTags: EpubMetaTag[]): Map<string, EpubMetaTag[]> {
  const map = new Map<string, EpubMetaTag[]>();
  for (const meta of metaTags) {
    if (!meta.refines) continue;
    const key = meta.refines.replace(/^#/, '').trim();
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(meta);
    map.set(key, list);
  }
  return map;
}

function findRefinement(
  refinesMap: Map<string, EpubMetaTag[]>,
  id: string | undefined,
  propertyName: string,
): string | undefined {
  if (!id) return undefined;
  const entries = refinesMap.get(id);
  if (!entries) return undefined;
  const hit = entries.find((m) => m.property === propertyName);
  return hit?.content;
}

function cleanText(val: string | null | undefined): string {
  return (val ?? '').replace(/\s+/g, ' ').trim();
}

async function resolveCover(
  zip: JSZip,
  manifest: ManifestItem[],
  metaTags: EpubMetaTag[],
  guide: GuideReference[],
  opfPath: string,
  includeCoverDataUrl: boolean,
): Promise<{ cover?: CoverInfo; coverBlob?: Blob; coverDataUrl?: string }> {
  let candidate: ManifestItem | undefined;

  // 1. EPUB 3 cover-image property
  candidate = manifest.find((m) => m.properties.includes('cover-image'));

  // 2. EPUB 2 <meta name="cover" content="...">
  if (!candidate) {
    const coverMeta = metaTags.find(
      (m) => m.name?.toLowerCase() === 'cover' && m.content,
    );
    if (coverMeta) {
      const target = coverMeta.content.trim();
      candidate =
        manifest.find((m) => m.id === target) ??
        manifest.find((m) => m.href === target || m.resolvedPath === normalizeZipPath(target));
    }
  }

  // 3. Guide <reference type="cover">
  if (!candidate) {
    const coverRef = guide.find((g) => g.type.toLowerCase() === 'cover');
    if (coverRef) {
      const refManifest = manifest.find(
        (m) => m.resolvedPath === coverRef.resolvedPath,
      );
      if (refManifest && refManifest.mediaType.startsWith('image/')) {
        candidate = refManifest;
      } else if (refManifest) {
        // Cover reference points to an XHTML cover page; inspect first <img> or SVG <image>
        const htmlText = await readZipText(zip, refManifest.resolvedPath);
        if (htmlText) {
          const doc = parseXhtml(htmlText);
          const img = getElementsByLocalName(doc, 'img')[0];
          const svgImg = getElementsByLocalName(doc, 'image')[0];
          const src =
            img?.getAttribute('src') ??
            svgImg?.getAttribute('href') ??
            getAttrIgnoreNs(svgImg ?? doc.documentElement, 'href');
          if (src) {
            const resolved = resolveRelativePath(refManifest.resolvedPath, src);
            candidate = manifest.find((m) => m.resolvedPath === resolved.path);
            if (!candidate && getZipEntry(zip, resolved.path)) {
              candidate = {
                id: 'cover-from-html',
                href: src,
                resolvedPath: resolved.path,
                mediaType: guessMediaType(resolved.path),
                properties: [],
              };
            }
          }
        }
      }
    }
  }

  // 4. Heuristic fallback: manifest image item with 'cover' in id or href
  if (!candidate) {
    candidate = manifest.find(
      (m) =>
        m.mediaType.startsWith('image/') &&
        (/cover/i.test(m.id) || /cover/i.test(m.href)),
    );
  }

  if (!candidate) {
    return {};
  }

  const bytes = await readZipBytes(zip, candidate.resolvedPath);
  if (!bytes) {
    return {};
  }

  const mediaType =
    candidate.mediaType && candidate.mediaType !== 'application/octet-stream'
      ? candidate.mediaType
      : guessMediaType(candidate.resolvedPath);

  const blobBuffer = new Uint8Array(bytes.byteLength);
  blobBuffer.set(bytes);
  const coverBlob = new Blob([blobBuffer], { type: mediaType });
  const coverDataUrl = includeCoverDataUrl
    ? uint8ArrayToDataUrl(bytes, mediaType)
    : undefined;

  const cover: CoverInfo = {
    id: candidate.id,
    href: candidate.href || opfPath,
    resolvedPath: candidate.resolvedPath,
    mediaType,
    dataUrl: coverDataUrl,
    sizeBytes: bytes.byteLength,
  };

  return { cover, coverBlob, coverDataUrl };
}

function attachTocTitlesToSpine(spine: SpineItem[], tocItems: TocItem[]): void {
  const titleBySpine = new Map<number, string>();
  const walk = (items: TocItem[]) => {
    for (const item of items) {
      if (typeof item.spineIndex === 'number' && !titleBySpine.has(item.spineIndex)) {
        titleBySpine.set(item.spineIndex, item.label);
      }
      if (item.subitems.length > 0) {
        walk(item.subitems);
      }
    }
  };
  walk(tocItems);

  for (const s of spine) {
    const label = titleBySpine.get(s.index);
    if (label) {
      s.title = label;
    }
  }
}

export async function parseEpub(
  input: EpubBinaryInput,
  options: { includeCoverDataUrl?: boolean } = {},
): Promise<ParsedEpub> {
  const includeCoverDataUrl = options.includeCoverDataUrl ?? true;
  const { zip, compressedFileBytes } = await openEpubArchive(input);
  const opfPath = await findOpfPath(zip);
  const opfDir = getDirName(opfPath);

  const opfText = await readZipText(zip, opfPath);
  if (!opfText) {
    throw new Error(`无法读取 OPF 文件: ${opfPath}`);
  }

  const opfDoc = parseXml(opfText);
  const packageEl =
    getElementsByLocalName(opfDoc, 'package')[0] ?? opfDoc.documentElement;
  const epubVersion = packageEl?.getAttribute('version')?.trim() || '2.0';
  const uniqueIdentifier =
    packageEl?.getAttribute('unique-identifier')?.trim() || undefined;

  // --- Metadata ---
  const metadataEl = getElementsByLocalName(opfDoc, 'metadata')[0];
  const dcTags: DublinCoreTag[] = [];
  const metaTags: EpubMetaTag[] = [];

  if (metadataEl) {
    for (let i = 0; i < metadataEl.children.length; i++) {
      const child = metadataEl.children[i];
      const localName = getLocalName(child);
      const attrs = getAttributesMap(child);

      if (localName === 'meta') {
        const name = child.getAttribute('name')?.trim() || undefined;
        const property = child.getAttribute('property')?.trim() || undefined;
        const refines = child.getAttribute('refines')?.trim() || undefined;
        const scheme = child.getAttribute('scheme')?.trim() || undefined;
        const id = child.getAttribute('id')?.trim() || undefined;
        const lang =
          getAttrIgnoreNs(child, 'lang')?.trim() || undefined;
        const contentAttr = child.getAttribute('content');
        const content =
          contentAttr !== null
            ? contentAttr.trim()
            : cleanText(child.textContent);

        metaTags.push({
          name,
          property,
          refines,
          scheme,
          id,
          lang,
          content,
          attributes: attrs,
        });
      } else if (isDublinCoreElement(child)) {
        const value = cleanText(child.textContent);
        const id = child.getAttribute('id')?.trim() || undefined;
        const lang = getAttrIgnoreNs(child, 'lang')?.trim() || undefined;
        dcTags.push({
          name: localName,
          tagName: child.tagName,
          value,
          id,
          lang,
          attributes: attrs,
        });
      }
    }
  }

  const refinesMap = buildRefinesMap(metaTags);

  const titles = dcTags
    .filter((t) => t.name === 'title' && t.value)
    .map((t) => t.value);
  const title = titles[0] ?? '未命名图书';

  const toCreator = (tag: DublinCoreTag): EpubCreator => {
    const role =
      getAttrFromRecord(tag.attributes, 'role') ??
      findRefinement(refinesMap, tag.id, 'role');
    const fileAs =
      getAttrFromRecord(tag.attributes, 'file-as') ??
      findRefinement(refinesMap, tag.id, 'file-as');
    return {
      name: tag.value,
      role,
      fileAs,
      id: tag.id,
    };
  };

  const creators = dcTags
    .filter((t) => t.name === 'creator' && t.value)
    .map(toCreator);
  const authors = creators.map((c) => c.name);
  const contributors = dcTags
    .filter((t) => t.name === 'contributor' && t.value)
    .map(toCreator);

  const subjects = dcTags
    .filter((t) => t.name === 'subject' && t.value)
    .map((t) => t.value);
  const languages = dcTags
    .filter((t) => t.name === 'language' && t.value)
    .map((t) => t.value);

  const identifiers: EpubIdentifier[] = dcTags
    .filter((t) => t.name === 'identifier' && t.value)
    .map((t) => ({
      value: t.value,
      scheme:
        getAttrFromRecord(t.attributes, 'scheme') ??
        findRefinement(refinesMap, t.id, 'identifier-type'),
      id: t.id,
    }));

  const firstDc = (name: string): string | undefined =>
    dcTags.find((t) => t.name === name && t.value)?.value;

  const modifiedDate = metaTags.find(
    (m) => m.property === 'dcterms:modified' && m.content,
  )?.content;
  const date = firstDc('date');

  // --- Manifest ---
  const manifestEl = getElementsByLocalName(opfDoc, 'manifest')[0];
  const manifest: ManifestItem[] = [];
  const manifestById = new Map<string, ManifestItem>();

  if (manifestEl) {
    const itemEls = getDirectChildrenByLocalName(manifestEl, 'item');
    for (const el of itemEls) {
      const id = el.getAttribute('id')?.trim() ?? '';
      const href = el.getAttribute('href')?.trim() ?? '';
      const mediaType =
        el.getAttribute('media-type')?.trim() || guessMediaType(href);
      const properties = (el.getAttribute('properties') ?? '')
        .split(/\s+/)
        .filter(Boolean);
      const fallback = el.getAttribute('fallback')?.trim() || undefined;
      const mediaOverlay = el.getAttribute('media-overlay')?.trim() || undefined;
      const resolvedPath = resolveRelativePath(opfPath, href).path;
      const sizeBytes = getZipEntrySize(zip, resolvedPath);

      const item: ManifestItem = {
        id,
        href,
        resolvedPath,
        mediaType,
        properties,
        fallback,
        mediaOverlay,
        sizeBytes,
      };
      manifest.push(item);
      if (id) manifestById.set(id, item);
    }
  }

  // --- Spine ---
  const spineEl = getElementsByLocalName(opfDoc, 'spine')[0];
  const spineTocId = spineEl?.getAttribute('toc')?.trim() || undefined;
  const spine: SpineItem[] = [];

  if (spineEl) {
    const itemrefs = getDirectChildrenByLocalName(spineEl, 'itemref');
    for (const ref of itemrefs) {
      const idref = ref.getAttribute('idref')?.trim() ?? '';
      const manifestItem = manifestById.get(idref);
      if (!manifestItem) continue;

      const linearAttr = ref.getAttribute('linear')?.trim().toLowerCase();
      const linear = linearAttr !== 'no';
      const properties = (ref.getAttribute('properties') ?? '')
        .split(/\s+/)
        .filter(Boolean);

      spine.push({
        idref,
        index: spine.length,
        href: manifestItem.href,
        resolvedPath: manifestItem.resolvedPath,
        mediaType: manifestItem.mediaType,
        linear,
        properties,
      });
    }
  }

  // --- Guide ---
  const guideEl = getElementsByLocalName(opfDoc, 'guide')[0];
  const guide: GuideReference[] = [];
  if (guideEl) {
    const refs = getDirectChildrenByLocalName(guideEl, 'reference');
    for (const ref of refs) {
      const type = ref.getAttribute('type')?.trim() ?? '';
      const href = ref.getAttribute('href')?.trim() ?? '';
      if (!href) continue;
      guide.push({
        type,
        title: ref.getAttribute('title')?.trim() || undefined,
        href,
        resolvedPath: resolveRelativePath(opfPath, href).path,
      });
    }
  }

  // --- Cover & Stats ---
  const { cover, coverBlob, coverDataUrl } = await resolveCover(
    zip,
    manifest,
    metaTags,
    guide,
    opfPath,
    includeCoverDataUrl,
  );
  const fileStats = computeFileStats(zip, compressedFileBytes, manifest);

  // --- Native TOC (EPUB3 Nav + EPUB2 NCX) & Landmarks ---
  let nativeItems: TocItem[] = [];
  let nativeSource: 'nav' | 'ncx' | null = null;
  let landmarks: LandmarkItem[] = [];

  const navItem = manifest.find((m) => m.properties.includes('nav'));
  if (navItem) {
    const navText = await readZipText(zip, navItem.resolvedPath);
    if (navText) {
      const navDoc = parseXhtml(navText);
      const parsedNav = parseNativeNavToc(
        navDoc,
        navItem.resolvedPath,
        opfDir,
        spine,
      );
      landmarks = parsedNav.landmarks;
      if (parsedNav.items.length > 0) {
        nativeItems = parsedNav.items;
        nativeSource = 'nav';
      }
    }
  }

  if (nativeItems.length === 0) {
    const ncxItem =
      (spineTocId ? manifestById.get(spineTocId) : undefined) ??
      manifest.find((m) => m.mediaType === 'application/x-dtbncx+xml');

    if (ncxItem) {
      const ncxText = await readZipText(zip, ncxItem.resolvedPath);
      if (ncxText) {
        const ncxDoc = parseXml(ncxText);
        const ncxItems = parseNcxToc(
          ncxDoc,
          ncxItem.resolvedPath,
          opfDir,
          spine,
        );
        if (ncxItems.length > 0) {
          nativeItems = ncxItems;
          nativeSource = 'ncx';
        }
      }
    }
  }

  // --- Auto-complete / generate TOC ---
  const readSpineDoc = async (spineItem: SpineItem): Promise<Document | null> => {
    const text = await readZipText(zip, spineItem.resolvedPath);
    return text ? parseXhtml(text) : null;
  };

  const toc = await completeOrGenerateToc({
    nativeItems,
    nativeSource,
    spine,
    manifestById,
    readSpineDoc,
  });

  attachTocTitlesToSpine(spine, toc.items);

  const metadata: EpubMetadata = {
    epubVersion,
    uniqueIdentifier,
    opfPath,
    title,
    titles,
    creators,
    authors,
    contributors,
    subjects,
    description: firstDc('description'),
    publisher: firstDc('publisher'),
    date,
    publishedDate: date,
    modifiedDate,
    language: languages[0],
    languages,
    identifiers,
    rights: firstDc('rights'),
    source: firstDc('source'),
    type: firstDc('type'),
    format: firstDc('format'),
    coverage: firstDc('coverage'),
    relation: firstDc('relation'),
    dcTags,
    metaTags,
    manifest,
    spine,
    guide,
    landmarks,
    cover,
    fileStats,
  };

  return {
    metadata,
    toc,
    spineCount: spine.length,
    coverBlob,
    coverDataUrl,
  };
}

function getAttrFromRecord(
  attrs: Record<string, string>,
  localName: string,
): string | undefined {
  if (attrs[localName] !== undefined) return attrs[localName];
  const suffix = `:${localName.toLowerCase()}`;
  for (const [k, v] of Object.entries(attrs)) {
    if (k.toLowerCase() === localName.toLowerCase() || k.toLowerCase().endsWith(suffix)) {
      return v;
    }
  }
  return undefined;
}
