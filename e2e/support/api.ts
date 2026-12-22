/** The public app API, as an SDK calls it: the project's public key in `x-platform-key`. */
import { API_URL } from './env.ts';

/** A real 1×1 PNG (the API sniffs the bytes, so a fake one would be a 415). */
export const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** A well-formed key no project has. */
export const FAKE_KEY = `ipk_${'0'.repeat(36)}`;

export const api = (path: string) => `${API_URL}${path}`;
export const keyHeader = (key: string, extra: Record<string, string> = {}) => ({ 'x-platform-key': key, ...extra });

export interface ReportBody {
  report: {
    id: string;
    message: string;
    kind?: 'bug' | 'idea' | 'question' | 'praise';
    attachments?: { filename: string; contentType: string; data: string }[];
    app?: Record<string, unknown>;
    device?: Record<string, unknown>;
  };
  installId?: string;
}

export function report(id: string, message: string, attachments = 0): ReportBody {
  return {
    report: {
      id,
      message,
      kind: 'bug',
      device: { platform: 'ios', os: '18.2', model: 'e2e' },
      app: { version: '1.0.0', build: '1' },
      attachments: Array.from({ length: attachments }, (_, n) => ({ filename: `shot-${n}.png`, contentType: 'image/png', data: PNG_1PX })),
    },
    installId: `${id}-install`,
  };
}
