import { describe, expect, it } from 'vitest';
import { data as loaded } from './data';
import { mergeActions, renderActions, resolveLabel, type RenderedAction } from './actions';
import { evaluate } from './expression';
import { changeCampaign, classHealth, emptyCampaign, newNote, recommendedLevel, unlockChanges } from './campaign';
import { quipFor } from './eggs';
import { describeRule } from './rules';
import { BASE_MODIFIERS, createReducer, effectiveStat, initialState, turnKey, turnOrder, type GameState } from './state';
import { evalFormula, resolveStat } from './stats';
import type { GameData } from './types';

const data: GameData = loaded;

/** Deterministic RNG so shuffles are repeatable. */
function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

describe('evalFormula', () => {
  it.each([
    [5, 3, 5],
    ['Cx16', 3, 48],
    ['7xC', 4, 28],
    ['(3xC)/2', 3, 5], // 4.5 rounds to 5
    ['21xC/2', 2, 21],
    ['C+2', 2, 4],
    ['-', 4, 0],
    ['[Math.floor(21xC/2)]', 3, 31],
    ['[Math.floor(3+7x(C/2))]', 3, 13],
    ['[Math.floor(10xCx3/2)]', 3, 45],
  ])('%s with C=%i is %i', (value, C, expected) => {
    expect(evalFormula(value, { C, L: 1 })).toBe(expected);
  });

  it('returns NaN for unknown expressions instead of evaluating them', () => {
    expect(evalFormula('alert(1)', { C: 2, L: 1 })).toBeNaN();
  });
});

describe('resolveStat', () => {
  const archer = data.monsters['algox-archer'];

  it('reads normal and elite stats at a level', () => {
    const normal = resolveStat(archer, 'normal', 1, { C: 4 })!;
    const elite = resolveStat(archer, 'elite', 1, { C: 4 })!;
    expect([normal.health, normal.movement, normal.attack]).toEqual([5, 2, 3]);
    expect([elite.health, elite.attack]).toEqual([8, 4]);
  });

  it('falls back to baseStat for missing fields', () => {
    // Elite archer has no movement of its own; baseStat.movement is 2.
    expect(resolveStat(archer, 'elite', 0, { C: 4 })!.movement).toBe(2);
  });

  it('evaluates boss health formulas with the character count', () => {
    const boss = Object.values(data.monsters).find((m) => m.boss && m.stats.some((s) => s.health === 'Cx20'))!;
    const level = boss.stats.find((s) => s.health === 'Cx20')!.level ?? 0;
    expect(resolveStat(boss, 'boss', level, { C: 3 })!.health).toBe(60);
  });

  it('resolves every monster at every level without NaN health', () => {
    for (const m of Object.values(data.monsters)) {
      for (const type of m.boss ? (['boss'] as const) : (['normal', 'elite'] as const)) {
        for (let level = 0; level <= 7; level++) {
          const stat = resolveStat(m, type, level, { C: 4 });
          if (stat) expect(Number.isNaN(stat.health), `${m.name} ${type} L${level}`).toBe(false);
        }
      }
    }
  });
});

describe('renderActions', () => {
  it('computes move and attack from the stat line', () => {
    const archer = data.monsters['algox-archer'];
    const stat = resolveStat(archer, 'normal', 1, { C: 4 })!;
    const card = data.decks.archer.find((c) => c.name === 'Shoot Foot')!;
    const out = renderActions(card.actions, stat, data.labels);
    expect(out.map((a) => a.text)).toEqual(['Move 2', 'Attack 2']);
    expect(out[1].children.map((a) => a.text)).toEqual(['Range 5', 'Immobilize']);
  });

  it('resolves custom labels', () => {
    expect(resolveLabel('%data.custom.fh.archer.1%', data.labels)).toBe(
      'Create one 3 damage trap in an adjacent empty hex closest to an enemy.',
    );
  });

  it('renders every ability card without leftover placeholders', () => {
    const walk = (nodes: ReturnType<typeof renderActions>): string[] => nodes.flatMap((n) => [n.text, ...walk(n.children)]);
    for (const [deckName, cards] of Object.entries(data.decks)) {
      for (const card of cards) {
        const texts = walk(renderActions(card.actions, undefined, data.labels));
        for (const t of texts) expect(t, `${deckName}/${card.name}`).not.toMatch(/%|undefined/);
      }
    }
  });
});

