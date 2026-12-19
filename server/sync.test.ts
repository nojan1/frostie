import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PartyConnection, SyncedDoc, type Op } from '../src/sync/client.ts';
import { startServer } from './app.ts';

type Counter = { n: number; log: string[] };
// oxlint-disable-next-line no-explicit-any
type Snapshot = Record<string, { version: number; data: any }>;

let base = '';
let close: () => Promise<void>;

beforeAll(async () => {
  const s = await startServer({ port: 0, dataDir: ':memory:' });
  const addr = s.server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  close = s.close;
});
afterAll(() => close());

const until = async (cond: () => boolean, ms = 2000) => {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

async function createParty(body: unknown = {}) {
  const res = await fetch(`${base}/api/parties`, { method: 'POST', body: JSON.stringify(body) });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/** A device: one counter document synced through a real WebSocket. */
function device(partyId: string, cached: ConstructorParameters<typeof SyncedDoc<Counter>>[0]['cached'] = null) {
  const saved: { cache?: unknown } = {};
  const doc = new SyncedDoc<Counter>({
    kind: 'game',
    initial: { n: 0, log: [] },
    normalize: (raw) => (raw ?? { n: 0, log: [] }) as Counter,
    persist: (c) => (saved.cache = c),
    cached,
  });
  const conn = new PartyConnection(partyId, [doc as never], { baseUrl: base });
  return { doc, conn, saved };
}

const add =
  (who: string): Op<Counter> =>
  (s) => ({ n: s.n + 1, log: [...s.log, who] });

describe('HTTP API', () => {
  it('creates a party with initial documents and returns them', async () => {
    const id = await createParty({ game: { n: 5, log: [] } });
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const snap = (await (await fetch(`${base}/api/parties/${id}`)).json()) as Snapshot;
    expect(snap.game).toEqual({ version: 1, data: { n: 5, log: [] } });
    expect(snap.campaign).toEqual({ version: 0, data: null });
  });

  it('404s for unknown or malformed party ids', async () => {
    expect((await fetch(`${base}/api/parties/AAAAAAAAAAAAAAAAAAAAAA`)).status).toBe(404);
    expect((await fetch(`${base}/api/parties/../../etc`)).status).toBe(404);
  });

  it('answers the health check', async () => {
    expect(await (await fetch(`${base}/healthz`)).text()).toBe('ok\n');
  });
});

describe('live sync', () => {
  it('sends changes from one device to another', async () => {
    const id = await createParty({ game: { n: 0, log: [] } });
    const a = device(id);
    const b = device(id);
    await a.conn.start();
    await b.conn.start();
    await until(() => a.conn.status === 'live' && b.conn.status === 'live');

    a.doc.apply(add('a'));
    await until(() => b.doc.view.n === 1);
    expect(b.doc.view.log).toEqual(['a']);
    await until(() => !a.doc.hasPending);
    a.conn.close();
    b.conn.close();
  });

  it('keeps both changes when two devices write at the same moment', async () => {
    const id = await createParty({ game: { n: 0, log: [] } });
    const a = device(id);
    const b = device(id);
    await a.conn.start();
    await b.conn.start();
    await until(() => a.conn.status === 'live' && b.conn.status === 'live');

    // Neither device has seen the other's change when it writes.
    a.doc.apply(add('a'));
    b.doc.apply(add('b'));
    a.doc.apply(add('a'));
    await until(() => a.doc.view.n === 3 && b.doc.view.n === 3 && !a.doc.hasPending && !b.doc.hasPending);
    expect(a.doc.view).toEqual(b.doc.view);
    expect([...a.doc.view.log].sort()).toEqual(['a', 'a', 'b']);
    a.conn.close();
    b.conn.close();
  });

  it('queues changes while offline and sends them after a reload', async () => {
    const id = await createParty({ game: { n: 0, log: [] } });
    // Device made changes offline and was reloaded before it could send them.
    const offline = device(id, { version: 1, confirmed: { n: 0, log: [] }, view: { n: 2, log: ['x', 'x'] }, dirty: true });
    expect(offline.doc.view.n).toBe(2);
    await offline.conn.start();
    await until(() => !offline.doc.hasPending);
    const snap = (await (await fetch(`${base}/api/parties/${id}`)).json()) as Snapshot;
    expect(snap.game).toEqual({ version: 2, data: { n: 2, log: ['x', 'x'] } });
    offline.conn.close();
  });

  it('keeps changes made while disconnected and sends them on reconnect', async () => {
    const id = await createParty({ game: { n: 0, log: [] } });
    const a = device(id);
    // Changes before the connection ever comes up.
    a.doc.apply(add('early'));
    expect(a.doc.hasPending).toBe(true);
    await a.conn.start();
    await until(() => a.conn.status === 'live' && !a.doc.hasPending);
    a.conn.close();
    // Changes after the connection has gone away.
    a.doc.apply(add('late'));
    expect(a.doc.hasPending).toBe(true);
    expect((a.saved.cache as { dirty: boolean }).dirty).toBe(true);
    const b = device(id, a.saved.cache as never);
    await b.conn.start();
    await until(() => !b.doc.hasPending);
    const snap = (await (await fetch(`${base}/api/parties/${id}`)).json()) as Snapshot;
    expect(snap.game.data.log).toEqual(['early', 'late']);
    b.conn.close();
  });

  it('applies changes directly in local mode', () => {
    const doc = new SyncedDoc<Counter>({
      kind: 'game',
      local: true,
      initial: { n: 0, log: [] },
      normalize: (raw) => raw as Counter,
      persist: () => {},
    });
    expect(doc.apply(add('x'))).toBe(true);
    expect(doc.hasPending).toBe(false);
    expect(doc.view.n).toBe(1);
  });

  it('uploads local data when the party document is empty', async () => {
    const id = await createParty({});
    const a = device(id, { version: 0, confirmed: { n: 7, log: [] }, view: { n: 7, log: [] }, dirty: false });
    await a.conn.start();
    await until(() => !a.doc.hasPending && a.conn.status === 'live');
    const snap = (await (await fetch(`${base}/api/parties/${id}`)).json()) as Snapshot;
    expect(snap.game.data).toEqual({ n: 7, log: [] });
    a.conn.close();
  });

  it('reports a party that does not exist', async () => {
    const a = device('AAAAAAAAAAAAAAAAAAAAAA');
    await a.conn.start();
    expect(a.conn.status).toBe('missing');
  });
});
