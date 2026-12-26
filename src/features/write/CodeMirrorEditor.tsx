import { challengePending } from '@/lib/api/challenge';
import { pastedEmbed } from '@/lib/markdown/embed';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { EditorView } from '@codemirror/view';
import { applyMarkdownCommand, type MarkdownCommand, type TextEdit, type TextRange } from './editorCommands';
import {
  IMAGE_UPLOAD_AUTH_MESSAGE,
  imageFilesFromTransfer,
  pastedImageEdit,
  uploadPostImage,
} from './imageUpload';
import styles from './CodeMirrorEditor.module.css';

type PreviewAnchor = 'caret' | 'edit' | { x: number; y: number };

export type EditorCursor = {
  editing: boolean;
  line: number;
  progress: number;
  y: number;
  atEnd: boolean;
};

export type CodeMirrorEditorHandle = {
  applyCommand: (command: MarkdownCommand) => void;
  insertImageFile: (file: File) => void;
  focus: () => void;
  getCursor: () => EditorCursor | null;
  onCursorActivity: (listener: () => void) => () => void;
};

type CodeMirrorEditorProps = {
  value: string;
  postId?: string | null;
  onChange: (value: string) => void;
  onUploadChange: (delta: number) => void;
  onUploadError?: (message: string) => void;
  ref?: Ref<CodeMirrorEditorHandle>;
};