describe('game reducer', () => {
  const setup = () => {
    const rng = seeded(42);
    const reduce = createReducer(data, rng);
    return { reduce, state: initialState(rng) };
  };

  it('starts scenario 1 with the right spawns for 2 players', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'setPlayerCount', count: 2 });
    s = reduce(s, { type: 'startScenario', id: '1' });
    const summary = Object.fromEntries(s.groups.map((g) => [g.monster, g.standees.map((st) => st.type)]));
    expect(summary).toEqual({
      'algox-archer': ['normal'],
      'algox-guard': ['normal'],
      'algox-priest': ['normal'],
      'city-guard': ['normal'],
    });
  });

  it('uses elites for the 4-player spawns', () => {
    const { reduce, state } = setup();
    const s = reduce(state, { type: 'startScenario', id: '1' });
    expect(s.groups.find((g) => g.monster === 'algox-priest')!.standees[0].type).toBe('elite');
    expect(s.groups.find((g) => g.monster === 'algox-archer')!.standees).toHaveLength(2);
  });

  it('spawns monsters when a section is revealed, only once', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: '1' });
    const before = s.groups.reduce((n, g) => n + g.standees.length, 0);
    s = reduce(s, { type: 'reveal', key: 'section-5.3' });
    const after = s.groups.reduce((n, g) => n + g.standees.length, 0);
    expect(after).toBeGreaterThan(before);
    expect(reduce(s, { type: 'reveal', key: 'section-5.3' })).toBe(s);
  });

  it('draws, then reshuffles the ability deck after a shuffle card', () => {
    const { reduce, state } = setup();
    let s: GameState = reduce(state, { type: 'addStandee', monster: 'algox-archer', standeeType: 'normal' });
    const deck = data.decks.archer;
    for (let round = 0; round < 20; round++) {
      s = reduce(s, { type: 'drawAbilities' });
      const g = s.groups[0];
      expect(g.current).toBeDefined();
      const drewShuffle = deck[g.current!].shuffle;
      s = reduce(s, { type: 'endRound' });
      const after = s.groups[0];
      if (drewShuffle) expect(after.drawPile).toHaveLength(deck.length);
      expect(after.drawPile.length + after.discard.length).toBe(deck.length);
    }
  });

  it('wanes elements at end of round', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'cycleElement', element: 'fire' });
    expect(s.elements.fire).toBe('strong');
    s = reduce(s, { type: 'endRound' });
    expect(s.elements.fire).toBe('waning');
    s = reduce(s, { type: 'endRound' });
    expect(s.elements.fire).toBe('inert');
  });

  it('removes bless/curse once drawn and keeps the base deck intact', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'addModifier', card: 'curse' });
    for (let i = 0; i < 25; i++) s = reduce(s, { type: 'drawModifier', count: 1 });
    const all = [...s.modifiers.drawPile, ...s.modifiers.discard];
    expect(all).not.toContain('curse');
    expect(all.sort()).toEqual([...BASE_MODIFIERS].sort());
  });

  it('orders turns by initiative, characters first on ties', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'addStandee', monster: 'algox-archer', standeeType: 'normal' });
    s = reduce(s, { type: 'drawAbilities' });
    const init = data.decks.archer[s.groups[0].current!].initiative;
    s = reduce(s, { type: 'addCharacter', name: 'Tie', maxHp: 10 });
    s = reduce(s, { type: 'addCharacter', name: 'Late', maxHp: 10 });
    const [tie, late] = s.characters;
    s = reduce(s, { type: 'updateCharacter', id: tie.id, patch: { initiative: init } });
    s = reduce(s, { type: 'updateCharacter', id: late.id, patch: { initiative: 99 } });
    expect(turnOrder(s, data).map((t) => t.name)).toEqual(['Tie', 'Algox Archer', 'Late']);
  });

  it('keeps damage taken when the scenario level changes', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'addStandee', monster: 'algox-archer', standeeType: 'normal' });
    s = reduce(s, { type: 'changeStandeeHp', monster: 'algox-archer', number: 1, delta: -2 }); // 5 -> 3
    s = reduce(s, { type: 'setLevel', level: 2 }); // max 7
    expect(s.groups[0].standees[0].hp).toBe(5);
  });
});

