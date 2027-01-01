'use client';
import { lazy, Suspense, useEffect, useState } from 'react';
import { CodeBlock } from './code';

export interface JsonEditorProps {
  value: string;
  /** Left out (or readOnly), the box only shows the JSON. */
  onChange?: (value: string) => void;
  readOnly?: boolean;
  /** `dark` like the setup snippets, `light` like form fields. */
  tone?: 'light' | 'dark';
  minHeight?: string;
  maxHeight?: string;
  /** Accessible name. */
  label?: string;
  invalid?: boolean;
  className?: string;
}

const View = lazy(() => import('./json-editor-view'));

/**
 * JSON with colours (CodeMirror, loaded when the box first appears). Until then, and in the
 * server HTML, the same text shows as a plain code block, so nothing jumps and it is never empty.
 */
export function JsonEditor(props: JsonEditorProps) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const fallback = (
    <CodeBlock tone={props.tone === 'dark' ? 'dark' : 'light'} aria-label={props.label} className={`overflow-auto ${props.className ?? ''}`} style={{ minHeight: props.minHeight, maxHeight: props.maxHeight }}>
      {props.value}
    </CodeBlock>
  );
  if (!ready) return fallback;
  return <Suspense fallback={fallback}><View {...props} /></Suspense>;
}
