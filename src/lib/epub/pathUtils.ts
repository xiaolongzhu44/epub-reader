const MEDIA_TYPES: Record<string, string> = {
  '.xhtml': 'application/xhtml+xml',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.xml': 'application/xml',
  '.opf': 'application/oebps-package+xml',
  '.ncx': 'application/x-dtbncx+xml',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.ogg': 'audio/ogg',
  '.smil': 'application/smil+xml',
};

export function normalizeZipPath(rawPath: string): string {
  const replaced = rawPath.replace(/\\/g, '/').trim();
  const segments = replaced.split('/');
  const resolved: string[] = [];

  for (const segment of segments) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (resolved.length > 0) {
        resolved.pop();
      }
      continue;
    }
    resolved.push(segment);
  }

  return resolved.join('/');
}

export function getDirName(filePath: string): string {
  const normalized = normalizeZipPath(filePath);
  const idx = normalized.lastIndexOf('/');
  return idx === -1 ? '' : normalized.slice(0, idx);
}

export function getBaseName(filePath: string): string {
  const normalized = normalizeZipPath(filePath);
  const idx = normalized.lastIndexOf('/');
  const base = idx === -1 ? normalized : normalized.slice(idx + 1);
  return base.replace(/\.[^.]+$/, '');
}

export function splitHref(href: string): { cleanHref: string; fragment?: string } {
  const hashIdx = href.indexOf('#');
  if (hashIdx === -1) {
    return { cleanHref: href };
  }
  const cleanHref = href.slice(0, hashIdx);
  const fragment = href.slice(hashIdx + 1);
  return {
    cleanHref,
    fragment: fragment ? safeDecodeURIComponent(fragment) : undefined,
  };
}

export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function resolveRelativePath(
  baseFilePath: string,
  relativeHref: string,
): { path: string; fragment?: string } {
  const trimmed = relativeHref.trim();
  if (!trimmed) {
    return { path: normalizeZipPath(baseFilePath) };
  }
  if (trimmed.startsWith('#')) {
    return {
      path: normalizeZipPath(baseFilePath),
      fragment: safeDecodeURIComponent(trimmed.slice(1)) || undefined,
    };
  }

  const { cleanHref, fragment } = splitHref(trimmed);
  if (cleanHref.startsWith('/')) {
    return {
      path: normalizeZipPath(cleanHref),
      fragment,
    };
  }

  const dir = getDirName(baseFilePath);
  const joined = dir ? `${dir}/${cleanHref}` : cleanHref;
  return {
    path: normalizeZipPath(joined),
    fragment,
  };
}

export function isExternalOrDataUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('#')) return true;
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(trimmed);
}

export function guessMediaType(filePath: string): string {
  const lower = filePath.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return 'application/octet-stream';
  const ext = lower.slice(dotIdx);
  return MEDIA_TYPES[ext] ?? 'application/octet-stream';
}

export function uint8ArrayToDataUrl(bytes: Uint8Array, mediaType: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  const base64 = btoa(binary);
  return `data:${mediaType};base64,${base64}`;
}