export function CodeMirrorEditor({ value, postId, onChange, onUploadError, onUploadChange, ref }: CodeMirrorEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const valueRef = useRef(value);
  const postIdRef = useRef(postId ?? null);
  const onChangeRef = useRef(onChange);
  const onUploadErrorRef = useRef(onUploadError);
  const applyingExternal = useRef(false);
  const previewAnchor = useRef<PreviewAnchor>('caret');
  const cursorListener = useRef<(() => void) | null>(null);
  const insertFilesRef = useRef<(view: EditorView, files: File[], coords?: { x: number; y: number }) => void>(
    () => {},
  );
  const [booted, setBooted] = useState(false);

  valueRef.current = value;
  postIdRef.current = postId ?? null;
  onChangeRef.current = onChange;
  onUploadErrorRef.current = onUploadError;

  insertFilesRef.current = (view, files, coords) => {
    onUploadChange(1);
    void insertImageFiles(view, files, coords, () => viewRef.current, postIdRef, (message) => {
      const report = onUploadErrorRef.current;
      if (report) {
        report(message);
        return;
      }
      if (typeof window !== 'undefined') window.alert(message);
    }).finally(() => onUploadChange(-1));
  };

  useImperativeHandle(
    ref,
    () => ({
      applyCommand(command) {
        const view = viewRef.current;
        if (!view) return;
        dispatchEdit(view, applyMarkdownCommand(view.state.doc.toString(), selectionOf(view), command));
      },
      insertImageFile(file) {
        const view = viewRef.current;
        if (!view) return;
        insertFilesRef.current(view, [file]);
      },
      getCursor() {
        const view = viewRef.current;
        if (!view) return null;
        return previewCursor(view, previewAnchor.current);
      },
      onCursorActivity(listener) {
        cursorListener.current = listener;
        return () => { cursorListener.current = null; };
      },
      focus() {
        viewRef.current?.focus();
      },
    }),
    [],
  );

  useEffect(() => {
    const parent = hostRef.current;
    if (!parent) return;
    let cancelled = false;
    let view: EditorView | null = null;

    void (async () => {
      const [
        { EditorState },
        { EditorView, keymap, placeholder },
        { markdownEditing },
        { defaultKeymap, history, historyKeymap },
        { HighlightStyle, syntaxHighlighting, syntaxTree },
        { tags },
        { codeFontFamily, codeFontPlugin },
      ] = await Promise.all([
        import('@codemirror/state'),
        import('@codemirror/view'),
        import('./codeLanguages'),
        import('@codemirror/commands'),
        import('@codemirror/language'),
        import('@lezer/highlight'),
        import('./codeFontDecorations'),
      ]);
      if (cancelled || !hostRef.current) return;

      const highlight = HighlightStyle.define([
        {
          tag: tags.monospace,
          fontFamily: codeFontFamily,
        },
        { tag: tags.heading1, fontSize: '2.5rem', fontWeight: '800', lineHeight: '1.5' },
        { tag: tags.heading2, fontSize: '2rem', fontWeight: '700', lineHeight: '1.5' },
        { tag: tags.heading3, fontSize: '1.5rem', fontWeight: '700', lineHeight: '1.5' },
        { tag: tags.heading4, fontSize: '1.3125rem', fontWeight: '700', lineHeight: '1.5' },
        { tag: tags.strong, fontWeight: '700' },
        { tag: tags.emphasis, fontStyle: 'italic' },
        { tag: tags.strikethrough, textDecoration: 'line-through' },
        { tag: tags.link, color: 'var(--primary1)' },
        // Prism colors from tokens.css. CSS variables follow [data-theme='dark']
        // without rebuilding the editor. Markdown marks stay body color.
        { tag: tags.keyword, color: 'var(--cm-code-keyword)' },
        { tag: [tags.string, tags.special(tags.string)], color: 'var(--cm-code-string)' },
        { tag: tags.comment, color: 'var(--cm-code-comment)' },
        { tag: [tags.number, tags.bool, tags.null], color: 'var(--cm-code-literal)' },
        { tag: [tags.typeName, tags.className], color: 'var(--cm-code-function)' },
        {
          tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
          color: 'var(--cm-code-function)',
        },
        { tag: tags.variableName, color: 'var(--cm-code-variable)' },
        { tag: tags.special(tags.variableName), color: 'var(--cm-code-regexp)' },
        { tag: [tags.propertyName, tags.attributeName], color: 'var(--cm-code-literal)' },
        { tag: tags.tagName, color: 'var(--cm-code-tag)' },
        { tag: [tags.operator, tags.function(tags.punctuation)], color: 'var(--cm-code-operator)' },
        { tag: [tags.punctuation, tags.bracket], color: 'var(--cm-code-punctuation)' },
        { tag: tags.regexp, color: 'var(--cm-code-regexp)' },
        { tag: tags.meta, color: 'var(--cm-code-comment)' },
        { tag: tags.processingInstruction, color: 'var(--text1)' },
        { tag: tags.atom, color: 'var(--text1)' },
      ]);

      const doc = valueRef.current;
      const state = EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [
          history(),
          markdownEditing(),
          syntaxHighlighting(highlight),
          codeFontPlugin,
          placeholder('당신의 이야기를 적어보세요...'),
          EditorView.lineWrapping,
          EditorView.coveredMargins.of((view) => {
            // Keep keyboard navigation and selections below the sticky toolbar.
            const toolbar = view.dom.ownerDocument.getElementById('toolbar');
            return toolbar ? { elt: toolbar, top: toolbar.getBoundingClientRect().bottom } : null;
          }),
          EditorView.theme({
            '&': { backgroundColor: 'transparent', color: 'var(--text1)' },
            '&.cm-focused': { outline: 'none' },
            '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text1)' },
          }),
          keymap.of([
            {
              key: 'Mod-b',
              preventDefault: true,
              run: (current) => {
                dispatchEdit(current, applyMarkdownCommand(current.state.doc.toString(), selectionOf(current), { type: 'bold' }));
                return true;
              },
            },
            {
              key: 'Mod-i',
              preventDefault: true,
              run: (current) => {
                dispatchEdit(
                  current,
                  applyMarkdownCommand(current.state.doc.toString(), selectionOf(current), { type: 'italic' }),
                );
                return true;
              },
            },
            {
              key: 'Tab',
              preventDefault: true,
              run: (current) => {
                current.dispatch(current.state.replaceSelection('  '));
                return true;
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (applyingExternal.current) return;
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
            if (update.docChanged || update.selectionSet || update.focusChanged) {
              previewAnchor.current = update.docChanged ? 'edit' : 'caret';
              cursorListener.current?.();
            }
          }),
          EditorView.domEventObservers({
            wheel(event) {
              if (!event.deltaY || event.ctrlKey) return;
              // Resolve the line after the browser has scrolled, including momentum.
              previewAnchor.current = { x: event.clientX, y: event.clientY };
              cursorListener.current?.();
            },
            scroll(event, current) {
              if (event.type === 'scroll' && (typeof previewAnchor.current === 'object' || current.hasFocus)) {
                cursorListener.current?.();
              }
            },
          }),
          EditorView.domEventHandlers({
            click() {
              // A click on the current caret can resume following after a manual scroll.
              previewAnchor.current = 'caret';
              cursorListener.current?.();
            },
            paste(event, current) {
              const files = imageFilesFromTransfer(event.clipboardData);
              if (files.length) {
                event.preventDefault();
                insertFilesRef.current(current, files);
                return true;
              }
              const snippet = pastedEmbed(event.clipboardData?.getData('text/plain') ?? '');
              if (!snippet) return false;
              const { state } = current;
              const { from, to } = state.selection.main;
              const line = state.doc.lineAt(from);
              if (state.selection.ranges.length !== 1 || from !== line.from || to !== line.to) return false;
              const cursor = syntaxTree(state).resolve(from, 1).cursor();
              do {
                if (cursor.name === 'FencedCode' || cursor.name === 'CodeBlock') return false;
              } while (cursor.parent());
              event.preventDefault();
              const before = line.number > 1 && state.doc.line(line.number - 1).length ? '\n' : '';
              const after = line.number < state.doc.lines && state.doc.line(line.number + 1).length ? '\n' : '';
              current.dispatch({ ...state.replaceSelection(before + snippet + after), userEvent: 'input.paste' });
              return true;
            },
            drop(event, current) {
              const files = imageFilesFromTransfer(event.dataTransfer);
              if (files.length === 0) return false;
              event.preventDefault();
              insertFilesRef.current(current, files, { x: event.clientX, y: event.clientY });
              return true;
            },
            dragover(event) {
              const types = event.dataTransfer?.types;
              if (!types || !Array.from(types).includes('Files')) return false;
              event.preventDefault();
              return true;
            },
          }),
        ],
      });

      view = new EditorView({ state, parent: hostRef.current });
      viewRef.current = view;
      syncDoc(view, valueRef.current, applyingExternal);
      setBooted(true);
    })();

    return () => {
      cancelled = true;
      view?.destroy();
      viewRef.current = null;
      setBooted(false);
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    syncDoc(view, value, applyingExternal);
  }, [value]);

  return (
    <div className={styles.host} data-write-editor>
      {!booted && value.length === 0 ? (
        <p className={styles.fallback}>당신의 이야기를 적어보세요...</p>
      ) : null}
      <div ref={hostRef} className={styles.mount} />
    </div>
  );
}

