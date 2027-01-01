'use client';
import CodeMirror, { EditorView } from '@uiw/react-codemirror';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { linter, lintGutter } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import { syntax, syntaxLight } from '@iauti/platform-theme';
import { useMemo } from 'react';
import type { JsonEditorProps } from './json-editor';

// CodeMirror 6 with its JSON language: colours, folding, bracket matching and, when editable,
// parse errors marked on their line. Loaded on demand by JsonEditor; colours from the theme.

const palette = {
  dark: { key: syntax.function, string: syntax.string, number: syntax.number, literal: syntax.keyword, punctuation: syntax.punctuation, text: syntax.text },
  light: { key: syntaxLight.key, string: syntaxLight.string, number: syntaxLight.number, literal: syntaxLight.literal, punctuation: syntaxLight.punctuation, text: syntaxLight.text },
};

function extensionsFor(tone: 'light' | 'dark', editable: boolean) {
  const c = palette[tone];
  const highlight = HighlightStyle.define([
    { tag: tags.propertyName, color: c.key },
    { tag: tags.string, color: c.string },
    { tag: tags.number, color: c.number },
    { tag: [tags.bool, tags.null], color: c.literal },
    { tag: [tags.brace, tags.squareBracket, tags.separator, tags.punctuation], color: c.punctuation },
  ]);
  const look = EditorView.theme(
    {
      '&': { color: c.text, backgroundColor: tone === 'dark' ? 'var(--color-code-bg)' : 'var(--color-surface)', fontSize: 'var(--text-meta)', borderRadius: 'var(--radius-field)' },
      '&.cm-focused': { outline: 'none' },
      '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
      '.cm-content': { padding: '12px 0', caretColor: tone === 'dark' ? c.text : 'var(--color-ink)' },
      '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: tone === 'dark' ? syntax.comment : 'var(--color-faint)' },
      '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: tone === 'dark' ? 'color-mix(in srgb, var(--color-accent) 40%, transparent)' : 'var(--color-accent-soft)' },
    },
    { dark: tone === 'dark' },
  );
  return [json(), syntaxHighlighting(highlight), look, EditorView.lineWrapping, ...(editable ? [linter(jsonParseLinter()), lintGutter()] : [])];
}

export default function JsonEditorView({ value, onChange, readOnly = false, tone = 'light', minHeight, maxHeight, label, invalid, className = '' }: JsonEditorProps) {
  const extensions = useMemo(() => extensionsFor(tone, !readOnly), [tone, readOnly]);
  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      editable={!readOnly}
      extensions={extensions}
      theme="none"
      minHeight={minHeight}
      maxHeight={maxHeight}
      aria-label={label}
      basicSetup={{ lineNumbers: !readOnly, foldGutter: true, highlightActiveLine: false, highlightActiveLineGutter: false, autocompletion: false, searchKeymap: true }}
      className={`overflow-hidden rounded-field border ${invalid ? 'border-danger-field' : tone === 'dark' ? 'border-transparent' : 'border-line-strong'} ${readOnly ? '' : 'focus-within:border-accent focus-within:shadow-focus'} ${className}`}
    />
  );
}
