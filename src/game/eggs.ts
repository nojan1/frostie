// Easter eggs: small surprises that never change the game or block a tap.

import type { GameAction, GameState } from './state';

const QUIPS = {
  x2: ['Critical hit! Somebody check on the tank.', 'Double damage. The monsters send their regards.', 'That one is going to leave a mark.'],
  null: ['Whiff! The monster trips over its own feet.', 'A swing and a miss.', 'Null. Quick, look like you planned that.'],
  both: ['A 2× and a Null together. The deck has a sense of humour.'],
  exhausted: ['Everyone is exhausted. The snow is surprisingly comfortable.'],
} as const;

const ROUNDS: Record<number, string> = {
  10: 'Round 10. Anyone still holding cards?',
  15: 'Round 15. The monsters have started a book club.',
  20: 'Round 20. Frosthaven has sent out a search party.',
};

export const VERSION_TAPS = 7;

/** A remark on what just happened, or undefined (almost always). */
export function quipFor(before: GameState, after: GameState, action: GameAction, rng: () => number = Math.random): string | undefined {
  const pick = (list: readonly string[]) => list[Math.floor(rng() * list.length)];
  if (action.type === 'drawModifier') {
    const x2 = after.modifiers.lastDrawn.includes('x2');
    const miss = after.modifiers.lastDrawn.includes('null');
    if (x2 && miss) return pick(QUIPS.both);
    if (x2) return pick(QUIPS.x2);
    if (miss) return pick(QUIPS.null);
  }
  if (action.type === 'endRound') return ROUNDS[after.round];
  if (action.type === 'updateCharacter') {
    const down = (s: GameState) => s.characters.length > 0 && s.characters.every((c) => c.hp === 0);
    if (down(after) && !down(before)) return pick(QUIPS.exhausted);
  }
  return undefined;
}
