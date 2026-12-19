import raw from '../data/fh.generated.json';
import { resolveLabel } from './actions';
import type { GameData } from './types';

export const data = raw as unknown as GameData;

// Some names contain placeholders, e.g. "Harbinger of Shadow %game.mapMarker.1%".
for (const m of Object.values(data.monsters)) m.displayName = resolveLabel(m.displayName, data.labels);

export const monsterList = Object.values(data.monsters)
  .filter((m) => data.decks[m.deck])
  .sort((a, b) => a.displayName.localeCompare(b.displayName));

export function scenarioLabel(s: { index: string; name: string; group?: string }): string {
  return `${s.group === 'solo' ? 'Solo ' : '#'}${s.index} ${s.name}`;
}
