import { challengePending } from '@/lib/api/challenge';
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

export type CodeMirrorEditorHandle = {
  applyCommand: (command: MarkdownCommand) => void;
  insertImageFile: (file: File) => void;
  focus: () => void;
  isEditingLastLine: () => boolean;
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
  const editedLastLine = useRef(false);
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
      isEditingLastLine() {
        const view = viewRef.current;
        if (!view?.hasFocus || !editedLastLine.current) return false;
        const { doc, selection } = view.state;
        return selection.main.empty && doc.lineAt(selection.main.head).number === doc.lines;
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
        { HighlightStyle, syntaxHighlighting },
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
            if (!update.docChanged) return;
            const { doc, selection } = update.state;
            editedLastLine.current = !applyingExternal.current && doc.lineAt(selection.main.head).number === doc.lines;
            if (!applyingExternal.current) onChangeRef.current(doc.toString());
          }),
          EditorView.domEventHandlers({
            paste(event, current) {
              const files = imageFilesFromTransfer(event.clipboardData);
              if (files.length === 0) return false;
              event.preventDefault();
              insertFilesRef.current(current, files);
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
