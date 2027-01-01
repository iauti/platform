// IAUTI Platform's building blocks: React components styled with Tailwind classes that use the
// theme's names (@iauti/platform-theme). No routing and no i18n library: link components stay in
// the app, and the few words components say come from <UiTextProvider> (English by default).
export { Button, type ButtonLook } from './button';
export { Card, CardBody, CardFoot, Stat } from './card';
export { Code, CodeBlock, type CodeTokens } from './code';
export { CopyButton } from './copy-button';
export { DropZone, filesOf, useFilePicker } from './drop-zone';
export { Field, Input, Select, Textarea } from './field';
export { FileTextarea, MAX_TEXT_FILE_BYTES, readTextFile, type TextFileError } from './file-textarea';
export { JsonEditor, type JsonEditorProps } from './json-editor';
export { Logo } from './logo';
export { EmptyState, ErrorNote, Notice } from './notice';
export { Picker, MultiPicker, type PickerOption } from './picker';
export { Chip, Count, Pill } from './pill';
export { SdkSnippets, type SdkSnippet } from './sdk-snippets';
export { Segmented, segmentedGroup, segmentedOption, type SegmentedLook, type SegmentedOption } from './segmented';
export { StackedArea, type StackedSeries } from './stacked-area';
export { Table } from './table';
export { ENGLISH, NothingYet, UiTextProvider, useUiText, type UiText } from './text';
export * from './styles';
