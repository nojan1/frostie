// Live sync between devices.
//
// A SyncedDoc holds the last state the server confirmed plus a queue of local
// changes ("ops", functions from state to state) that the server hasn't
// accepted yet. The UI shows the ops applied on top of the confirmed state, so
// every tap is instant. One write is in flight at a time:
//   ack      -> the server accepted it; drop those ops from the queue
//   update   -> another device wrote; re-apply our queued ops on top
//   conflict -> someone wrote first; same as update, then send again
// While offline the queue grows and is flushed on reconnect. Across a page
// reload the queue is stored as one "replace with my state" op.
//
// Without a connection (local mode) ops apply directly and nothing is queued.

import type { ClientMessage, DocKind, ServerMessage, VersionedDoc } from './protocol.ts';

export type Op<T> = (state: T) => T;
type Put = Extract<ClientMessage, { type: 'put' }>;
type Listener = (remote: boolean) => void;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Cached {
  version: number;
  confirmed: unknown;
  view: unknown;
  dirty: boolean;
}

let nextRequestId = 1;

export class SyncedDoc<T> {
  readonly kind: DocKind;
  view: T;
  private confirmed: T;
  private confirmedVersion = 0;
  private pending: Op<T>[] = [];
  private inFlight?: { requestId: number; count: number; baseVersion: number; json: string };
  private listeners = new Set<Listener>();
  private sender?: (msg: Put) => boolean;
  private normalize: (raw: unknown) => T;
  private persist: (cached: Cached) => void;
  private local: boolean;

  constructor(opts: {
    kind: DocKind;
    /** Local mode: changes are final immediately, nothing is queued for a server. */
    local?: boolean;
    initial: T;
    normalize: (raw: unknown) => T;
    persist: (cached: Cached) => void;
    cached?: Cached | null;
  }) {
    this.kind = opts.kind;
    this.normalize = opts.normalize;
    this.persist = opts.persist;
    this.local = !!opts.local;
    const c = opts.cached;
    this.confirmed = c ? opts.normalize(c.confirmed) : opts.initial;
    this.confirmedVersion = c?.version ?? 0;
    this.view = c ? opts.normalize(c.view) : this.confirmed;
    // Changes made before a reload: resend them as one "replace" op.
    if (c?.dirty) {
      const saved = this.view;
      this.pending = [() => saved];
    }
  }

  get syncing() {
    return !!this.sender;
  }

  get hasPending() {
    return this.pending.length > 0;
  }

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getView = () => this.view;

  /** Apply a local change. Returns false if it changed nothing. */
  apply(op: Op<T>): boolean {
    const prev = this.view;
    const next = op(prev);
    if (next === prev) return false;
    this.view = next;
    // While offline (no sender) changes still queue, to be sent on reconnect.
    if (this.local) this.confirmed = next;
    else this.pending.push(op);
    this.save();
    this.emit(false);
    this.flush();
    return true;
  }

  /** Connect to (or detach from) a transport. */
  attach(sender: ((msg: Put) => boolean) | undefined) {
    this.sender = sender;
  }

  flush() {
    if (!this.sender || this.inFlight || this.pending.length === 0) return;
    const requestId = nextRequestId++;
    const json = JSON.stringify(this.view);
    const msg: Put = { type: 'put', kind: this.kind, baseVersion: this.confirmedVersion, data: this.view, requestId };
    if (this.sender(msg)) {
      this.inFlight = { requestId, count: this.pending.length, baseVersion: this.confirmedVersion, json };
    }
  }

  onSnapshot(doc: VersionedDoc) {
    const flight = this.inFlight;
    this.inFlight = undefined;
    if (flight && doc.version === flight.baseVersion + 1 && JSON.stringify(doc.data) === flight.json) {
      // Our last write was stored before the connection dropped.
      this.pending.splice(0, flight.count);
    }
    if (doc.data === null) {
      // Nothing on the server yet: upload what we have.
      this.confirmedVersion = doc.version;
      if (this.pending.length === 0) {
        const mine = this.view;
        this.pending = [() => mine];
      }
    } else if (doc.version !== this.confirmedVersion || !this.pending.length) {
      this.setConfirmed(doc.version, doc.data);
    }
    this.save();
    this.flush();
  }