function previewCursor(view: EditorView, anchor: PreviewAnchor): EditorCursor | null {
  const pointer = typeof anchor === 'object' ? anchor : null;
  if (!pointer && !view.hasFocus) return null;
  const { doc, selection } = view.state;
  const hit = pointer ? view.posAndSideAtCoords(pointer) : null;
  if (pointer && !hit) return null;

  let head = hit?.pos ?? selection.main.head;
  let assoc = hit?.assoc ?? selection.main.assoc;
  let line = doc.lineAt(head);
  // Empty separators have no rendered line. Anchor the preceding text at its
  // own screen position so scrolling across a blank line won't move backwards.
  if (pointer && !line.length && line.number > 1) {
    line = doc.line(line.number - 1);
    head = line.to;
    assoc = -1;
  }
  const caret = view.coordsAtPos(head, assoc < 0 ? -1 : 1);
  if (!caret) return null;
  return {
    editing: anchor === 'edit',
    line: line.number,
    y: (caret.top + caret.bottom) / 2,
    progress: (head - line.from) / Math.max(1, line.length),
    atEnd: !pointer && head === doc.length,
  };
}

function selectionOf(view: EditorView): TextRange {
  const range = view.state.selection.main;
  return { from: range.from, to: range.to };
}

function dispatchEdit(view: EditorView, edit: TextEdit) {
  const current = view.state.doc.toString();
  const from = clamp(edit.selection.from, 0, edit.text.length);
  const to = clamp(edit.selection.to, 0, edit.text.length);
  view.dispatch({
    ...(current === edit.text ? {} : { changes: { from: 0, to: current.length, insert: edit.text } }),
    selection: { anchor: from, head: to },
    scrollIntoView: true,
  });
  view.focus();
}

function syncDoc(view: EditorView, value: string, applyingExternal: { current: boolean }) {
  const current = view.state.doc.toString();
  if (current === value) return;
  applyingExternal.current = true;
  view.dispatch({
    changes: { from: 0, to: current.length, insert: value },
    selection: { anchor: value.length },
  });
  applyingExternal.current = false;
}

async function insertImageFiles(
  view: EditorView,
  files: File[],
  coords: { x: number; y: number } | undefined,
  getView: () => EditorView | null,
  postIdRef: { current: string | null },
  onUploadError: (message: string) => void,
) {
  if (coords) {
    const pos = view.posAtCoords(coords);
    if (pos != null) view.dispatch({ selection: { anchor: pos } });
  }

  for (const file of files) {
    if (challengePending()) break;
    const active = getView();
    if (!active) break;
    const blobUrl = URL.createObjectURL(file);
    const selection = selectionOf(active);
    const selected = active.state.doc.sliceString(selection.from, selection.to);
    dispatchEdit(
      active,
      applyMarkdownCommand(active.state.doc.toString(), selection, {
        type: 'image',
        url: blobUrl,
        alt: 'image',
      }),
    );
    let uploaded: string | null = null;
    try {
      uploaded = await uploadPostImage(file, postIdRef.current);
    } catch (cause) {
      uploaded = null;
      onUploadError(cause instanceof Error && cause.message ? cause.message : IMAGE_UPLOAD_AUTH_MESSAGE);
    }
    const latest = getView();
    if (latest) {
      const edit = pastedImageEdit(latest.state.doc.toString(), blobUrl, uploaded, selected);
      if (edit) latest.dispatch({ changes: edit });
    }
    URL.revokeObjectURL(blobUrl);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
