import { describe, expect, it } from 'vitest';
import { imagePath, imageProblem, imagesIn, imageUrl } from '../src/lib/images';
import { displayName, formatBytes } from '../src/components/media';

const project = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';
// Must match apps/api-proxy's IMAGE pattern, or the apps get a 404.
const SERVED = /^[0-9a-f-]{36}\/[a-z0-9-]{1,64}\.(?:png|jpe?g|webp)$/;

describe('update screen image uploads', () => {
  it('takes PNG, JPEG and WebP up to 2 MB', () => {
    expect(imageProblem({ type: 'image/png', size: 2 * 1024 * 1024 })).toBeNull();
    expect(imageProblem({ type: 'image/webp', size: 10 })).toBeNull();
    expect(imageProblem({ type: 'image/gif', size: 10 })).toEqual({ key: 'type' });
    expect(imageProblem({ type: 'image/jpeg', size: 3.5 * 1024 * 1024 })).toEqual({ key: 'size', mb: 3.5 });
  });

  it('stores under the project folder with a random, URL-safe name the proxy serves', () => {
    expect(imagePath(project, { name: 'Neue Version (Ü2).PNG', type: 'image/png' }, 'a1b2c3d4')).toBe(`${project}/a1b2c3d4-neue-version-u2.png`);
    expect(imagePath(project, { name: '☃.jpeg', type: 'image/jpeg' }, 'a1b2c3d4')).toBe(`${project}/a1b2c3d4.jpg`);
    const long = imagePath(project, { name: `${'x'.repeat(200)}.webp`, type: 'image/webp' });
    for (const p of [long, imagePath(project, { name: 'Update screen.png', type: 'image/png' })]) expect(p).toMatch(SERVED);
  });

  it('links through api.iautilabs.com, never the backend', () => {
    expect(imageUrl(`${project}/a.png`)).toBe(`https://api.iautilabs.com/images/${project}/a.png`);
  });

  it('finds the images the manifest uses, in platforms and rules', () => {
    const m = { platforms: { ios: { image: 'https://a/1.png', rules: [{ image: 'https://a/2.png' }] }, android: { latest: '1.0' } }, notices: [{ title: { en: 'image' } }] };
    expect([...imagesIn(m)].sort()).toEqual(['https://a/1.png', 'https://a/2.png']);
    expect(imagesIn(null).size).toBe(0);
  });

  it('shows the file name without the random prefix, and sizes people read', () => {
    expect(displayName('a1b2c3d4-update-screen.png')).toBe('update-screen.png');
    expect(displayName('a1b2c3d4.jpg')).toBe('image.jpg');
    expect(formatBytes(34104)).toBe('33 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatBytes(1.5 * 1024 * 1024, 'de')).toBe('1,5 MB');
  });
});