describe('expressions', () => {
  it.each([
    ['R == 3', { R: 3 }, 1],
    ['R > 1 && R % 4 == 1', { R: 5 }, 1],
    ['R > 1 && R % 4 == 1', { R: 1 }, 0],
    ['R == 2 || R == 4', { R: 4 }, 1],
    ['true', {}, 1],
    ['Hx2', { H: 7 }, 14],
    ['[Math.ceil(HxC/2)]', { H: 5, C: 3 }, 8],
  ])('%s', (expr, vars, expected) => {
    expect(evaluate(expr, vars)).toBe(expected);
  });

  it('rejects unknown variables', () => {
    expect(() => evaluate('window', {})).toThrow();
  });

  it('parses every rule round expression in the data', () => {
    const all = data.scenarios.flatMap((s) => [...s.rules, ...s.reveals.flatMap((r) => r.rules)]);
    for (const rule of all) {
      if (rule.round !== undefined) expect(() => evaluate(rule.round!, { R: 1, C: 4 }), rule.id).not.toThrow();
    }
  });
});

describe('scenario rules', () => {
  const setup = () => {
    const rng = seeded(7);
    const reduce = createReducer(data, rng);
    return { reduce, state: initialState(rng) };
  };

  it('applies passive stat effects and deck overrides (scenario 1 City Guards)', () => {
    const { reduce, state } = setup();
    const s = reduce(state, { type: 'startScenario', id: '1' });
    const guards = s.groups.find((g) => g.monster === 'city-guard')!;
    expect(guards.deck).toBe('city-guard-scenario-1');
    expect(guards.ally).toBe(true);
    const stat = effectiveStat(data, s, 'city-guard', 'normal')!;
    // Innate Shield 1 + rule Shield 1 = Shield 2 at level 1, plus Retaliate 2.
    expect(stat.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'shield', value: 2 }),
        expect.objectContaining({ type: 'retaliate', value: 2 }),
      ]),
    );
    expect(resolveLabel(stat.notes[0], data.labels)).toContain('City Guards');
    expect(s.pendingRules).toEqual([]);
  });

  it('prompts a start-of-round-1 spawn and spawns it when applied (scenario 19)', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'setPlayerCount', count: 4 });
    s = reduce(s, { type: 'startScenario', id: '19' });
    expect(s.pendingRules.map((p) => p.id)).toContain('scenario:19:1');
    const before = s.groups.find((g) => g.monster === 'flame-demon')?.standees.length ?? 0;
    s = reduce(s, { type: 'applyRule', id: 'scenario:19:1' });
    const demons = s.groups.find((g) => g.monster === 'flame-demon')!.standees;
    expect(demons.length).toBe(before + 1);
    expect(demons.some((d) => d.type === 'elite' && d.marker === 'a')).toBe(true);
    expect(s.pendingRules.map((p) => p.id)).not.toContain('scenario:19:1');
  });

  it('triggers kill-count rules at the next round start, once (solo scenario 25)', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: 'solo-25' });
    const pattern = /^(robotic-boltshooter|lightning-eel|lurker-wavethrower|flaming-bladespinner|lurker-soldier)$/;
    const group = s.groups.find((g) => g.standees.length > 0 && pattern.test(g.monster))!;
    const victim = group.standees[0];
    s = reduce(s, { type: 'changeStandeeHp', monster: group.monster, number: victim.number, delta: -999 });
    expect(s.kills[group.monster]).toBe(1);
    expect(s.pendingRules.map((p) => p.id)).not.toContain('scenario:solo-25:0'); // waits for the round boundary
    s = reduce(s, { type: 'drawAbilities' });
    s = reduce(s, { type: 'endRound' });
    expect(s.pendingRules.map((p) => p.id)).toContain('scenario:solo-25:0');
    s = reduce(s, { type: 'dismissRule', id: 'scenario:solo-25:0' });
    s = reduce(s, { type: 'drawAbilities' });
    s = reduce(s, { type: 'endRound' });
    expect(s.pendingRules.map((p) => p.id)).not.toContain('scenario:solo-25:0');
  });

  it('describes every rule without leftover placeholders', () => {
    const { reduce, state } = setup();
    for (const sc of data.scenarios) {
      const s = reduce(state, { type: 'startScenario', id: sc.id });
      for (const rule of [...sc.rules, ...sc.reveals.flatMap((r) => r.rules)]) {
        const d = describeRule(rule, data, s);
        for (const line of [...d.lines, ...d.automatic]) expect(line, rule.id).not.toMatch(/%|undefined|\[object/);
      }
    }
  });

  it('starts every scenario without throwing', () => {
    const { reduce, state } = setup();
    for (const sc of data.scenarios) {
      let s = reduce(state, { type: 'startScenario', id: sc.id });
      for (const p of s.pendingRules) s = reduce(s, { type: 'applyRule', id: p.id });
      for (const r of sc.reveals) s = reduce(s, { type: 'reveal', key: r.key });
      s = reduce(s, { type: 'drawAbilities' });
      s = reduce(s, { type: 'endRound' });
      expect(s.round, sc.index).toBe(2);
    }
  });
});

