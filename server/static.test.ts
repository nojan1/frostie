import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { imageVersions } from '../scripts/image-versions.mjs';
import versions from '../src/data/images.generated.json' with { type: 'json' };
import { startServer } from './app.ts';

let base = '';
let dir = '';
let close: () => Promise<void>;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'fh-static-'));
  mkdirSync(join(dir, 'images', 'modifiers'), { recursive: true });
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(dir, 'images', 'modifiers', 'plus1.webp'), 'card');
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  const s = await startServer({ port: 0, dataDir: ':memory:', staticDir: dir });
  const addr = s.server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  close = s.close;
});
afterAll(async () => {
  await close();
  rmSync(dir, { recursive: true, force: true });
});

describe('static file caching', () => {
  it('lets browsers keep hashed assets and versioned images for good', async () => {
    for (const path of ['/assets/index-abc123.js', '/images/modifiers/plus1.webp?v=1234567890']) {
      const res = await fetch(base + path);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toContain('immutable');
    }
  });

  it('makes browsers revalidate unversioned images, and answers 304 when unchanged', async () => {
    const res = await fetch(`${base}/images/modifiers/plus1.webp`);
    expect(res.headers.get('cache-control')).toBe('no-cache');
    const etag = res.headers.get('etag');
    expect(etag).toBeTruthy();
    const again = await fetch(`${base}/images/modifiers/plus1.webp`, { headers: { 'if-none-match': etag! } });
    expect(again.status).toBe(304);
  });

  it('serves the app for party links', async () => {
    const res = await fetch(`${base}/p/AAAAAAAAAAAAAAAAAAAAAA`);
    expect(await res.text()).toContain('<title>app</title>');
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });
});

describe('image versions', () => {
  it('match the files in public/images (run `npm run image-versions` after changing images)', () => {
    expect(versions).toEqual(imageVersions());
  });
});
