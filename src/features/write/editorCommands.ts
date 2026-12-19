export type TextRange = {
  from: number;
  to: number;
};

export type TextEdit = {
  text: string;
  selection: TextRange;
};

export type HeadingLevel = 1 | 2 | 3 | 4;

export type MarkdownCommand =
  | { type: 'heading'; level: HeadingLevel }
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'strike' }
  | { type: 'blockquote' }
  | { type: 'codeblock' }
  | { type: 'link'; url: string }
  | { type: 'image'; url: string; alt?: string };

const TEXT_PLACEHOLDER = '텍스트';
const CODE_PLACEHOLDER = '코드를 입력하세요';
const LINK_PLACEHOLDER = '링크텍스트';

export function normalizeRange(text: string, selection: TextRange): TextRange {
  const max = text.length;
  const start = clamp(selection.from, 0, max);
  const end = clamp(selection.to, 0, max);
  return start <= end ? { from: start, to: end } : { from: end, to: start };
}

export function toggleHeading(text: string, selection: TextRange, level: HeadingLevel): TextEdit {
  const range = normalizeRange(text, selection);
  const start = lineStart(text, range.from);
  const end = lineEnd(text, range.from);
  const line = text.slice(start, end);
  const match = /^(#{1,6}) ([\s\S]*)$/.exec(line);
  const currentLevel = match ? match[1].length : 0;
  const content = match ? match[2] : line;
  const removing = currentLevel === level;
  const nextLine = removing ? content : `${'#'.repeat(level)} ${content}`;
  const next = text.slice(0, start) + nextLine + text.slice(end);
  const oldPrefix = match ? match[1].length + 1 : 0;
  const nextPrefix = removing ? 0 : level + 1;
  const offset = clamp(range.from - start - oldPrefix, 0, content.length);
  const cursor = start + nextPrefix + offset;
  return { text: next, selection: { from: cursor, to: cursor } };
}

export function toggleBold(text: string, selection: TextRange): TextEdit {
  return toggleWrap(text, selection, '**', TEXT_PLACEHOLDER);
}

export function toggleItalic(text: string, selection: TextRange): TextEdit {
  return toggleWrap(text, selection, '_', TEXT_PLACEHOLDER);
}

export function toggleStrike(text: string, selection: TextRange): TextEdit {
  return toggleWrap(text, selection, '~~', TEXT_PLACEHOLDER);
}

export function toggleBlockquote(text: string, selection: TextRange): TextEdit {
  const range = normalizeRange(text, selection);
  const start = lineStart(text, range.from);
  const endAnchor = range.from === range.to ? range.from : range.to - 1;
  const end = lineEnd(text, endAnchor);
  const lines = text.slice(start, end).split('\n');
  const allQuoted = lines.every((line) => line.startsWith('> '));
  const nextLines = allQuoted
    ? lines.map((line) => line.slice(2))
    : lines.map((line) => (line.startsWith('> ') ? line : `> ${line}`));
  const nextBlock = nextLines.join('\n');
  const next = text.slice(0, start) + nextBlock + text.slice(end);
  return { text: next, selection: { from: start, to: start + nextBlock.length } };
}

export function toggleCodeBlock(text: string, selection: TextRange): TextEdit {
  const range = normalizeRange(text, selection);
  const selected = text.slice(range.from, range.to);
  const fenced = /^```[^\n]*\n([\s\S]*?)\n```$/.exec(selected);
  if (fenced) {
    const inner = fenced[1] ?? '';
    const next = text.slice(0, range.from) + inner + text.slice(range.to);
    return { text: next, selection: { from: range.from, to: range.from + inner.length } };
  }

  const open = '```\n';
  const close = '\n```';
  if (
    range.from >= open.length &&
    range.to + close.length <= text.length &&
    text.slice(range.from - open.length, range.from) === open &&
    text.slice(range.to, range.to + close.length) === close
  ) {
    const next = text.slice(0, range.from - open.length) + selected + text.slice(range.to + close.length);
    const from = range.from - open.length;
    return { text: next, selection: { from, to: from + selected.length } };
  }

  const inner = selected.length > 0 ? selected : CODE_PLACEHOLDER;
  const inserted = `${open}${inner}${close}`;
  const next = text.slice(0, range.from) + inserted + text.slice(range.to);
  const from = range.from + open.length;
  return { text: next, selection: { from, to: from + inner.length } };
}

export function insertLink(text: string, selection: TextRange, url: string): TextEdit {
  const range = normalizeRange(text, selection);
  const selected = text.slice(range.from, range.to);
  const label = selected.length > 0 ? selected : LINK_PLACEHOLDER;
  const inserted = `[${label}](${url})`;
  const next = text.slice(0, range.from) + inserted + text.slice(range.to);
  if (selected.length === 0) {
    return {
      text: next,
      selection: { from: range.from + 1, to: range.from + 1 + label.length },
    };
  }
  const cursor = range.from + inserted.length;
  return { text: next, selection: { from: cursor, to: cursor } };
}

export function insertImage(text: string, selection: TextRange, url: string, alt = ''): TextEdit {
  const range = normalizeRange(text, selection);
  const selected = text.slice(range.from, range.to);
  const label = selected.length > 0 ? selected : alt;
  const inserted = `![${label}](${url})`;
  const next = text.slice(0, range.from) + inserted + text.slice(range.to);
  const cursor = range.from + inserted.length;
  return { text: next, selection: { from: cursor, to: cursor } };
}

export function applyMarkdownCommand(
  text: string,
  selection: TextRange,
  command: MarkdownCommand,
): TextEdit {
  switch (command.type) {
    case 'heading':
      return toggleHeading(text, selection, command.level);
    case 'bold':
      return toggleBold(text, selection);
    case 'italic':
      return toggleItalic(text, selection);
    case 'strike':
      return toggleStrike(text, selection);
    case 'blockquote':
      return toggleBlockquote(text, selection);
    case 'codeblock':
      return toggleCodeBlock(text, selection);
    case 'link':
      return insertLink(text, selection, command.url);
    case 'image':
      return insertImage(text, selection, command.url, command.alt);
    default:
      return { text, selection: normalizeRange(text, selection) };
  }
}

function toggleWrap(text: string, selection: TextRange, marker: string, placeholder: string): TextEdit {
  const range = normalizeRange(text, selection);
  const selected = text.slice(range.from, range.to);

  if (range.from === range.to) {
    const inserted = `${marker}${placeholder}${marker}`;
    const next = text.slice(0, range.from) + inserted + text.slice(range.to);
    const from = range.from + marker.length;
    return { text: next, selection: { from, to: from + placeholder.length } };
  }

  if (isWrapped(selected, marker)) {
    const inner = selected.slice(marker.length, selected.length - marker.length);
    const next = text.slice(0, range.from) + inner + text.slice(range.to);
    return { text: next, selection: { from: range.from, to: range.from + inner.length } };
  }

  if (surroundedBy(text, range.from, range.to, marker)) {
    const next =
      text.slice(0, range.from - marker.length) + selected + text.slice(range.to + marker.length);
    const from = range.from - marker.length;
    return { text: next, selection: { from, to: from + selected.length } };
  }

  const inserted = `${marker}${selected}${marker}`;
  const next = text.slice(0, range.from) + inserted + text.slice(range.to);
  const from = range.from + marker.length;
  return { text: next, selection: { from, to: from + selected.length } };
}

function isWrapped(selected: string, marker: string): boolean {
  return (
    selected.length >= marker.length * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  );
}

function surroundedBy(text: string, from: number, to: number, marker: string): boolean {
  if (from < marker.length || to + marker.length > text.length) return false;
  if (text.slice(from - marker.length, from) !== marker) return false;
  if (text.slice(to, to + marker.length) !== marker) return false;
  const markerChar = marker[0];
  if (text[from - marker.length - 1] === markerChar) return false;
  if (text[to + marker.length] === markerChar) return false;
  return true;
}

function lineStart(text: string, index: number): number {
  const clamped = clamp(index, 0, text.length);
  return text.lastIndexOf('\n', Math.max(0, clamped - 1)) + 1;
}

function lineEnd(text: string, index: number): number {
  const clamped = clamp(index, 0, text.length);
  const found = text.indexOf('\n', clamped);
  return found === -1 ? text.length : found;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
