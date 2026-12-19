import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DocKind, VersionedDoc } from '../src/sync/protocol.ts';

export const DOC_KINDS: readonly DocKind[] = ['game', 'campaign'];

/** 16 random bytes as base64url: 22 characters, not guessable. */
export const newPartyId = () => randomBytes(16).toString('base64url');
export const isPartyId = (id: string) => /^[A-Za-z0-9_-]{22}$/.test(id);
export const isDocKind = (k: unknown): k is DocKind => typeof k === 'string' && (DOC_KINDS as string[]).includes(k);

export type PutResult = { ok: true; version: number } | { ok: false; current: VersionedDoc };

export class Store {
  private db: DatabaseSync;

  constructor(dataDir: string) {
    if (dataDir !== ':memory:') mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(dataDir === ':memory:' ? ':memory:' : join(dataDir, 'frosthaven.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS parties (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS documents (
        party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        version INTEGER NOT NULL,
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (party_id, kind)
      );
    `);
  }

  createParty(initial: Partial<Record<DocKind, unknown>>): string {
    const id = newPartyId();
    this.db.prepare('INSERT INTO parties (id) VALUES (?)').run(id);
    for (const kind of DOC_KINDS) {
      if (initial[kind] !== undefined) this.put(id, kind, 0, initial[kind]);
    }
    return id;
  }

  hasParty(id: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM parties WHERE id = ?').get(id);
  }

  get(id: string, kind: DocKind): VersionedDoc {
    const row = this.db.prepare('SELECT version, data FROM documents WHERE party_id = ? AND kind = ?').get(id, kind) as
      | { version: number; data: string }
      | undefined;
    return row ? { version: row.version, data: JSON.parse(row.data) } : { version: 0, data: null };
  }

  snapshot(id: string): Record<DocKind, VersionedDoc> {
    return { game: this.get(id, 'game'), campaign: this.get(id, 'campaign') };
  }

  /** Compare-and-set: only writes when baseVersion is the current version. */
  put(id: string, kind: DocKind, baseVersion: number, data: unknown): PutResult {
    const current = this.get(id, kind);
    if (current.version !== baseVersion) return { ok: false, current };
    const version = baseVersion + 1;
    this.db
      .prepare(
        `INSERT INTO documents (party_id, kind, version, data) VALUES (?, ?, ?, ?)
         ON CONFLICT (party_id, kind) DO UPDATE SET version = excluded.version, data = excluded.data, updated_at = datetime('now')`,
      )
      .run(id, kind, version, JSON.stringify(data));
    return { ok: true, version };
  }

  close() {
    this.db.close();
  }
}
