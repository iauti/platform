import { describe, expect, it } from 'vitest';
import { route } from '../middleware';

const env = { upstream: 'https://ref.supabase.co', secret: 's3cret' };
const req = (path: string, headers: Record<string, string> = {}) => new Request(`https://api.iautilabs.com${path}`, { headers });

describe('api.iautilabs.com', () => {
  it('forwards the app API with path and query to the backend', () => {
    const r = route(req('/functions/v1/platform-api/manifest?platform=ios'), env, '203.0.113.7');
    expect(r.kind).toBe('forward');
    if (r.kind !== 'forward') return;
    expect(r.url.toString()).toBe('https://ref.supabase.co/functions/v1/platform-api/manifest?platform=ios');
    expect(r.headers.get('x-iauti-client-ip')).toBe('203.0.113.7');
    expect(r.headers.get('x-iauti-proxy-secret')).toBe('s3cret');
  });

  it('forwards the bare API path', () => {
    expect(route(req('/functions/v1/platform-api'), env, '203.0.113.7').kind).toBe('forward');
  });

  it('keeps the caller headers but never what a caller claims as its IP or the secret', () => {
    const r = route(req('/functions/v1/platform-api/report', { authorization: 'Bearer ipk_x', 'x-iauti-client-ip': '1.1.1.1', 'x-iauti-proxy-secret': 'guess' }), env, undefined);
    if (r.kind !== 'forward') throw new Error(r.kind);
    expect(r.headers.get('authorization')).toBe('Bearer ipk_x');
    expect(r.headers.get('x-iauti-client-ip')).toBeNull();
    expect(r.headers.get('x-iauti-proxy-secret')).toBeNull();
  });

  it('forwards nothing else of the backend', () => {
    for (const path of ['/auth/v1/user', '/rest/v1/apps', '/storage/v1/object/x', '/functions/v1/billing', '/functions/v1/platform-apix']) {
      expect(route(req(path), env, '203.0.113.7').kind).toBe('not-found');
    }
  });

  it('serves update screen images from the public bucket', () => {
    const p = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';
    const r = route(req(`/images/${p}/k3x9q2-update.png`), env, '203.0.113.7');
    expect(r).toEqual({ kind: 'image', url: new URL(`https://ref.supabase.co/storage/v1/object/public/appops-images/${p}/k3x9q2-update.png`) });
    for (const path of [`/images/${p}/../x.png`, `/images/${p}/x.gif`, `/images/not-a-uuid/x.png`, `/images/${p}/a/b.png`, `/images/${p}/X.PNG`]) {
      expect(route(req(path), env, undefined).kind).toBe('not-found');
    }
    expect(route(new Request(`https://api.iautilabs.com/images/${p}/x.png`, { method: 'POST' }), env, undefined).kind).toBe('not-found');
  });

  it('answers a health check', () => {
    expect(route(req('/'), env, undefined).kind).toBe('health');
    expect(route(req('/health'), env, undefined).kind).toBe('health');
  });
});
