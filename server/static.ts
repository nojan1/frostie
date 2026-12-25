import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.webmanifest']);

interface CachedFile {
  body: Buffer;
  etag: string;
  gzip?: Buffer;
  type: string;
}

/**
 * Serves the built app (dist/). Unknown paths fall back to index.html so links
 * like /p/<party> work. Files are read once and kept in memory (the app is a few MB).
 *
 * Caching: Vite's hashed /assets/ files and images requested with a content hash
 * (?v=…, see src/game/images.ts) never change, so browsers keep them for a year.
 * Everything else must be revalidated (ETag), so a changed file is picked up on
 * the next load instead of a stale copy being shown.
 */
export function createStaticHandler(root: string) {
  const cache = new Map<string, CachedFile | null>();

  async function load(path: string): Promise<CachedFile | null> {
    if (cache.has(path)) return cache.get(path)!;
    let file: CachedFile | null = null;
    try {
      if ((await stat(path)).isFile()) {
        const body = await readFile(path);
        const ext = extname(path);
        file = {
          body,
          etag: `"${createHash('sha1').update(body).digest('base64url').slice(0, 16)}"`,
          type: TYPES[ext] ?? 'application/octet-stream',
          gzip: COMPRESSIBLE.has(ext) && body.length > 1024 ? gzipSync(body) : undefined,
        };
      }
    } catch {
      /* missing */
    }
    cache.set(path, file);
    return file;
  }

  return async function serve(req: IncomingMessage, res: ServerResponse, pathname: string) {
    // Resolve inside root only.
    const target = normalize(join(root, decodeURIComponent(pathname)));
    if (target !== root && !target.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }

    let file = await load(target);
    let cacheControl = 'no-cache';
    if (file) {
      const versioned = pathname.startsWith('/images/') && /[?&]v=/.test(req.url ?? '');
      if (pathname.startsWith('/assets/') || versioned) cacheControl = 'public, max-age=31536000, immutable';
    } else if (extname(pathname) && pathname !== '/') {
      // A missing file with an extension is a real 404, not an app route.
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    } else {
      file = await load(join(root, 'index.html'));
      if (!file) {
        res.writeHead(500).end('App not built: run npm run build');
        return;
      }
    }

    if (req.headers['if-none-match'] === file.etag) {
      res.writeHead(304, { etag: file.etag, 'cache-control': cacheControl, vary: 'accept-encoding' }).end();
      return;
    }
    const useGzip = !!file.gzip && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    const body = useGzip ? file.gzip! : file.body;
    res.writeHead(200, {
      'content-type': file.type,
      'content-length': body.length,
      'cache-control': cacheControl,
      etag: file.etag,
      vary: 'accept-encoding',
      ...(useGzip ? { 'content-encoding': 'gzip' } : {}),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}
