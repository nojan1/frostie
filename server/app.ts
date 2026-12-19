import { createServer, type IncomingMessage, type Server } from 'node:http';
import { resolve } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ClientMessage, CreatePartyRequest, CreatePartyResponse, ServerMessage } from '../src/sync/protocol.ts';
import { DOC_KINDS, isDocKind, isPartyId, Store } from './db.ts';
import { createStaticHandler } from './static.ts';

export interface ServerOptions {
  port: number;
  /** Directory for the SQLite database, or ":memory:". */
  dataDir: string;
  /** Built app to serve; omit to serve only the API (e.g. behind the Vite dev server). */
  staticDir?: string;
  log?: (msg: string) => void;
}

const MAX_BODY = 2 * 1024 * 1024; // a game state is ~20-100 KB
const HEARTBEAT_MS = 30_000;

export function startServer(opts: ServerOptions): Promise<{ server: Server; store: Store; close: () => Promise<void> }> {
  const log = opts.log ?? (() => {});
  const store = new Store(opts.dataDir);
  const serveStatic = opts.staticDir ? createStaticHandler(resolve(opts.staticDir)) : undefined;

  /** Connected sockets per party, for broadcasting updates. */
  const rooms = new Map<string, Set<WebSocket>>();
  const send = (ws: WebSocket, msg: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));

  const json = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  };

  async function readJson(req: IncomingMessage): Promise<unknown> {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) throw new Error('Body too large');
      chunks.push(chunk);
    }
    return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    try {
      if (path === '/healthz') {
        res.writeHead(200, { 'content-type': 'text/plain' }).end('ok\n');
        return;
      }

      if (path === '/api/parties' && req.method === 'POST') {
        const body = (await readJson(req)) as CreatePartyRequest;
        const id = store.createParty({ game: body?.game, campaign: body?.campaign });
        log(`party created ${id.slice(0, 4)}…`);
        json(res, 201, { id } satisfies CreatePartyResponse);
        return;
      }

      const party = path.match(/^\/api\/parties\/([^/]+)$/);
      if (party && req.method === 'GET') {
        if (!isPartyId(party[1]) || !store.hasParty(party[1])) return json(res, 404, { error: 'Unknown party' });
        return json(res, 200, store.snapshot(party[1]));
      }

      if (path.startsWith('/api/')) return json(res, 404, { error: 'Not found' });

      if (serveStatic && (req.method === 'GET' || req.method === 'HEAD')) return await serveStatic(req, res, path);
      res.writeHead(404).end();
    } catch (err) {
      log(`error ${req.method} ${path}: ${(err as Error).message}`);
      if (!res.headersSent) json(res, 400, { error: 'Bad request' });
    }
  });

  // ---------------------------------------------------------------- live sync
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY });
  const alive = new WeakMap<WebSocket, boolean>();

  server.on('upgrade', (req, socket, head) => {
    const match = new URL(req.url ?? '/', 'http://localhost').pathname.match(/^\/api\/parties\/([^/]+)\/ws$/);
    const id = match?.[1];
    if (!id || !isPartyId(id) || !store.hasParty(id)) {
      socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, id));
  });

  function onConnection(ws: WebSocket, partyId: string) {
    const room = rooms.get(partyId) ?? new Set();
    rooms.set(partyId, room);
    room.add(ws);
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    send(ws, { type: 'snapshot', docs: store.snapshot(partyId) });

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientMessage;
      } catch {
        return send(ws, { type: 'error', message: 'Invalid JSON' });
      }
      if (msg.type === 'ping') return send(ws, { type: 'pong' });
      if (msg.type !== 'put' || !isDocKind(msg.kind) || typeof msg.baseVersion !== 'number' || typeof msg.data !== 'object' || msg.data === null) {
        return send(ws, { type: 'error', message: 'Invalid message' });
      }
      const result = store.put(partyId, msg.kind, msg.baseVersion, msg.data);
      if (!result.ok) {
        return send(ws, { type: 'conflict', kind: msg.kind, requestId: msg.requestId, ...result.current });
      }
      send(ws, { type: 'ack', kind: msg.kind, version: result.version, requestId: msg.requestId });
      for (const other of room) {
        if (other !== ws) send(other, { type: 'update', kind: msg.kind, version: result.version, data: msg.data });
      }
    });

    ws.on('close', () => {
      room.delete(ws);
      if (room.size === 0) rooms.delete(partyId);
    });
  }

  // Drop connections that stopped answering (e.g. an iPad that went to sleep).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, HEARTBEAT_MS);

  const close = () =>
    new Promise<void>((done) => {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      server.close(() => {
        store.close();
        done();
      });
    });

  return new Promise((ready) => {
    server.listen(opts.port, () => {
      log(`listening on :${opts.port} (data: ${opts.dataDir}${serveStatic ? `, app: ${opts.staticDir}` : ', API only'})`);
      ready({ server, store, close });
    });
  });
}

export { DOC_KINDS };
