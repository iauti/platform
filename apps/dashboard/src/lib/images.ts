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

/** Why a file can't be used (a `Media.errors` message key and its values), or null. */
export type ImageProblem = { key: 'type' } | { key: 'size'; mb: number };
export function imageProblem(file: { type: string; size: number }): ImageProblem | null {
  if (!IMAGE_TYPES[file.type]) return { key: 'type' };
  if (file.size > IMAGE_MAX_BYTES) return { key: 'size', mb: Math.round((file.size / 1024 / 1024) * 10) / 10 };
  return null;
}

/** The storage path for an upload: the project folder, a random prefix and a cleaned-up name. */
export function imagePath(project: string, file: { name: string; type: string }, random = crypto.randomUUID().slice(0, 8)): string {
  const stem = file.name.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `${project}/${random}${stem ? `-${stem}` : ''}.${IMAGE_TYPES[file.type] ?? 'png'}`;
}

/** The public https URL the apps load. */
export const imageUrl = (path: string) => `${base()}/${path}`;

/** Every `image` the manifest names (platforms and rules), to mark uploads that are in use. */
export function imagesIn(manifest: unknown): Set<string> {
  const found = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (k === 'image' && typeof x === 'string') found.add(x);
      else walk(x);
    }
  };
  walk(manifest);
  return found;
}
