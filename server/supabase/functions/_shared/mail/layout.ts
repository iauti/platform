// Generated from packages/mail/src/layout.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** The frame every mail shares: a light card with the product name, the body and a footer. */
import { brand } from './brand.ts';
import type { Locale } from './locale.ts';

const c = brand.colors;

export const escapeHtml = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Only http(s) links go into a mail; anything else becomes the dashboard. */
export const safeUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : brand.dashboardUrl);

export interface Block {
  /** Paragraphs of plain text (escaped). */
  paragraphs: string[];
  action?: { label: string; url: string };
  /** A one-time code shown large above the action (sign-in mail). */
  code?: string;
  /** A highlighted note (warnings). */
  note?: string;
  /** Why this mail came and how to stop it. */
  footer?: string;
  footerLink?: { label: string; url: string };
}

/** `locale` sets `<html lang>`; the text itself comes in that language from the template. */
export function renderHtml(title: string, b: Block, locale: Locale = 'en'): string {
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${c['body-2']}">${escapeHtml(t)}</p>`;
  const action = b.action
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 24px"><tr><td style="border-radius:999px;background:${c.accent}"><a href="${escapeHtml(safeUrl(b.action.url))}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:700;color:${c['on-accent']};text-decoration:none;border-radius:999px">${escapeHtml(b.action.label)}</a></td></tr></table>`
    : '';
  const code = b.code
    ? `<p style="margin:0 0 24px;padding:16px;border-radius:12px;background:${c.ground};border:1px solid ${c.line};text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;line-height:40px;font-weight:800;letter-spacing:8px;color:${c.ink}">${escapeHtml(b.code)}</p>`
    : '';
  const note = b.note ? `<p style="margin:0 0 16px;padding:12px 16px;border-radius:12px;background:${c['warn-bg']};color:${c['warn-fg']};font-size:14px;line-height:22px">${escapeHtml(b.note)}</p>` : '';
  const footerLink = b.footerLink ? ` <a href="${escapeHtml(safeUrl(b.footerLink.url))}" style="color:${c['accent-text']}">${escapeHtml(b.footerLink.label)}</a>` : '';
  const footer = b.footer ? `<p style="margin:24px 0 0;font-size:12px;line-height:18px;color:${c.muted}">${escapeHtml(b.footer)}${footerLink}</p>` : '';
  return `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:${c.ground};font-family:${brand.font}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${c.ground}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px">
<tr><td style="padding:0 4px 16px;font-size:15px;font-weight:800;color:${c.ink}">${escapeHtml(brand.product)}</td></tr>
<tr><td style="background:${c.surface};border:1px solid ${c.line};border-radius:20px;padding:32px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:800;color:${c.ink}">${escapeHtml(title)}</h1>
${b.paragraphs.map(p).join('\n')}
${code}${note}${action}${footer}
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;color:${c.muted}">${escapeHtml(brand.product)} · iautilabs.com</td></tr>
</table></td></tr></table>
</body></html>`;
}

export function renderText(title: string, b: Block): string {
  const lines = [title, '', ...b.paragraphs.flatMap((t) => [t, ''])];
  if (b.code) lines.push(b.code, '');
  if (b.note) lines.push(b.note, '');
  if (b.action) lines.push(`${b.action.label}: ${safeUrl(b.action.url)}`, '');
  if (b.footer) lines.push('--', b.footerLink ? `${b.footer} ${b.footerLink.label}: ${safeUrl(b.footerLink.url)}` : b.footer);
  return lines.join('\n').trimEnd() + '\n';
}