describe('mergeActions', () => {
  const act = (text: string, children: RenderedAction[] = []): RenderedAction => ({ text, small: false, children });
  it('pairs differing values word by word', () => {
    const [m] = mergeActions([act('Attack 3', [act('Range 2')])], [act('Attack 4', [act('Range 2')])]);
    expect(m.parts).toEqual([{ text: 'Attack 3 / ' }, { text: '4', elite: true }]);
    expect(m.children[0].parts).toEqual([{ text: 'Range 2' }]);
  });
  it('falls back to the full elite text when the wording differs', () => {
    const [m] = mergeActions([act('Move 2')], [act('Move 2 Jump')]);
    expect(m.parts).toEqual([{ text: 'Move 2' }, { text: ' / ' }, { text: 'Move 2 Jump', elite: true }]);
  });
  it('shows one value when there is no elite', () => {
    expect(mergeActions([act('Heal 3')])[0].parts).toEqual([{ text: 'Heal 3' }]);
  });
});

describe('scenario flow', () => {
  const setup = () => {
    const rng = seeded(7);
    return { reduce: createReducer(data, rng), state: initialState(rng) };
  };
  const party = [
    { name: 'Ana', maxHp: 10, memberId: 'm1', classId: 'banner-spear' },
    { name: 'Bo', maxHp: 6, memberId: 'm2', classId: 'boneshaper' },
    { name: 'Cy', maxHp: 8, memberId: 'm3', classId: 'blinkblade' },
  ];

  it('starts with the chosen characters, level and player count', () => {
    const { reduce, state } = setup();
    const s = reduce(state, { type: 'startScenario', id: '1', level: 2, characters: party });
    expect(s.scenario).toBe('1');
    expect(s.level).toBe(2);
    expect(s.playerCount).toBe(3);
    expect(s.characters.map((c) => [c.name, c.hp, c.memberId])).toEqual([
      ['Ana', 10, 'm1'],
      ['Bo', 6, 'm2'],
      ['Cy', 8, 'm3'],
    ]);
  });

  it('places the starting room objectives with HP from their formula', () => {
    const { reduce, state } = setup();
    // Scenario 6 starts with six Snowdrifts at L+C HP.
    const s = reduce(state, { type: 'startScenario', id: '6', level: 2, characters: party });
    expect(s.objectives).toHaveLength(6);
    expect(s.objectives.every((o) => o.name === 'Snowdrift' && o.maxHp === 5 && o.hp === 5)).toBe(true);
    expect(s.objectives.map((o) => o.number)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('evaluates bracketed formulas and allows objectives without HP', () => {
    const { reduce, state } = setup();
    // Scenario 35: Crain (escort, initiative 50, [Math.floor((Cx(L+3)/2))] HP) and Debris (0 HP).
    let s = reduce(state, { type: 'startScenario', id: '35', level: 2, characters: party });
    const crain = s.objectives.find((o) => o.name === 'Crain')!;
    expect([crain.maxHp, crain.initiative, crain.escort, crain.marker]).toEqual([7, 50, true, 'a']);
    const debris = s.objectives.find((o) => o.name === 'Debris')!;
    expect(debris.maxHp).toBe(0);
    s = reduce(s, { type: 'changeObjectiveHp', id: debris.id, delta: -1 });
    expect(s.objectives.some((o) => o.id === debris.id)).toBe(true);
  });

  it('numbers objectives with the same name', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: '1', level: 3, characters: party });
    s = reduce(s, { type: 'addObjective', name: 'Crate', maxHp: 4 });
    s = reduce(s, { type: 'addObjective', name: 'Crate', maxHp: 4 });
    expect(s.objectives.map((o) => `${o.name} ${o.number}`)).toEqual(['Crate 1', 'Crate 2']);
  });

  it('removes an objective when its HP reaches 0', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: '1', characters: party });
    s = reduce(s, { type: 'addObjective', name: 'Door', maxHp: 2 });
    const id = s.objectives[0].id;
    s = reduce(s, { type: 'changeObjectiveHp', id, delta: -1 });
    expect(s.objectives[0].hp).toBe(1);
    s = reduce(s, { type: 'changeObjectiveHp', id, delta: -1 });
    expect(s.objectives).toHaveLength(0);
  });

  it('puts NPCs with an initiative in the turn order, after characters on a tie', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: '1', characters: party });
    s = reduce(s, { type: 'addObjective', name: 'Prisoner', maxHp: 6, initiative: 50, escort: true });
    s = reduce(s, { type: 'addObjective', name: 'Altar', maxHp: 6 });
    s = reduce(s, { type: 'updateCharacter', id: s.characters[0].id, patch: { initiative: 50 } });
    const order = turnOrder(s, data).filter((t) => t.initiative === 50);
    expect(order.map((t) => [t.kind, t.name])).toEqual([
      ['character', 'Ana'],
      ['objective', 'Prisoner'],
    ]);
    expect(turnOrder(s, data).some((t) => t.name === 'Altar')).toBe(false);
  });

  it('adds guests and party members during a scenario, but each member only once', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: '1', characters: party.slice(0, 2) });
    s = reduce(s, { type: 'addCharacter', name: 'Guest', maxHp: 9 });
    s = reduce(s, { type: 'addCharacter', ...party[0] });
    expect(s.characters.map((c) => c.name)).toEqual(['Ana', 'Bo', 'Guest']);
    expect(s.characters[2].memberId).toBeUndefined();
    expect(s.playerCount).toBe(2);
  });

  it('hides monster groups once every standee is dead', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: '0', characters: party });
    const hounds = () => s.groups.find((g) => g.monster === 'hound')!;
    for (const st of hounds().standees)
      s = reduce(s, { type: 'changeStandeeHp', monster: 'hound', number: st.number, delta: -99 });
    expect(hounds().standees).toHaveLength(0);
    expect(turnOrder(s, data).some((t) => t.id === 'hound')).toBe(false);
  });

  it('ends the scenario back to setup, keeping only the level', () => {
    const { reduce, state } = setup();
    let s = reduce(state, { type: 'startScenario', id: '1', level: 3, characters: party });
    s = reduce(s, { type: 'endScenario' });
    expect(s.scenario).toBeUndefined();
    expect(s.characters).toEqual([]);
    expect(s.groups).toEqual([]);
    expect(s.objectives).toEqual([]);
    expect(s.level).toBe(3);
  });
});

