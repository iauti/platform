'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { Placeholder } from '@tiptap/extensions';
import { markdownToPlainText, parseMarkdown, textExtensions, toMarkdown } from './schema';

export interface RichTextEditorProps {
  /** Markdown. */
  value?: string;
  onChange?: (markdown: string) => void;
  /** Shown when empty. Markdown is shown as plain text. */
  placeholder?: string;
  /** With a name, a hidden input carries the Markdown so the editor works inside a plain <form>. */
  name?: string;
  /** Minimum height of the editing area in lines. */
  minLines?: number;
  /** It grows with the text up to this many lines, then scrolls. Dragging the corner resizes it past this. */
  maxLines?: number;
  /** Submit the surrounding form on Cmd/Ctrl+Enter. */
  submitOnModEnter?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * WYSIWYG editing of IAUTI Platform text: bold, italic, links and lists, stored as Markdown.
 * Cmd/Ctrl+B, I and K work as usual.
 */
export function RichTextEditor({ value = '', onChange, placeholder, name, minLines = 3, maxLines = 16, submitOnModEnter, autoFocus, ariaLabel, className }: RichTextEditorProps) {
  const [markdown, setMarkdown] = useState(value);
  const last = useRef(value);
  const host = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const resized = useUserResized(body);
  const plainPlaceholder = placeholder ? markdownToPlainText(placeholder) : '';
  const placeholderRef = useRef(plainPlaceholder);
  placeholderRef.current = plainPlaceholder;
  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? 'end' : false,
    extensions: [...textExtensions(), Placeholder.configure({ placeholder: () => placeholderRef.current })],
    content: value ? parseMarkdown(value) : '',
    editorProps: {
      attributes: {
        class: 'platform-text outline-none',
        ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
        role: 'textbox',
        'aria-multiline': 'true',
      },
      handleKeyDown: (view, event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          if (editor) promptLink(editor);
          return true;
        }
        if (submitOnModEnter && (event.metaKey || event.ctrlKey) && event.key === 'Enter') {
          event.preventDefault();
          host.current?.closest('form')?.requestSubmit();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => {
      const md = e.isEmpty ? '' : toMarkdown(e.getJSON());
      last.current = md;
      setMarkdown(md);
      onChange?.(md);
    },
  });

  // Placeholder text changes with the language switcher.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr);
  }, [editor, plainPlaceholder]);

  // Outside changes (another language picked, a form reset) replace the content.
  useEffect(() => {
    if (!editor || value === last.current) return;
    last.current = value;
    setMarkdown(value);
    editor.commands.setContent(value ? parseMarkdown(value) : '', { emitUpdate: false });
  }, [editor, value]);

  return (
    <div ref={host} className={`overflow-hidden rounded-field border border-line-strong bg-surface focus-within:border-accent focus-within:shadow-focus ${className ?? ''}`}>
      <Toolbar editor={editor} />
      {/* Grows with the text between minLines and maxLines, then scrolls; resizable like a textarea. */}
      <div
        ref={body}
        className="resize-y overflow-y-auto px-4 py-3 text-body text-ink"
        style={{ minHeight: `calc(${minLines * 1.5}em + 1.5rem)`, maxHeight: resized ? 'none' : `calc(${maxLines * 1.5}em + 1.5rem)` }}
        onMouseDown={(e) => {
          // A click in the empty space below the text (after a resize) puts the cursor at the end.
          if (e.target === e.currentTarget && editor) {
            e.preventDefault();
            editor.commands.focus('end');
          }
        }}
      >
        <EditorContent editor={editor} />
      </div>
      {name ? <input type="hidden" name={name} value={markdown} /> : null}
    </div>
  );
}

/** True once the user drags the resize handle (the browser then sets an inline height). */
function useUserResized(ref: RefObject<HTMLDivElement | null>) {
  const [resized, setResized] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || resized) return;
    const watch = new MutationObserver(() => {
      if (el.style.height) setResized(true);
    });
    watch.observe(el, { attributes: true, attributeFilter: ['style'] });
    return () => watch.disconnect();
  }, [ref, resized]);
  return resized;
}

function promptLink(editor: Editor) {
  const previous = (editor.getAttributes('link').href as string | undefined) ?? '';
  const url = window.prompt('Link (leave empty to remove)', previous || 'https://');
  if (url === null) return;
  const chain = editor.chain().focus().extendMarkRange('link');
  if (!url.trim() || url.trim() === 'https://') chain.unsetLink().run();
  else chain.setLink({ href: url.trim() }).run();
}

function Toolbar({ editor }: { editor: Editor | null }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? { bold: e.isActive('bold'), italic: e.isActive('italic'), link: e.isActive('link'), bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList') }
        : null,
  });
  if (!editor || !state) return <div className="h-12 border-b border-line bg-surface-2" />;
  const buttons: { key: string; label: React.ReactNode; title: string; active: boolean; run: () => void }[] = [
    { key: 'bold', label: <b className="font-extrabold">B</b>, title: 'Bold (⌘B)', active: state.bold, run: () => editor.chain().focus().toggleBold().run() },
    { key: 'italic', label: <i className="font-serif">I</i>, title: 'Italic (⌘I)', active: state.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { key: 'link', label: '🔗', title: 'Link (⌘K)', active: state.link, run: () => promptLink(editor) },
    { key: 'bullet', label: '•', title: 'Bulleted list', active: state.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { key: 'ordered', label: '1.', title: 'Numbered list', active: state.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
  ];
  return (
    <div className="flex items-center gap-1 border-b border-line bg-surface-2 p-2" role="toolbar" aria-label="Formatting">
      {buttons.map((b) => (
        <button
          key={b.key}
          type="button"
          title={b.title}
          aria-label={b.title}
          aria-pressed={b.active}
          onMouseDown={(e) => e.preventDefault()}
          onClick={b.run}
          className={`inline-flex size-8 items-center justify-center rounded-control text-control font-semibold outline-none focus-visible:shadow-focus ${b.active ? 'bg-accent-soft text-accent-text' : 'text-body-2 hover:bg-track hover:text-ink'}`}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}
