// Update screen images (spec §6.0) uploaded in the dashboard.
//
// Stored in the public `appops-images` bucket under `<project id>/<random>-<name>.<ext>` and
// served at https://api.iautilabs.com/images/<project id>/<file> (apps/api-proxy), so the
// manifest never names the backend. Names are random: a file never changes once uploaded.

export const IMAGE_BUCKET = 'appops-images';
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const IMAGE_ACCEPT = Object.keys(IMAGE_TYPES).join(',');

const base = () => (process.env.NEXT_PUBLIC_IMAGE_BASE ?? 'https://api.iautilabs.com/images').replace(/\/+$/, '');

/** Why a file can't be used, or null. */
export function imageProblem(file: { type: string; size: number }): string | null {
  if (!IMAGE_TYPES[file.type]) return 'Use a PNG, JPEG or WebP image.';
  if (file.size > IMAGE_MAX_BYTES) return `That image is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is 2 MB.`;
  return null;
}

/** The storage path for an upload: the project folder, a random prefix and a cleaned-up name. */
export function imagePath(project: string, file: { name: string; type: string }, random = crypto.randomUUID().slice(0, 8)): string {
  const stem = file.name.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `${project}/${random}${stem ? `-${stem}` : ''}.${IMAGE_TYPES[file.type] ?? 'png'}`;
}

/** The public https URL the apps load. */
export const imageUrl = (path: string) => `${base()}/${path}`;
