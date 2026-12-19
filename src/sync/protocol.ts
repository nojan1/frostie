// Wire format shared by the browser and the server (types only, no runtime code).
//
// Each party has two JSON documents: the current game and the campaign. Every
// document has a version that the server increments on each accepted write.
// A client sends its new state together with the version it was based on; if
// someone else wrote in between, the server answers "conflict" with the latest
// state and the client re-applies its own changes on top (see client.ts).

export type DocKind = 'game' | 'campaign';

export interface VersionedDoc {
  version: number;
  /** null until the first write. */
  data: unknown;
}

export type ClientMessage =
  | { type: 'put'; kind: DocKind; baseVersion: number; data: unknown; requestId: number }
  | { type: 'ping' };

export type ServerMessage =
  | { type: 'snapshot'; docs: Record<DocKind, VersionedDoc> }
  | { type: 'ack'; kind: DocKind; version: number; requestId: number }
  | { type: 'conflict'; kind: DocKind; version: number; data: unknown; requestId: number }
  | { type: 'update'; kind: DocKind; version: number; data: unknown }
  | { type: 'pong' }
  | { type: 'error'; message: string };

export interface CreatePartyRequest {
  game?: unknown;
  campaign?: unknown;
}

export interface CreatePartyResponse {
  id: string;
}
