import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder, type EditorState, type Text } from '@codemirror/state';
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view';

/**
 * Same stack as the editor stylesheet. Nested highlight spans inside a
 * fenced block do not carry `tags.monospace`, and `.cm-line span` forces
 * `font-family: inherit`, so the monospace font has to live on the line.
 */
export const codeFontFamily =
  "'Fira Mono', 'Source Code Pro', 'JetBrains Mono', 'DejaVu Sans Mono', 'Liberation Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

export type CodeFontSpan = { from: number; to: number };

export type CodeFontRanges = {
  codeLines: number[];
  inlineCode: CodeFontSpan[];
};

const CODE_LINE_NODES = new Set(['FencedCode', 'CodeBlock']);

const codeLineMark = Decoration.line({ class: 'cm-velog-code-line' });
const inlineCodeMark = Decoration.mark({ class: 'cm-velog-inline-code' });

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Line starts whose content or trailing break overlaps [from, to). */
function lineStartsTouching(doc: Text, from: number, to: number): number[] {
  if (from >= to) return [];
  const docLength = doc.length;
  const start = clamp(from, 0, docLength);
  const end = clamp(to, 0, docLength);
  if (start >= end) return [];

  const starts: number[] = [];
  let line = doc.lineAt(start);
  while (line.from < end) {
    const extentEnd = line.number < doc.lines ? line.to + 1 : docLength;
    if (extentEnd > start) starts.push(line.from);
    if (line.number === doc.lines || line.to + 1 >= end) break;
    line = doc.line(line.number + 1);
  }
  return starts;
}

/**
 * Line starts covered by fenced or indented code, plus inline-code ranges.
 * `ranges` limits the scan (visible ranges). A node that only partly overlaps
 * a range still contributes the lines of that overlap; positions are clamped
 * to the document.
 */
export function collectCodeFontRanges(state: EditorState, ranges?: readonly CodeFontSpan[]): CodeFontRanges {
  const doc = state.doc;
  const docLength = doc.length;
  const scan = ranges ?? [{ from: 0, to: docLength }];
  const lineStarts = new Set<number>();
  const seenInline = new Set<string>();
  const inlineCode: CodeFontSpan[] = [];

  const tree = syntaxTree(state);
  for (const range of scan) {
    const rangeFrom = clamp(range.from, 0, docLength);
    const rangeTo = clamp(range.to, 0, docLength);
    if (rangeFrom >= rangeTo) continue;

    tree.iterate({
      from: rangeFrom,
      to: rangeTo,
      enter(node) {
        const nodeFrom = clamp(node.from, 0, docLength);
        const nodeTo = clamp(node.to, 0, docLength);
        if (nodeFrom >= nodeTo || nodeTo <= rangeFrom || nodeFrom >= rangeTo) return;

        if (CODE_LINE_NODES.has(node.name)) {
          const overlapFrom = Math.max(nodeFrom, rangeFrom);
          const overlapTo = Math.min(nodeTo, rangeTo);
          for (const lineStart of lineStartsTouching(doc, overlapFrom, overlapTo)) lineStarts.add(lineStart);
          return false;
        }

        if (node.name === 'InlineCode') {
          const key = `${nodeFrom}:${nodeTo}`;
          if (!seenInline.has(key)) {
            seenInline.add(key);
            inlineCode.push({ from: nodeFrom, to: nodeTo });
          }
          return false;
        }
      },
    });
  }

  inlineCode.sort((a, b) => a.from - b.from || a.to - b.to);
  return { codeLines: [...lineStarts].sort((a, b) => a - b), inlineCode };
}

/** Decorations for `collectCodeFontRanges`, ordered for `RangeSetBuilder`. */
export function buildCodeFontDecorations(state: EditorState, ranges?: readonly CodeFontSpan[]): DecorationSet {
  const { codeLines, inlineCode } = collectCodeFontRanges(state, ranges);
  const builder = new RangeSetBuilder<Decoration>();
  let lineIndex = 0;
  let inlineIndex = 0;

  while (lineIndex < codeLines.length || inlineIndex < inlineCode.length) {
    const lineAt = lineIndex < codeLines.length ? codeLines[lineIndex] : Number.POSITIVE_INFINITY;
    const inline = inlineIndex < inlineCode.length ? inlineCode[inlineIndex] : null;
    // Line marks use a smaller startSide than mark decorations, so at a shared
    // position the line decoration has to be inserted first.
    if (inline && inline.from < lineAt) {
      builder.add(inline.from, inline.to, inlineCodeMark);
      inlineIndex += 1;
      continue;
    }
    builder.add(lineAt, lineAt, codeLineMark);
    lineIndex += 1;
  }

  return builder.finish();
}

function rangesFor(view: EditorView): readonly CodeFontSpan[] {
  return view.visibleRanges.length > 0 ? view.visibleRanges : [{ from: 0, to: view.state.doc.length }];
}

class CodeFontHighlighter {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = buildCodeFontDecorations(view.state, rangesFor(view));
  }

  update(update: ViewUpdate) {
    if (
      update.docChanged ||
      update.viewportChanged ||
      syntaxTree(update.startState) !== syntaxTree(update.state)
    ) {
      this.decorations = buildCodeFontDecorations(update.state, rangesFor(update.view));
    }
  }
}

export const codeFontPlugin = ViewPlugin.fromClass(CodeFontHighlighter, {
  decorations: (value) => value.decorations,
});
