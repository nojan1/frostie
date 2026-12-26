// Decides between local mode and party mode at startup and builds the documents.
//   /p/<id>   joins that party (and remembers it on this device)
//   /         reopens the last party, or local mode if there is none
// Switching party reloads the page, so the documents never change identity.

import { emptyCampaign, type CampaignState } from '../game/campaign';
import { data } from '../game/data';
import { initialState, type GameState } from '../game/state';
import { cacheKey, PartyConnection, readCache, SyncedDoc, type StorageLike } from './client';
import type { CreatePartyResponse } from './protocol';

const CURRENT_PARTY_KEY = 'fh-current-party';
const LOCAL_GAME_KEY = 'fh-companion-state-v3';
const LOCAL_CAMPAIGN_KEY = 'fh-companion-campaign-v1';

export function normalizeGame(raw: unknown): GameState {
  const base = initialState(Math.random);
  if (!raw || typeof raw !== 'object') return base;
  const parsed = raw as GameState;
  // Drop groups for monsters that no longer exist after a data update.
  return { ...base, ...parsed, groups: (parsed.groups ?? []).filter((g) => data.monsters[g.monster]) };
}

export function normalizeCampaign(raw: unknown): CampaignState {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<CampaignState>) : {};
  return { ...emptyCampaign(), ...parsed, log: parsed.log ?? [], notes: parsed.notes ?? [] };
}

export interface AppDocs {
  partyId?: string;
  game: SyncedDoc<GameState>;
  campaign: SyncedDoc<CampaignState>;
  connection?: PartyConnection;
}

function readLocal(storage: StorageLike, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setupDocs(storage: StorageLike = localStorage): AppDocs {
  const fromUrl = location.pathname.match(/^\/p\/([A-Za-z0-9_-]{22})\/?$/)?.[1];
  const partyId = fromUrl ?? storage.getItem(CURRENT_PARTY_KEY) ?? undefined;

  if (!partyId) {
    const local = <T,>(kind: 'game' | 'campaign', key: string, normalize: (r: unknown) => T, initial: T) => {
      const saved = readLocal(storage, key);
      return new SyncedDoc<T>({
        kind,
        local: true,
        initial,
        normalize,
        cached: saved ? { version: 0, confirmed: saved, view: saved, dirty: false } : null,
        persist: (c) => storage.setItem(key, JSON.stringify(c.view)),
      });
    };
    return {
      game: local('game', LOCAL_GAME_KEY, normalizeGame, initialState(Math.random)),
      campaign: local('campaign', LOCAL_CAMPAIGN_KEY, normalizeCampaign, emptyCampaign()),
    };
  }

  storage.setItem(CURRENT_PARTY_KEY, partyId);
  if (!fromUrl) history.replaceState(null, '', `/p/${partyId}`);

  const synced = <T,>(kind: 'game' | 'campaign', normalize: (r: unknown) => T, initial: T) =>
    new SyncedDoc<T>({
      kind,
      initial,
      normalize,
      cached: readCache(storage, cacheKey(partyId, kind)),
      persist: (c) => storage.setItem(cacheKey(partyId, kind), JSON.stringify(c)),
    });
  const game = synced('game', normalizeGame, initialState(Math.random));
  const campaign = synced('campaign', normalizeCampaign, emptyCampaign());
  const connection = new PartyConnection(partyId, [game as never, campaign as never], { baseUrl: location.origin });
  void connection.start();
  addEventListener('online', () => connection.wake());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && connection.wake());
  return { partyId, game, campaign, connection };
}

export function partyUrl(partyId: string) {
  return `${location.origin}/p/${partyId}`;
}

/** Upload this device's game and campaign as a new party, then switch to it. */
export async function createParty(docs: AppDocs) {
  const res = await fetch('/api/parties', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ game: docs.game.view, campaign: docs.campaign.view }),
  });
  if (!res.ok) throw new Error(`Server answered ${res.status}`);
  const { id } = (await res.json()) as CreatePartyResponse;
  localStorage.setItem(CURRENT_PARTY_KEY, id);
  location.assign(`/p/${id}`);
}

/** Leave the party on this device, keeping a local copy of its state. */
export function leaveParty(docs: AppDocs) {
  localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(docs.game.view));
  localStorage.setItem(LOCAL_CAMPAIGN_KEY, JSON.stringify(docs.campaign.view));
  localStorage.removeItem(CURRENT_PARTY_KEY);
  docs.connection?.close();
  location.assign('/');
}
