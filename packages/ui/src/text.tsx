'use client';
import { createContext, useContext } from 'react';

/**
 * The few words the components say themselves. English by default; an app passes its own
 * (translated) words once, near the root, with <UiTextProvider>.
 */
export interface UiText {
  copy: string;
  copied: string;
  copySnippet: string;
  install: string;
  setUp: string;
  nothingYet: string;
  noMatch: string;
  /** "Use <value>" for a typed value that isn't in the list; `value` is already styled. */
  useValue: (value: React.ReactNode) => React.ReactNode;
  remove: (label: string) => string;
  noCheckIns: string;
  fileUpload: string;
  fileHint: string;
  fileRead: (name: string) => string;
  fileTooLarge: (name: string, kb: number) => string;
  fileNotText: (name: string) => string;
}

export const ENGLISH: UiText = {
  copy: 'Copy',
  copied: 'Copied',
  copySnippet: 'Copy snippet',
  install: 'Install',
  setUp: 'Set up',
  nothingYet: 'Nothing yet.',
  noMatch: 'No match',
  useValue: (value) => <>Use {value}</>,
  remove: (label) => `Remove ${label}`,
  noCheckIns: 'No check-ins in this range.',
  fileUpload: 'Upload file',
  fileHint: 'or drop the file on the field, or paste its text',
  fileRead: (name) => `Read ${name}`,
  fileTooLarge: (name, kb) => `${name} is larger than ${kb} KB. Pick the key or JSON file itself.`,
  fileNotText: (name) => `${name} is not a text file.`,
};

const Context = createContext<UiText>(ENGLISH);

export function UiTextProvider({ value, children }: { value: UiText; children: React.ReactNode }) {
  return <Context value={value}>{children}</Context>;
}

export const useUiText = () => useContext(Context);

/** "Nothing yet." in the app's language; a client leaf so server-rendered tables can use it. */
export function NothingYet() {
  return <>{useUiText().nothingYet}</>;
}