describe('party', () => {
  it('gives class HP by level', () => {
    expect(classHealth(data, 'banner-spear', 1)).toBe(10);
    expect(classHealth(data, 'banner-spear', 9)).toBe(26);
    expect(classHealth(data, 'boneshaper', 3)).toBe(8);
    expect(classHealth(data, 'nope', 1)).toBeUndefined();
  });

  it('recommends half the average level, rounded up, plus difficulty', () => {
    expect(recommendedLevel([1, 1, 1])).toBe(1);
    expect(recommendedLevel([3, 4])).toBe(2);
    expect(recommendedLevel([5, 5, 6])).toBe(3);
    expect(recommendedLevel([3, 4], 1)).toBe(3);
    expect(recommendedLevel([1], -1)).toBe(0);
    expect(recommendedLevel([9, 9], 2)).toBe(7);
  });
});

describe('turn tracking', () => {
  it('marks turns while a round is played and clears them when it ends', () => {
    const reducer = createReducer(data, seeded());
    let s = reducer(initialState(seeded()), { type: 'startScenario', id: '0', characters: [{ name: 'Ana', maxHp: 8 }] });
    const keys = turnOrder(s, data).map(turnKey);
    expect(keys.length).toBeGreaterThan(1);
    // Nobody has a turn before abilities are drawn.
    expect(reducer(s, { type: 'toggleTurnDone', key: keys[0] })).toBe(s);
    s = reducer(s, { type: 'drawAbilities' });
    for (const key of keys) s = reducer(s, { type: 'toggleTurnDone', key });
    expect(s.turnsDone).toEqual(keys);
    s = reducer(s, { type: 'toggleTurnDone', key: keys[0] });
    expect(s.turnsDone).toEqual(keys.slice(1));
    expect(reducer(s, { type: 'endRound' }).turnsDone).toEqual([]);
  });
});

