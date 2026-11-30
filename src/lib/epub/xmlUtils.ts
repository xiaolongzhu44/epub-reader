export function parseXml(xmlText: string): Document {
  const parser = new DOMParser();
  const sanitized = xmlText.replace(/^\uFEFF/, '');
  const xmlDoc = parser.parseFromString(sanitized, 'application/xml');
  if (!hasParserError(xmlDoc)) {
    return xmlDoc;
  }

  const textXmlDoc = parser.parseFromString(sanitized, 'text/xml');
  if (!hasParserError(textXmlDoc)) {
    return textXmlDoc;
  }

  return parser.parseFromString(sanitized, 'text/html');
}

export function parseXhtml(xhtmlText: string): Document {
  const parser = new DOMParser();
  const sanitized = xhtmlText.replace(/^\uFEFF/, '');
  const xhtmlDoc = parser.parseFromString(sanitized, 'application/xhtml+xml');
  if (!hasParserError(xhtmlDoc)) {
    return xhtmlDoc;
  }

  return parser.parseFromString(sanitized, 'text/html');
}

function hasParserError(doc: Document): boolean {
  return (
    doc.getElementsByTagName('parsererror').length > 0 ||
    doc.documentElement?.localName === 'parsererror'
  );
}

export function getLocalName(el: Element): string {
  if (el.localName) {
    return el.localName.toLowerCase();
  }
  const tag = el.tagName;
  const colonIdx = tag.indexOf(':');
  return (colonIdx === -1 ? tag : tag.slice(colonIdx + 1)).toLowerCase();
}

export function getElementsByLocalName(
  root: Document | Element,
  localName: string,
): Element[] {
  const target = localName.toLowerCase();
  const all = root.getElementsByTagName('*');
  const matches: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (getLocalName(el) === target) {
      matches.push(el);
    }
  }
  return matches;
}

export function getDirectChildrenByLocalName(
  parent: Element,
  localName: string,
): Element[] {
  const target = localName.toLowerCase();
  const matches: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (getLocalName(child) === target) {
      matches.push(child);
    }
  }
  return matches;
}

export function getFirstChildByLocalName(
  parent: Element,
  localName: string,
): Element | null {
  const target = localName.toLowerCase();
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (getLocalName(child) === target) {
      return child;
    }
  }
  return null;
}

export function getAttributesMap(el: Element): Record<string, string> {
  const map: Record<string, string> = {};
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    map[attr.name] = attr.value;
  }
  return map;
}

export function getAttrIgnoreNs(el: Element, localAttrName: string): string | undefined {
  const direct = el.getAttribute(localAttrName);
  if (direct !== null) return direct;

  const target = localAttrName.toLowerCase();
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    const name = attr.name.toLowerCase();
    const colonIdx = name.indexOf(':');
    const local = colonIdx === -1 ? name : name.slice(colonIdx + 1);
    if (local === target) {
      return attr.value;
    }
  }
  return undefined;
}
