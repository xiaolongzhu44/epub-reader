import type { HighlightLocator, NoteHighlight } from '../types/epub';

interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

function collectTextSegments(root: HTMLElement): {
  segments: TextSegment[];
  fullText: string;
} {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const segments: TextSegment[] = [];
  let offset = 0;
  let current = walker.nextNode();
  const parts: string[] = [];

  while (current) {
    const textNode = current as Text;
    const len = textNode.data.length;
    if (len > 0) {
      segments.push({
        node: textNode,
        start: offset,
        end: offset + len,
      });
      parts.push(textNode.data);
      offset += len;
    }
    current = walker.nextNode();
  }

  return { segments, fullText: parts.join('') };
}

function buildElementPath(root: HTMLElement, target: Node): string {
  const indices: number[] = [];
  let node: Node | null = target.nodeType === Node.TEXT_NODE ? target.parentNode : target;

  while (node && node !== root) {
    const parent = node.parentNode;
    if (!parent) break;
    const children = Array.from(parent.childNodes);
    const idx = children.indexOf(node as ChildNode);
    indices.unshift(idx);
    node = parent;
  }

  return indices.join('/');
}

function getGlobalOffset(
  segments: TextSegment[],
  targetNode: Node,
  nodeOffset: number
): number | null {
  if (targetNode.nodeType === Node.TEXT_NODE) {
    const seg = segments.find((s) => s.node === targetNode);
    if (!seg) return null;
    return seg.start + Math.min(nodeOffset, seg.node.data.length);
  }

  // Element node boundary: find first text node at or after childNodes[nodeOffset]
  const child = targetNode.childNodes[nodeOffset];
  if (child) {
    const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
    const first =
      child.nodeType === Node.TEXT_NODE ? child : walker.nextNode();
    if (first) {
      const seg = segments.find((s) => s.node === first);
      if (seg) return seg.start;
    }
  }

  // Fallback: last text node inside targetNode
  const walker = document.createTreeWalker(targetNode, NodeFilter.SHOW_TEXT);
  let last: Node | null = null;
  let cur = walker.nextNode();
  while (cur) {
    last = cur;
    cur = walker.nextNode();
  }
  if (last) {
    const seg = segments.find((s) => s.node === last);
    if (seg) return seg.end;
  }

  return null;
}

export function extractSelectionLocator(
  root: HTMLElement,
  range: Range
): { quote: string; locator: HighlightLocator } | null {
  if (!root.contains(range.commonAncestorContainer)) {
    return null;
  }

  const rawText = range.toString();
  const quote = rawText.trim();
  if (!quote) return null;

  const { segments, fullText } = collectTextSegments(root);
  const rawStart = getGlobalOffset(segments, range.startContainer, range.startOffset);
  const rawEnd = getGlobalOffset(segments, range.endContainer, range.endOffset);

  if (rawStart === null || rawEnd === null || rawEnd <= rawStart) {
    return null;
  }

  // Trim leading/trailing whitespace offsets to align with trimmed quote
  const leadingSpaces = rawText.length - rawText.trimStart().length;
  const trailingSpaces = rawText.length - rawText.trimEnd().length;
  const startOffset = Math.min(rawEnd, rawStart + leadingSpaces);
  const endOffset = Math.max(startOffset, rawEnd - trailingSpaces);

  const prefixStart = Math.max(0, startOffset - 32);
  const suffixEnd = Math.min(fullText.length, endOffset + 32);

  return {
    quote: fullText.slice(startOffset, endOffset) || quote,
    locator: {
      startOffset,
      endOffset,
      containerPath: buildElementPath(root, range.commonAncestorContainer),
      quotePrefix: fullText.slice(prefixStart, startOffset),
      quoteSuffix: fullText.slice(endOffset, suffixEnd),
    },
  };
}

export function clearRenderedHighlights(root: HTMLElement): void {
  const marks = root.querySelectorAll('mark[data-highlight-id]');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

function resolveHighlightOffsets(
  fullText: string,
  note: NoteHighlight
): { start: number; end: number } | null {
  const quote = note.quote;
  if (!quote) return null;

  const loc = note.locator;
  if (loc && loc.endOffset > loc.startOffset && loc.endOffset <= fullText.length) {
    const slice = fullText.slice(loc.startOffset, loc.endOffset);
    if (slice === quote || slice.trim() === quote.trim()) {
      return { start: loc.startOffset, end: loc.endOffset };
    }
  }

  if (loc && (loc.quotePrefix || loc.quoteSuffix)) {
    const pattern = `${loc.quotePrefix}${quote}${loc.quoteSuffix}`;
    const idx = fullText.indexOf(pattern);
    if (idx !== -1) {
      const start = idx + loc.quotePrefix.length;
      return { start, end: start + quote.length };
    }
  }

  // Fallback: find occurrence closest to expected startOffset
  const expectedStart = loc?.startOffset ?? 0;
  let bestIdx = -1;
  let bestDist = Infinity;
  let searchFrom = 0;

  while (searchFrom < fullText.length) {
    const idx = fullText.indexOf(quote, searchFrom);
    if (idx === -1) break;
    const dist = Math.abs(idx - expectedStart);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = idx;
    }
    searchFrom = idx + Math.max(1, quote.length);
  }

  if (bestIdx !== -1) {
    return { start: bestIdx, end: bestIdx + quote.length };
  }

  return null;
}

export function applyHighlightsToDom(
  root: HTMLElement,
  highlights: NoteHighlight[]
): void {
  clearRenderedHighlights(root);

  const inlineHighlights = highlights.filter(
    (h) => !h.isStandaloneNote && h.quote.trim().length > 0
  );
  if (inlineHighlights.length === 0) return;

  const { fullText } = collectTextSegments(root);

  // Resolve all ranges first against the clean text
  const resolved = inlineHighlights
    .map((item) => {
      const range = resolveHighlightOffsets(fullText, item);
      return range ? { item, start: range.start, end: range.end } : null;
    })
    .filter((v): v is { item: NoteHighlight; start: number; end: number } => v !== null)
    .sort((a, b) => b.start - a.start); // Apply from back to front so earlier offsets stay valid

  for (const entry of resolved) {
    const { segments } = collectTextSegments(root);
    const { item, start, end } = entry;

    for (let i = segments.length - 1; i >= 0; i--) {
      const seg = segments[i];
      if (seg.end <= start || seg.start >= end) continue;

      const sliceStart = Math.max(0, start - seg.start);
      const sliceEnd = Math.min(seg.node.data.length, end - seg.start);
      if (sliceEnd <= sliceStart) continue;

      let targetNode = seg.node;
      if (sliceEnd < targetNode.data.length) {
        targetNode.splitText(sliceEnd);
      }
      if (sliceStart > 0) {
        targetNode = targetNode.splitText(sliceStart);
      }

      const mark = document.createElement('mark');
      mark.className = `epub-highlight epub-highlight--${item.color}${
        item.noteText.trim() ? ' epub-highlight--has-note' : ''
      }`;
      mark.dataset.highlightId = item.id;
      mark.title = item.noteText.trim() ? item.noteText : item.quote;

      const parent = targetNode.parentNode;
      if (parent) {
        parent.insertBefore(mark, targetNode);
        mark.appendChild(targetNode);
      }
    }
  }
}

export function flashHighlightElement(root: HTMLElement, highlightId: string): void {
  const el = root.querySelector<HTMLElement>(
    `mark[data-highlight-id="${CSS.escape(highlightId)}"]`
  );
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('epub-highlight--flash');
  setTimeout(() => {
    el.classList.remove('epub-highlight--flash');
  }, 1600);
}