describe('standee numbers', () => {
  const reducer = createReducer(data, seeded());
  const M = 'algox-archer';
  const add = (s: GameState, ...types: ('normal' | 'elite')[]) =>
    types.reduce((x, standeeType) => reducer(x, { type: 'addStandee', monster: M, standeeType }), s);
  const list = (s: GameState) => s.groups.find((g) => g.monster === M)!.standees.map((st) => `${st.type[0]}${st.number}`);
  const start = initialState(seeded());

  it('gives elites the lower numbers when adding alternately', () => {
    expect(list(add(start, 'normal', 'elite', 'normal', 'elite'))).toEqual(['e1', 'e2', 'n3', 'n4']);
  });

  it('never renumbers standees from an earlier round, or that were hit', () => {
    let s = add(start, 'normal', 'normal');
    s = reducer(reducer(s, { type: 'drawAbilities' }), { type: 'endRound' });
    expect(list(add(s, 'normal', 'elite'))).toEqual(['e3', 'n1', 'n2', 'n4']);
    const hit = reducer(add(start, 'normal'), { type: 'changeStandeeHp', monster: M, number: 1, delta: -1 });
    expect(list(add(hit, 'elite'))).toEqual(['e2', 'n1']);
  });

  it('changes a number, swapping if it is taken, and then keeps it', () => {
    let s = add(start, 'elite', 'normal');
    s = reducer(s, { type: 'changeStandeeHp', monster: M, number: 1, delta: -1 });
    const hp = s.groups[0].standees[0].hp;
    s = reducer(s, { type: 'setStandeeNumber', monster: M, number: 1, to: 2 });
    expect(list(s)).toEqual(['e2', 'n1']);
    expect(s.groups[0].standees[0].hp).toBe(hp);
    s = reducer(s, { type: 'setStandeeNumber', monster: M, number: 1, to: 5 });
    expect(list(add(s, 'elite'))).toEqual(['e1', 'e2', 'n5']);
    expect(reducer(s, { type: 'setStandeeNumber', monster: M, number: 5, to: 99 })).toBe(s);
  });
});

