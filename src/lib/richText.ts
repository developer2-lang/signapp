const ALLOWED_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'br',
  'span',
  'div',
  'p',
]);

const ALLOWED_STYLES = new Set([
  'font-weight',
  'font-style',
  'font-family',
  'font-size',
  'text-decoration',
  'text-decoration-line',
  'color',
  'background-color',
  'letter-spacing',
  'text-transform',
]);

export function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeStyle(raw: string): string {
  const safe: string[] = [];
  raw.split(';').forEach((decl) => {
    const idx = decl.indexOf(':');
    if (idx === -1) return;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!ALLOWED_STYLES.has(prop)) return;
    if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) return;
    if (val) safe.push(`${prop}: ${val}`);
  });
  return safe.join('; ');
}

function sanitizeNode(node: Node, outDoc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return outDoc.createTextNode(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as HTMLElement;
  let tag = el.tagName.toLowerCase();

  // Map legacy <font color="..." face="..."> produced by execCommand into <span>
  if (tag === 'font') {
    const span = outDoc.createElement('span');
    const color = el.getAttribute('color');
    const face = el.getAttribute('face');
    if (color && !/javascript:|expression/i.test(color)) {
      span.style.color = color;
    }
    if (face && !/javascript:|expression/i.test(face)) {
      span.style.fontFamily = face;
    }
    el.childNodes.forEach((child) => {
      const s = sanitizeNode(child, outDoc);
      if (s) span.appendChild(s);
    });
    return span;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const frag = outDoc.createDocumentFragment();
    el.childNodes.forEach((child) => {
      const s = sanitizeNode(child, outDoc);
      if (s) frag.appendChild(s);
    });
    return frag;
  }

  if (tag === 'strike') tag = 's';
  const clean = outDoc.createElement(tag);
  const rawStyle = el.getAttribute('style');
  if (rawStyle) {
    const safeStyle = sanitizeStyle(rawStyle);
    if (safeStyle) clean.setAttribute('style', safeStyle);
  }
  el.childNodes.forEach((child) => {
    const s = sanitizeNode(child, outDoc);
    if (s) clean.appendChild(s);
  });
  return clean;
}

export function sanitizeRichHtml(html: string): string {
  if (!html) return '';
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = parsed.body.firstChild;
  if (!root) return '';

  const outDoc = document.implementation.createHTMLDocument('');
  const container = outDoc.createElement('div');
  root.childNodes.forEach((child) => {
    const s = sanitizeNode(child, outDoc);
    if (s) container.appendChild(s);
  });
  return container.innerHTML;
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const el = doc.body.firstChild as HTMLElement | null;
  if (!el) return '';
  const walk = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? '';
    if (n.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = (n as HTMLElement).tagName.toLowerCase();
    if (tag === 'br') return '\n';
    let inner = '';
    n.childNodes.forEach((c) => {
      inner += walk(c);
    });
    if (tag === 'div' || tag === 'p') return inner + '\n';
    return inner;
  };
  return walk(el).replace(/\n$/, '');
}

export function getElementHtml(el: { text?: string; richHtml?: string }): string {
  if (el.richHtml != null && el.richHtml.length > 0) {
    return sanitizeRichHtml(el.richHtml);
  }
  return escapeHtmlText(el.text ?? '').replace(/\n/g, '<br>');
}

export function hasTextSelection(): boolean {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
  return sel.toString().length > 0;
}

export type InlineFormatCommand =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikeThrough'
  | 'foreColor'
  | 'hiliteColor'
  | 'fontName'
  | 'removeFormat';

/**
 * Find the currently focused rich-text container that holds the selection.
 */
export function activeRichContainer(): HTMLElement | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const node = sel.anchorNode;
  const el = node?.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node?.parentElement;
  if (!el) return null;
  return el.closest('[data-te-richtext="true"]') as HTMLElement | null;
}

/**
 * Remember the last non-collapsed selection inside ANY Template Editor
 * rich-text box so toolbar dropdowns / color pickers (which steal focus) still
 * format ONLY the highlighted words.
 */
let lastSelection: { container: HTMLElement; elementId: string | null; range: Range } | null = null;

export function captureRichSelection(elementId: string | null): void {
  const container = activeRichContainer();
  const sel = window.getSelection();
  if (container && sel && !sel.isCollapsed && sel.rangeCount > 0) {
    lastSelection = {
      container,
      elementId,
      range: sel.getRangeAt(0).cloneRange(),
    };
  }
}

export function clearCapturedSelection(): void {
  lastSelection = null;
}

export function getActiveOrSavedSelection(
  elementId: string,
): { container: HTMLElement; range: Range } | null {
  const liveContainer = activeRichContainer();
  const sel = window.getSelection();
  if (liveContainer && sel && !sel.isCollapsed && sel.rangeCount > 0) {
    return { container: liveContainer, range: sel.getRangeAt(0).cloneRange() };
  }
  if (
    lastSelection &&
    lastSelection.elementId === elementId &&
    document.contains(lastSelection.container)
  ) {
    return { container: lastSelection.container, range: lastSelection.range.cloneRange() };
  }
  return null;
}

/**
 * Apply an inline CSS style (e.g. fontFamily, fontSize, color, backgroundColor)
 * cleanly to ONLY the currently selected range by wrapping in a <span>.
 */
export function wrapRangeWithStyle(
  container: HTMLElement,
  range: Range,
  styles: Record<string, string>,
): string {
  const sel = window.getSelection();
  if (!sel) return sanitizeRichHtml(container.innerHTML);
  sel.removeAllRanges();
  sel.addRange(range);

  const span = document.createElement('span');
  Object.entries(styles).forEach(([k, v]) => {
    span.style.setProperty(k, v);
  });

  const fragment = range.extractContents();
  span.appendChild(fragment);
  range.insertNode(span);

  // Keep the newly formatted span highlighted so the user can stack styles
  // (e.g. pick handwriting font -> increase size -> underline -> change color).
  const nextRange = document.createRange();
  nextRange.selectNodeContents(span);
  sel.removeAllRanges();
  sel.addRange(nextRange);

  return sanitizeRichHtml(container.innerHTML);
}

/**
 * Transform ONLY the selected text case (upper / lower / title).
 */
export function transformRangeCase(
  container: HTMLElement,
  range: Range,
  mode: 'upper' | 'lower' | 'title',
): string {
  const raw = range.toString();
  const next =
    mode === 'upper'
      ? raw.toUpperCase()
      : mode === 'lower'
        ? raw.toLowerCase()
        : raw.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  const sel = window.getSelection();
  if (!sel) return sanitizeRichHtml(container.innerHTML);
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand('insertText', false, next);
  return sanitizeRichHtml(container.innerHTML);
}
