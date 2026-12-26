// The campaigns this device has opened, so it can switch between them. Kept per
// device: a campaign's party id is its secret link, so the list never leaves it.

import type { CampaignState } from '../game/campaign';
import type { StorageLike } from './client';

const KEY = 'fh-campaigns';

export interface KnownCampaign {
  /** Party id. */
  id: string;
  name: string;
  /** Character names and completed scenarios, to tell campaigns apart. */
  members: string[];
  completed: number;
}

export function knownCampaigns(storage: StorageLike): KnownCampaign[] {
  try {
    const list: unknown = JSON.parse(storage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? (list as KnownCampaign[]) : [];
  } catch {
    return [];
  }
}

export const summarize = (c: CampaignState) => ({
  name: c.name,
  members: c.members.map((m) => m.name),
  completed: c.completed.length,
});

/** Adds a campaign to the list, or updates its summary in place. */
export function rememberCampaign(storage: StorageLike, id: string, c: CampaignState) {
  const list = knownCampaigns(storage);
  const entry = { id, ...summarize(c) };
  const next = list.some((k) => k.id === id) ? list.map((k) => (k.id === id ? entry : k)) : [...list, entry];
  storage.setItem(KEY, JSON.stringify(next));
}

export function forgetCampaign(storage: StorageLike, id: string) {
  storage.setItem(KEY, JSON.stringify(knownCampaigns(storage).filter((k) => k.id !== id)));
}

/** Whether there is anything in a campaign worth keeping. */
export function hasContent(c: CampaignState): boolean {
  return !!(
    c.name ||
    c.members.length ||
    c.completed.length ||
    c.manualUnlocks.length ||
    c.owned.length ||
    c.log.length ||
    c.notes.length
  );
}