describe('easter eggs', () => {
  const reducer = createReducer(data, seeded());
  const s = reducer(initialState(seeded()), { type: 'startScenario', id: '0', characters: [{ name: 'Ana', maxHp: 8 }] });
  const drawn = (...lastDrawn: GameState['modifiers']['lastDrawn']) => ({ ...s, modifiers: { ...s.modifiers, lastDrawn } });
  const draw = { type: 'drawModifier', count: 1 } as const;

  it('only remarks on special moments', () => {
    expect(quipFor(s, drawn('x2'), draw, () => 0)).toMatch(/Critical/);
    expect(quipFor(s, drawn('null'), draw, () => 0)).toMatch(/Whiff/);
    expect(quipFor(s, drawn('x2', 'null'), draw, () => 0.99)).toMatch(/sense of humour/);
    expect(quipFor(s, drawn(), draw)).toBeUndefined();
    expect(quipFor(s, { ...s, round: 2 }, { type: 'endRound' })).toBeUndefined();
    expect(quipFor(s, { ...s, round: 10 }, { type: 'endRound' })).toMatch(/Round 10/);
  });

  it('notices when the whole party goes down, once', () => {
    const hit = { type: 'updateCharacter', id: s.characters[0].id, patch: { hp: 0 } } as const;
    const down = reducer(s, hit);
    expect(quipFor(s, down, hit)).toMatch(/exhausted/);
    expect(quipFor(down, down, hit)).toBeUndefined();
  });
});

describe('campaign log', () => {
  const at = new Date('2026-12-26T19:30:00Z');
  const complete = (id: string) => (c: ReturnType<typeof emptyCampaign>) => ({ ...c, completed: [...c.completed, id] });

  it('records a completed scenario with what it unlocked and blocked', () => {
    const c = changeCampaign(
      data,
      { ...emptyCampaign(), completed: ['0', '1'] },
      complete('2'),
      {
        kind: 'completed',
        scenario: '2',
        level: 1,
        rounds: 7,
        characters: ['Ana'],
      },
      at,
    );
    expect(c.completed).toContain('2');
    expect(c.log).toHaveLength(1);
    expect(c.log[0]).toMatchObject({ kind: 'completed', scenario: '2', rounds: 7, at: at.toISOString(), unlocked: ['4B'] });
    expect(c.log[0].blocked).toEqual(expect.arrayContaining(['3']));
  });

  it('logs unlocks that come from a change without an event', () => {
    const before = { ...emptyCampaign(), completed: ['0'] };
    const after = changeCampaign(data, before, complete('1'));
    expect(after.log).toEqual([expect.objectContaining({ kind: 'unlocked', unlocked: ['2', '3'] })]);
    expect(unlockChanges(data, before, after).unlocked).toEqual(['2', '3']);
  });

  it('leaves the log alone when nothing opens up and no event is given', () => {
    const before = emptyCampaign();
    const after = changeCampaign(data, before, (c) => ({ ...c, showSpoilers: true }));
    expect(after.log).toEqual([]);
    expect(changeCampaign(data, before, (c) => c)).toBe(before);
  });

  it('a started entry needs no unlocks', () => {
    const c = changeCampaign(data, emptyCampaign(), (x) => x, { kind: 'started', scenario: '0' });
    expect(c.log[0]).toMatchObject({ kind: 'started', scenario: '0' });
    expect(c.log[0].unlocked).toBeUndefined();
  });
});

describe('reminders', () => {
  it('are carried into the scenario and can be ticked off', () => {
    const reducer = createReducer(data, seeded());
    const note = newNote('  Start with wound ', '1');
    expect(note.text).toBe('Start with wound');
    let s = reducer(initialState(seeded()), {
      type: 'startScenario',
      id: data.scenarios[0].id,
      characters: [{ name: 'Ana', maxHp: 8 }],
      notes: [note],
    });
    expect(s.notes).toEqual([note]);
    s = reducer(s, { type: 'toggleNote', id: note.id });
    expect(s.notes[0].done).toBe(true);
    s = reducer(s, { type: 'endScenario' });
    expect(s.notes).toEqual([]);
  });
});
