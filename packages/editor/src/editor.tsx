'use client';
import { useEffect, useRef, useState } from 'react';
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
export function RichTextEditor({ value = '', onChange, placeholder, name, minLines = 3, submitOnModEnter, autoFocus, ariaLabel, className }: RichTextEditorProps) {
  const [markdown, setMarkdown] = useState(value);
  const last = useRef(value);
  const host = useRef<HTMLDivElement>(null);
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
        style: `min-height: ${minLines * 1.5}em`,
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
    <div ref={host} className={`rounded-md border border-line bg-white focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20 ${className ?? ''}`}>
      <Toolbar editor={editor} />
      <EditorContent editor={editor} className="px-3 py-2 text-sm text-gray-900" />
      {name ? <input type="hidden" name={name} value={markdown} /> : null}
    </div>
  );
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
  if (!editor || !state) return <div className="h-8 border-b border-line" />;
  const buttons: { key: string; label: React.ReactNode; title: string; active: boolean; run: () => void }[] = [
    { key: 'bold', label: <b>B</b>, title: 'Bold (⌘B)', active: state.bold, run: () => editor.chain().focus().toggleBold().run() },
    { key: 'italic', label: <i className="font-serif">I</i>, title: 'Italic (⌘I)', active: state.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { key: 'link', label: '🔗', title: 'Link (⌘K)', active: state.link, run: () => promptLink(editor) },
    { key: 'bullet', label: '•', title: 'Bulleted list', active: state.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { key: 'ordered', label: '1.', title: 'Numbered list', active: state.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
  ];
  return (
    <div className="flex items-center gap-0.5 border-b border-line px-1.5 py-1" role="toolbar" aria-label="Formatting">
      {buttons.map((b) => (
        <button
          key={b.key}
          type="button"
          title={b.title}
          aria-label={b.title}
          aria-pressed={b.active}
          onMouseDown={(e) => e.preventDefault()}
          onClick={b.run}
          className={`min-w-7 rounded px-1.5 py-0.5 text-sm ${b.active ? 'bg-accent-soft text-accent' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}