  onMessage(msg: ServerMessage) {
    switch (msg.type) {
      case 'ack': {
        const flight = this.inFlight;
        if (!flight || msg.requestId !== flight.requestId) return;
        this.confirmedVersion = msg.version;
        this.confirmed = this.normalize(JSON.parse(flight.json));
        this.pending.splice(0, flight.count);
        this.inFlight = undefined;
        this.save();
        this.flush();
        return;
      }
      case 'conflict':
        if (msg.requestId !== this.inFlight?.requestId) return;
        this.inFlight = undefined;
        this.setConfirmed(msg.version, msg.data);
        this.flush();
        return;
      case 'update':
        // If a write of ours is in flight it will come back as a conflict and be resent.
        if (msg.version > this.confirmedVersion) this.setConfirmed(msg.version, msg.data);
        return;
    }
  }

  private setConfirmed(version: number, raw: unknown) {
    const before = this.view;
    this.confirmedVersion = version;
    this.confirmed = this.normalize(raw);
    this.view = this.pending.reduce((s, op) => op(s), this.confirmed);
    this.save();
    if (this.view !== before) this.emit(true);
  }

  private save() {
    this.persist({ version: this.confirmedVersion, confirmed: this.confirmed, view: this.view, dirty: this.pending.length > 0 });
  }

  private emit(remote: boolean) {
    for (const fn of this.listeners) fn(remote);
  }
}

export type ConnectionStatus = 'connecting' | 'live' | 'offline' | 'missing';

/** One WebSocket per party, shared by its documents. Reconnects with backoff. */
export class PartyConnection {
  status: ConnectionStatus = 'connecting';
  private ws?: WebSocket;
  private retry = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private closed = false;
  private listeners = new Set<() => void>();
  private docs: SyncedDoc<unknown>[];

  private partyId: string;
  private opts: { baseUrl: string; WebSocketImpl?: typeof WebSocket; fetchImpl?: typeof fetch };

  constructor(
    partyId: string,
    docs: SyncedDoc<never>[],
    opts: { baseUrl: string; WebSocketImpl?: typeof WebSocket; fetchImpl?: typeof fetch },
  ) {
    this.partyId = partyId;
    this.opts = opts;
    this.docs = docs as unknown as SyncedDoc<unknown>[];
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getStatus = () => this.status;

  async start() {
    const res = await (this.opts.fetchImpl ?? fetch)(`${this.opts.baseUrl}/api/parties/${this.partyId}`).catch(() => undefined);
    if (res?.status === 404) return this.setStatus('missing');
    this.connect();
  }

  /** Try again right away (e.g. when the tab becomes visible or the network returns). */
  wake() {
    if (this.closed || this.status === 'missing') return;
    if (!this.ws || this.ws.readyState === this.ws.CLOSED) {
      clearTimeout(this.timer);
      this.connect();
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.ws?.close();
    for (const d of this.docs) d.attach(undefined);
  }

  private connect() {
    if (this.closed) return;
    this.setStatus(this.retry === 0 ? 'connecting' : 'offline');
    const url = `${this.opts.baseUrl.replace(/^http/, 'ws')}/api/parties/${this.partyId}/ws`;
    const WS = this.opts.WebSocketImpl ?? WebSocket;
    const ws = new WS(url);
    this.ws = ws;
    const sender = (msg: ClientMessage) => {
      if (ws.readyState !== ws.OPEN) return false;
      ws.send(JSON.stringify(msg));
      return true;
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data)) as ServerMessage;
      if (msg.type === 'snapshot') {
        this.retry = 0;
        for (const d of this.docs) {
          d.attach(sender);
          d.onSnapshot(msg.docs[d.kind]);
        }
        this.setStatus('live');
        return;
      }
      if ('kind' in msg) this.docs.find((d) => d.kind === msg.kind)?.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      for (const d of this.docs) d.attach(undefined);
      if (this.closed) return;
      this.setStatus('offline');
      const delay = Math.min(15_000, 500 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => ws.close();
  }

  private setStatus(s: ConnectionStatus) {
    if (this.status === s) return;
    this.status = s;
    for (const fn of this.listeners) fn();
  }
}

// ---------------------------------------------------------------- persistence helpers

export function cacheKey(partyId: string, kind: DocKind) {
  return `fh-party:${partyId}:${kind}`;
}

export function readCache(storage: StorageLike, key: string): Cached | null {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}
