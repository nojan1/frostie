#!/usr/bin/env node
// Writes src/data/images.generated.json: a short content hash for every file in
// public/images. The app adds it to image URLs (?v=<hash>), so a changed image
// always gets a new URL and browsers never show a stale cached copy.
// Run automatically by import-data; run by hand after changing public/images.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');

export function imageVersions(dir = join(root, 'public', 'images')) {
  const out = {};
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) walk(path);
      else out[relative(dir, path).split(sep).join('/')] = createHash('sha1').update(readFileSync(path)).digest('hex').slice(0, 10);
    }
  };
  walk(dir);
  return out;
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  const versions = imageVersions();
  writeFileSync(join(root, 'src', 'data', 'images.generated.json'), JSON.stringify(versions, null, 0) + '\n');
  console.log(`Wrote src/data/images.generated.json (${Object.keys(versions).length} images)`);
}
