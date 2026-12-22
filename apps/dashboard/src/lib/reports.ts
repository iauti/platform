export const STATUSES = ['new', 'open', 'replied', 'closed'] as const;
export type Status = (typeof STATUSES)[number];
export const isStatus = (s: unknown): s is Status => typeof s === 'string' && (STATUSES as readonly string[]).includes(s);

export const KIND_TONE = { bug: 'danger', idea: 'accent', question: 'info', praise: 'success' } as const;
export const kindTone = (k: string) => KIND_TONE[k as keyof typeof KIND_TONE] ?? 'neutral';

/** report.device is the SDK's ReportApp: { id, platform, version, build?, osVersion?, locale?, installSource? }. */
export function deviceOf(device: unknown): Record<string, string> {
  if (!device || typeof device !== 'object' || Array.isArray(device)) return {};
  return Object.fromEntries(
    Object.entries(device as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
      .map(([k, v]) => [k, String(v)]),
  );
}

export interface StoredAttachment { filename: string; contentType: string; bytes?: number; url?: string | null }

export function attachmentsOf(value: unknown): StoredAttachment[] {
  if (!Array.isArray(value)) return [];
  return value.filter((a): a is StoredAttachment => Boolean(a) && typeof a === 'object' && typeof (a as StoredAttachment).filename === 'string');
}

const PREFIX = 'storage://appops-attachments/';
/** `storage://appops-attachments/<path>` → `<path>`; anything else → null. */
export const storagePath = (url: string | null | undefined) => (url && url.startsWith(PREFIX) ? url.slice(PREFIX.length) : null);
