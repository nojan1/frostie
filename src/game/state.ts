import { tryEvaluate } from './expression';
import {
  handledKey,
  isAutomaticFigure,
  nameMatches,
  spawnCount,
  spawnType,
  statEffectsFor,
  triggeredRules,
  activeRules,
  currentScenario,
  ruleRefId,
  type Moment,
} from './rules';
import { monsterTypes, resolveStat } from './stats';
import type { GameData, MonsterType, ResolvedStat, Room, ScenarioObjective, ScenarioRule } from './types';
import type { Note } from './campaign';

export const ELEMENTS = ['fire', 'ice', 'air', 'earth', 'light', 'dark'] as const;
export type Element = (typeof ELEMENTS)[number];
export type ElementState = 'inert' | 'strong' | 'waning';

export type Modifier = '+0' | '+1' | '-1' | '+2' | '-2' | 'x2' | 'null' | 'bless' | 'curse';

/** Frosthaven monster attack modifier deck: 20 cards. */
export const BASE_MODIFIERS: Modifier[] = [
  ...Array<Modifier>(6).fill('+0'),
  ...Array<Modifier>(5).fill('+1'),
  ...Array<Modifier>(5).fill('-1'),
  '+2',
  '-2',
  'x2',
  'null',
];

export interface Standee {
  number: number;
  type: MonsterType;
  hp: number;
  conditions: string[];
  /** Spawned during the scenario by a special rule (e.g. at a marker). */
  marker?: string;
  /** Round and phase it was added in, while its number may still change to put elites first. */
  placed?: string;
}

export interface MonsterGroup {
  monster: string;
  /** Ability deck in use (can be replaced by a scenario rule). */
  deck: string;
  /** Fights on the players' side in this scenario. */
  ally: boolean;
  /** Indexes into data.decks[deck]; drawPile[0] is the top card. */
  drawPile: number[];
  discard: number[];
  current?: number;
  standees: Standee[];
}

export interface Character {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  initiative?: number;
  conditions: string[];
  /** PartyMember.id when the character is from the party roster; absent for a guest. */
  memberId?: string;
  /** CharacterClass.name, for the icon. */
  classId?: string;
}

/** A character to start a scenario with or add during one. */
export interface NewCharacter {
  name: string;
  maxHp: number;
  memberId?: string;
  classId?: string;
}

/** An objective or NPC on the board: door, crate, altar, escort… Removed when its HP reaches 0 (maxHp 0: no HP). */
export interface Objective {
  id: string;
  name: string;
  /** Distinguishes objectives with the same name (Crate 1, Crate 2). */
  number: number;
  hp: number;
  maxHp: number;
  conditions: string[];
  /** Acts in the turn order at this initiative. */
  initiative?: number;
  /** On the players' side (escort). */
  escort?: boolean;
  marker?: string;
}

export interface ModifierDeck {
  drawPile: Modifier[];
  discard: Modifier[];
  /** Cards revealed by the most recent draw (2 for advantage/disadvantage). */
  lastDrawn: Modifier[];
}

export interface PendingRule {
  id: string;
  /** Round the rule triggered for (used to remember it was handled). */
  round: number;
}

export interface GameState {
  level: number;
  /** Number of characters, used for formulas (C) and room spawns. */
  playerCount: number;
  scenario?: string;
  /** Keys of revealed rooms/sections (ScenarioData.reveals[].key). */
  revealed: string[];
  round: number;
  phase: 'draw' | 'play';
  /** Who has taken their turn this round, as turnKey(); cleared when the round ends. */
  turnsDone: string[];
  elements: Record<Element, ElementState>;
  /** Elements a rule keeps strong for the whole scenario. */
  permanentElements: Element[];
  characters: Character[];
  groups: MonsterGroup[];
  objectives: Objective[];
  modifiers: ModifierDeck;
  /** Monsters killed this scenario, by monster name. */
  kills: Record<string, number>;
  pendingRules: PendingRule[];
  /** Reminders carried over from the campaign when the scenario started. */
  notes: ScenarioNote[];
  appliedRules: string[];
  handledRules: string[];
  disabledRules: string[];
}

export interface ScenarioNote extends Note {
  /** Ticked off during the scenario. */
  done?: boolean;
}

export type Rng = () => number;

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const inertElements = () => Object.fromEntries(ELEMENTS.map((e) => [e, 'inert'])) as Record<Element, ElementState>;

export function initialState(rng: Rng): GameState {
  return {
    level: 1,
    playerCount: 4,
    revealed: [],
    round: 1,
    phase: 'draw',
    elements: inertElements(),
    permanentElements: [],
    characters: [],
    groups: [],
    objectives: [],
    modifiers: { drawPile: shuffle(BASE_MODIFIERS, rng), discard: [], lastDrawn: [] },
    kills: {},
    turnsDone: [],
    pendingRules: [],
    notes: [],
    appliedRules: [],
    handledRules: [],
    disabledRules: [],
  };
}

/** Monster stats for the current level, player count and active scenario rules. */
export function effectiveStat(data: GameData, s: GameState, monster: string, type: MonsterType): ResolvedStat | undefined {
  const m = data.monsters[monster];
  if (!m) return undefined;
  const { effects } = statEffectsFor(data, s, monster);
  return resolveStat(m, type, s.level, { C: s.playerCount }, effects);
}

export type GameAction =
  | { type: 'reset' }
  | { type: 'setLevel'; level: number }
  | { type: 'setPlayerCount'; count: number }
  /**
   * id: ScenarioData.id. Starts with these characters at this level (player count = number
   * of characters); without them the current level, player count and characters are kept.
   */
  | { type: 'startScenario'; id: string; level?: number; characters?: NewCharacter[]; notes?: Note[] }
  | { type: 'toggleNote'; id: string }
  /** Scenario completed or abandoned: back to setup. */
  | { type: 'endScenario' }
  | { type: 'reveal'; key: string }
  | { type: 'addGroup'; monster: string }
  | { type: 'addStandee'; monster: string; standeeType: MonsterType; number?: number }
  /** Give a standee another number; if that one is taken, the two swap. */
  | { type: 'setStandeeNumber'; monster: string; number: number; to: number }
  | { type: 'changeStandeeHp'; monster: string; number: number; delta: number }
  | { type: 'toggleStandeeCondition'; monster: string; number: number; condition: string }
  | ({ type: 'addCharacter' } & NewCharacter)
  | { type: 'addObjective'; name: string; maxHp: number; initiative?: number; escort?: boolean; marker?: string }
  | { type: 'changeObjectiveHp'; id: string; delta: number }
  | { type: 'toggleObjectiveCondition'; id: string; condition: string }
  | { type: 'updateCharacter'; id: string; patch: Partial<Omit<Character, 'id'>> }
  | { type: 'toggleCharacterCondition'; id: string; condition: string }
  | { type: 'drawAbilities' }
  | { type: 'endRound' }
  /** key: turnKey() of a turn-order entry. Only while a round is being played. */
  | { type: 'toggleTurnDone'; key: string }
  | { type: 'cycleElement'; element: Element }
  | { type: 'drawModifier'; count: 1 | 2 }
  | { type: 'addModifier'; card: 'bless' | 'curse' }
  | { type: 'removeModifier'; card: 'bless' | 'curse' }
  | { type: 'shuffleModifiers' }
  | { type: 'applyRule'; id: string }
  | { type: 'dismissRule'; id: string };

const MAX_BLESS_CURSE = 10;

export function createReducer(data: GameData, rng: Rng) {
  const maxHp = (s: GameState, monster: string, type: MonsterType) => {
    const stat = effectiveStat(data, s, monster, type);
    return stat && !Number.isNaN(stat.health) ? Math.max(1, stat.health) : 1;
  };

  const deckFor = (s: GameState, monster: string) =>
    statEffectsFor(data, s, monster).deck ?? data.monsters[monster]?.deck ?? monster;

  const freshPile = (deck: string) => shuffle((data.decks[deck] ?? []).map((_, i) => i), rng);

  const newGroup = (s: GameState, monster: string): MonsterGroup => {
    const deck = deckFor(s, monster);
    const ally = !!currentScenario(data, s)?.allies.includes(monster);
    return { monster, deck, ally, drawPile: freshPile(deck), discard: [], standees: [] };
  };

  const withGroup = (s: GameState, monster: string): GameState =>
    s.groups.some((g) => g.monster === monster) ? s : { ...s, groups: [...s.groups, newGroup(s, monster)] };

  const mapGroup = (s: GameState, monster: string, fn: (g: MonsterGroup) => MonsterGroup): GameState => ({
    ...s,
    groups: s.groups.map((g) => (g.monster === monster ? fn(g) : g)),
  });

  /** Swap ability decks when a scenario rule starts or stops replacing one. */
  const syncDecks = (s: GameState): GameState => {
    let changed = false;
    const groups = s.groups.map((g) => {
      const deck = deckFor(s, g.monster);
      if (deck === g.deck) return g;
      changed = true;
      return { ...g, deck, drawPile: freshPile(deck), discard: [], current: undefined };
    });
    return changed ? { ...s, groups } : s;
  };

  const sortStandees = (list: Standee[]) =>
    [...list].sort((a, b) => Number(b.type === 'elite') - Number(a.type === 'elite') || a.number - b.number);

  const addStandee = (s: GameState, monster: string, type: MonsterType, number?: number, marker?: string): GameState => {
    const m = data.monsters[monster];
    if (!m) return s;
    s = withGroup(s, monster);
    const group = s.groups.find((g) => g.monster === monster)!;
    const used = new Set(group.standees.map((st) => st.number));
    const limit = m.count || 99;
    const free = number ?? Array.from({ length: limit }, (_, i) => i + 1).find((n) => !used.has(n));
    if (free === undefined || used.has(free)) return s;
    const placed = number === undefined && !marker ? `${s.round}:${s.phase}` : undefined;
    const standee: Standee = { number: free, type, hp: maxHp(s, monster, type), conditions: [], marker, placed };
    if (!placed) return mapGroup(s, monster, (g) => ({ ...g, standees: sortStandees([...g.standees, standee]) }));

    // Elites get the lower numbers. Only standees added at the same moment and still untouched
    // share out their numbers; everyone else keeps the number that is already on the table.
    const isFresh = (st: Standee) => st.placed === placed && st.conditions.length === 0 && st.hp === maxHp(s, monster, st.type);
    const fresh = sortStandees([...group.standees.filter(isFresh), standee]);
    const numbers = fresh.map((st) => st.number).sort((a, b) => a - b);
    const standees = [...group.standees.filter((st) => !isFresh(st)), ...fresh.map((st, i) => ({ ...st, number: numbers[i] }))];
    return mapGroup(s, monster, (g) => ({ ...g, standees: sortStandees(standees) }));
  };

  const newId = () => `${Date.now().toString(36)}-${Math.floor(rng() * 1e9).toString(36)}`;

  const addObjective = (s: GameState, o: Omit<Objective, 'id' | 'number' | 'hp' | 'conditions'>): GameState => {
    const used = new Set(s.objectives.filter((x) => x.name === o.name).map((x) => x.number));
    let number = 1;
    while (used.has(number)) number++;
    // 0 HP: an objective that can't be damaged (debris, a pressure plate…).
    const maxHp = Math.max(0, Math.round(o.maxHp) || 0);
    return { ...s, objectives: [...s.objectives, { ...o, id: newId(), number, maxHp, hp: maxHp, conditions: [] }] };
  };

  /** HP of a scenario objective: its formula with L = level and C = number of characters. */
  const objectiveHp = (s: GameState, o: ScenarioObjective) =>
    tryEvaluate(String(o.health), { L: s.level, C: s.playerCount }, 0);

  const spawnRoom = (s: GameState, room: Room): GameState => {
    const scenario = currentScenario(data, s);
    for (const index of room.objectives ?? []) {
      const o = scenario?.objectives[index - 1];
      if (!o) continue;
      s = addObjective(s, {
        name: o.name,
        maxHp: objectiveHp(s, o),
        initiative: o.initiative,
        escort: o.escort,
        marker: o.marker,
      });
    }
    for (const entry of room.monster) {
      const m = data.monsters[entry.name];
      if (!m) continue;
      let type = spawnType(entry, s.playerCount);
      if (!type) continue;
      if (m.boss) type = 'boss';
      s = addStandee(s, entry.name, type);
    }
    return s;
  };

  const reveal = (s: GameState, key: string): GameState => {
    const scenario = currentScenario(data, s);
    const r = scenario?.reveals.find((x) => x.key === key);
    if (!r || s.revealed.includes(r.key)) return s;
    let next: GameState = { ...s, revealed: [...s.revealed, r.key] };
    for (const room of r.rooms) next = spawnRoom(next, room);
    return next;
  };

  const queueRules = (s: GameState, moment: Moment, round = s.round): GameState => {
    const found = triggeredRules(data, s, moment).filter((r) => !s.pendingRules.some((p) => p.id === r.id));
    if (found.length === 0) return s;
    const pending = found.map((r) => ({ id: r.id, round: r.start && moment === 'endOfRound' ? round + 1 : round }));
    return { ...s, pendingRules: [...s.pendingRules, ...pending] };
  };

  /** Apply the automatic parts of a rule: spawns, sections, elements, figure effects, stat effects. */
  const applyRule = (s: GameState, rule: ScenarioRule): GameState => {
    s = { ...s, appliedRules: [...new Set([...s.appliedRules, rule.id])] };
    for (const sp of rule.spawns ?? []) {
      if (sp.manual) continue;
      const m = data.monsters[sp.monster.name];
      let type = spawnType(sp.monster, s.playerCount);
      if (!m || !type) continue;
      if (m.boss) type = 'boss';
      for (let i = 0; i < spawnCount(sp, s); i++) s = addStandee(s, sp.monster.name, type, undefined, sp.marker);
    }
    const scenario = currentScenario(data, s);
    for (const sec of rule.sections ?? []) {
      const r = scenario?.reveals.find((x) => x.section === sec);
      if (r) s = reveal(s, r.key);
    }
    for (const e of rule.elements ?? []) {
      const el = e.type as Element;
      if (!ELEMENTS.includes(el)) continue;
      s = { ...s, elements: { ...s.elements, [el]: 'strong' } };
      if (e.state === 'always' && !s.permanentElements.includes(el)) {
        s = { ...s, permanentElements: [...s.permanentElements, el] };
      }
    }
    for (const f of rule.figures ?? []) {
      if (!isAutomaticFigure(f)) continue;
      s = applyFigureEffect(s, f.type, f.identifier!, f.value);
    }
    if (rule.disableRules?.length) {
      const group = currentScenario(data, s)?.group;
      const ids = rule.disableRules.map((r) => ruleRefId(r, group));
      s = { ...s, disabledRules: [...new Set([...s.disabledRules, ...ids])] };
    }
    return s;
  };

  const applyFigureEffect = (
    s: GameState,
    type: string,
    id: NonNullable<ScenarioRule['figures']>[number]['identifier'] & object,
    value: string | undefined,
  ): GameState => {
    const v = value ?? '';
    if (id.type === 'character') {
      return {
        ...s,
        characters: s.characters.map((c) => {
          if (!nameMatches(id.name, c.name.toLowerCase())) return c;
          return applyToFigure(c, type, v, c.maxHp);
        }),
      };
    }
    let next = s;
    for (const g of s.groups) {
      if (!nameMatches(id.name, g.monster)) continue;
      if (type === 'remove') {
        next = { ...next, groups: next.groups.filter((x) => x.monster !== g.monster) };
        continue;
      }
      next = mapGroup(next, g.monster, (grp) => ({
        ...grp,
        standees: grp.standees.map((st) => {
          if (id.number && !tryEvaluate(id.number, { N: st.number }, 0)) return st;
          return applyToFigure(st, type, v, maxHp(s, g.monster, st.type));
        }),
      }));
    }
    return next;
  };

  function applyToFigure<T extends { hp: number; conditions: string[] }>(f: T, type: string, v: string, max: number): T {
    const n = (expr: string) => tryEvaluate(expr, { H: max, HP: f.hp, C: 0 }, NaN);
    switch (type) {
      case 'gainCondition':
      case 'permanentCondition':
        return f.conditions.includes(v) ? f : { ...f, conditions: [...f.conditions, v] };
      case 'loseCondition':
        return { ...f, conditions: f.conditions.filter((c) => c !== v) };
      case 'heal': {
        const amount = n(v);
        return Number.isNaN(amount) ? f : { ...f, hp: Math.min(max, f.hp + amount) };
      }
      case 'damage': {
        const amount = n(v);
        return Number.isNaN(amount) ? f : { ...f, hp: Math.max(1, f.hp - amount) };
      }
      case 'setHp': {
        const hp = n(v);
        return Number.isNaN(hp) ? f : { ...f, hp: Math.max(1, Math.min(max, Math.round(hp))) };
      }
      default:
        return f;
    }
  }

  const resolvePending = (s: GameState, id: string, apply: boolean): GameState => {
    const pending = s.pendingRules.find((p) => p.id === id);
    const rule = activeRules(data, s).find((r) => r.id === id);
    let next: GameState = { ...s, pendingRules: s.pendingRules.filter((p) => p.id !== id) };
    if (!pending || !rule) return next;
    next = { ...next, handledRules: [...next.handledRules, handledKey(rule, pending.round)] };
    return apply ? applyRule(next, rule) : next;
  };

  function reduce(s: GameState, action: GameAction): GameState {
    switch (action.type) {
      case 'reset':
        return { ...initialState(rng), level: s.level, playerCount: s.playerCount };

      case 'setLevel':
      case 'setPlayerCount': {
        const next =
          action.type === 'setLevel'
            ? { ...s, level: Math.min(7, Math.max(0, action.level)) }
            : { ...s, playerCount: Math.min(4, Math.max(1, action.count)) };
        // Rescale standee HP so damage taken is preserved.
        return {
          ...next,
          groups: next.groups.map((g) => ({
            ...g,
            standees: g.standees.map((st) => {
              const oldMax = maxHp(s, g.monster, st.type);
              const newMax = maxHp(next, g.monster, st.type);
              return { ...st, hp: Math.max(1, newMax - (oldMax - st.hp)) };
            }),
          })),
        };
      }

      case 'startScenario': {
        const scenario = data.scenarios.find((sc) => sc.id === action.id);
        if (!scenario) return s;
        const characters = action.characters
          ? action.characters.map((c) => newCharacter(c))
          : s.characters.map((c) => ({ ...c, hp: c.maxHp, initiative: undefined, conditions: [] }));
        let next: GameState = {
          ...initialState(rng),
          level: action.level !== undefined ? Math.min(7, Math.max(0, action.level)) : s.level,
          playerCount: action.characters ? Math.min(4, Math.max(1, action.characters.length)) : s.playerCount,
          characters,
          scenario: scenario.id,
          notes: action.notes ?? [],
        };
        for (const name of [...scenario.monsters, ...scenario.allies]) if (data.monsters[name]) next = withGroup(next, name);
        for (const room of scenario.initialRooms) next = spawnRoom(next, room);
        return queueRules(next, 'scenarioStart');
      }

      case 'endScenario':
        return { ...initialState(rng), level: s.level, playerCount: s.playerCount };

      case 'toggleNote':
        return { ...s, notes: s.notes.map((n) => (n.id === action.id ? { ...n, done: !n.done } : n)) };

      case 'reveal':
        return reveal(s, action.key);

      case 'addGroup':
        return data.monsters[action.monster] ? withGroup(s, action.monster) : s;

      case 'addStandee': {
        const m = data.monsters[action.monster];
        if (!m || !monsterTypes(m).includes(action.standeeType)) return s;
        return addStandee(s, action.monster, action.standeeType, action.number);
      }

      case 'setStandeeNumber': {
        const { monster, number, to } = action;
        const group = s.groups.find((g) => g.monster === monster);
        if (!group?.standees.some((st) => st.number === number) || to === number) return s;
        if (!Number.isInteger(to) || to < 1 || to > (data.monsters[monster]?.count || 99)) return s;
        // Numbers chosen by hand stay put when more standees are added.
        const swap = (st: Standee): Standee =>
          st.number === number
            ? { ...st, number: to, placed: undefined }
            : st.number === to
              ? { ...st, number, placed: undefined }
              : st;
        return mapGroup(s, monster, (g) => ({ ...g, standees: sortStandees(g.standees.map(swap)) }));
      }

      case 'changeStandeeHp': {
        const group = s.groups.find((g) => g.monster === action.monster);
        const st = group?.standees.find((x) => x.number === action.number);
        if (!group || !st) return s;
        const hp = Math.min(maxHp(s, group.monster, st.type), Math.max(0, st.hp + action.delta));
        if (hp === 0) {
          // Killed: the standee leaves the board and counts for "killed"/"dead" rules.
          return {
            ...mapGroup(s, action.monster, (g) => ({ ...g, standees: g.standees.filter((x) => x.number !== st.number) })),
            kills: { ...s.kills, [action.monster]: (s.kills[action.monster] ?? 0) + 1 },
          };
        }
        return mapGroup(s, action.monster, (g) => ({
          ...g,
          standees: g.standees.map((x) => (x.number === st.number ? { ...x, hp } : x)),
        }));
      }

      case 'toggleStandeeCondition':
        return mapGroup(s, action.monster, (g) => ({
          ...g,
          standees: g.standees.map((st) =>
            st.number === action.number ? { ...st, conditions: toggle(st.conditions, action.condition) } : st,
          ),
        }));

      case 'addCharacter': {
        if (action.memberId && s.characters.some((c) => c.memberId === action.memberId)) return s;
        const { type: _type, ...c } = action;
        return { ...s, characters: [...s.characters, newCharacter(c)] };
      }

      case 'addObjective':
        return addObjective(s, {
          name: action.name.trim() || 'Objective',
          maxHp: action.maxHp,
          initiative: action.initiative,
          escort: action.escort,
          marker: action.marker,
        });

      case 'changeObjectiveHp': {
        const o = s.objectives.find((x) => x.id === action.id);
        if (!o || o.maxHp === 0) return s;
        const hp = Math.min(o.maxHp, Math.max(0, o.hp + action.delta));
        // Destroyed objectives leave the board.
        if (hp === 0) return { ...s, objectives: s.objectives.filter((x) => x.id !== o.id) };
        return { ...s, objectives: s.objectives.map((x) => (x.id === o.id ? { ...x, hp } : x)) };
      }

      case 'toggleObjectiveCondition':
        return {
          ...s,
          objectives: s.objectives.map((x) =>
            x.id === action.id ? { ...x, conditions: toggle(x.conditions, action.condition) } : x,
          ),
        };

      case 'updateCharacter':
        return {
          ...s,
          characters: s.characters.map((c) => {
            if (c.id !== action.id) return c;
            const next = { ...c, ...action.patch };
            return { ...next, hp: Math.min(next.maxHp, Math.max(0, next.hp)) };
          }),
        };

      case 'toggleCharacterCondition':
        return {
          ...s,
          characters: s.characters.map((c) =>
            c.id === action.id ? { ...c, conditions: toggle(c.conditions, action.condition) } : c,
          ),
        };

      case 'drawAbilities':
        if (s.phase !== 'draw') return s;
        return { ...s, phase: 'play', groups: s.groups.map((g) => drawFor(g)) };

      case 'endRound': {
        // End-of-round rules see the round that is ending; start rules see the next one.
        const triggered = queueRules(s, 'endOfRound');
        const needsShuffle = s.modifiers.discard.some((c) => c === 'x2' || c === 'null');
        return {
          ...triggered,
          round: s.round + 1,
          phase: 'draw',
          turnsDone: [],
          groups: s.groups.map(endRoundFor),
          characters: s.characters.map((c) => ({ ...c, initiative: undefined })),
          elements: Object.fromEntries(
            ELEMENTS.map((e) => [
              e,
              s.permanentElements.includes(e) ? 'strong' : s.elements[e] === 'strong' ? 'waning' : 'inert',
            ]),
          ) as Record<Element, ElementState>,
          modifiers: needsShuffle ? reshuffleModifiers(s.modifiers) : { ...s.modifiers, lastDrawn: [] },
        };
      }

      case 'toggleTurnDone':
        if (s.phase !== 'play') return s;
        return {
          ...s,
          turnsDone: s.turnsDone.includes(action.key) ? s.turnsDone.filter((k) => k !== action.key) : [...s.turnsDone, action.key],
        };

      case 'cycleElement': {
        const order: ElementState[] = ['inert', 'strong', 'waning'];
        const cur = s.elements[action.element];
        return {
          ...s,
          elements: { ...s.elements, [action.element]: order[(order.indexOf(cur) + 1) % order.length] },
        };
      }

      case 'drawModifier':
        return { ...s, modifiers: drawModifiers(s.modifiers, action.count) };

      case 'addModifier': {
        const all = [...s.modifiers.drawPile, ...s.modifiers.discard];
        if (all.filter((c) => c === action.card).length >= MAX_BLESS_CURSE) return s;
        const pile = [...s.modifiers.drawPile, action.card];
        return { ...s, modifiers: { ...s.modifiers, drawPile: shuffle(pile, rng) } };
      }

      case 'removeModifier': {
        const i = s.modifiers.drawPile.indexOf(action.card);
        if (i < 0) return s;
        const pile = s.modifiers.drawPile.filter((_, j) => j !== i);
        return { ...s, modifiers: { ...s.modifiers, drawPile: pile } };
      }

      case 'shuffleModifiers':
        return { ...s, modifiers: reshuffleModifiers(s.modifiers) };

      case 'applyRule':
        return resolvePending(s, action.id, true);

      case 'dismissRule':
        return resolvePending(s, action.id, false);
    }
  }

  function newCharacter(c: NewCharacter): Character {
    const maxHp = Math.max(1, Math.round(c.maxHp) || 1);
    return {
      id: newId(),
      name: c.name.trim() || 'Character',
      hp: maxHp,
      maxHp,
      conditions: [],
      ...(c.memberId ? { memberId: c.memberId } : {}),
      ...(c.classId ? { classId: c.classId } : {}),
    };
  }

  const drawFor = (g: MonsterGroup): MonsterGroup => {
    if (g.current !== undefined || g.standees.length === 0) return g;
    let { drawPile, discard } = g;
    if (drawPile.length === 0) {
      drawPile = shuffle(discard, rng);
      discard = [];
    }
    if (drawPile.length === 0) return g;
    const [current, ...rest] = drawPile;
    return { ...g, drawPile: rest, discard, current };
  };

  const endRoundFor = (g: MonsterGroup): MonsterGroup => {
    if (g.current === undefined) return g;
    if (data.decks[g.deck]?.[g.current]?.shuffle) {
      return { ...g, current: undefined, discard: [], drawPile: freshPile(g.deck) };
    }
    return { ...g, current: undefined, discard: [...g.discard, g.current] };
  };

  const reshuffleModifiers = (m: ModifierDeck): ModifierDeck => ({
    drawPile: shuffle([...m.drawPile, ...m.discard], rng),
    discard: [],
    lastDrawn: [],
  });

  const drawModifiers = (m: ModifierDeck, count: number): ModifierDeck => {
    let { drawPile, discard } = m;
    const drawn: Modifier[] = [];
    for (let i = 0; i < count; i++) {
      if (drawPile.length === 0) {
        drawPile = shuffle(discard, rng);
        discard = [];
      }
      const [card, ...rest] = drawPile;
      if (!card) break;
      drawn.push(card);
      drawPile = rest;
      // Bless and curse leave the deck once drawn.
      if (card !== 'bless' && card !== 'curse') discard = [...discard, card];
    }
    return { drawPile, discard, lastDrawn: drawn };
  };

  /** After every action: swap decks if rules changed them, and check "always" rules (e.g. "when X dies"). */
  return function reducer(s: GameState, action: GameAction): GameState {
    const next = reduce(s, action);
    if (next === s || !next.scenario) return next;
    return queueRules(syncDecks(next), 'continuous');
  };
}

function toggle(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export interface TurnEntry {
  /** For objectives, id is the objective name: same-named objectives act together. */
  kind: 'character' | 'monster' | 'objective';
  id: string;
  name: string;
  initiative?: number;
}

export const turnKey = (t: Pick<TurnEntry, 'kind' | 'id'>) => `${t.kind}:${t.id}`;

/**
 * Initiative order. Ties: characters act before monsters (Frosthaven rule);
 * otherwise the input order is kept (Array.prototype.sort is stable).
 */
export function turnOrder(s: GameState, data: GameData): TurnEntry[] {
  const entries: TurnEntry[] = [
    ...s.characters.map((c) => ({ kind: 'character' as const, id: c.id, name: c.name, initiative: c.initiative })),
    ...s.groups
      .filter((g) => g.standees.length > 0)
      .map((g) => {
        const m = data.monsters[g.monster];
        const card = g.current !== undefined ? data.decks[g.deck]?.[g.current] : undefined;
        return { kind: 'monster' as const, id: g.monster, name: m.displayName, initiative: card?.initiative };
      }),
    ...[...new Set(s.objectives.filter((o) => o.initiative !== undefined).map((o) => o.name))].map((name) => ({
      kind: 'objective' as const,
      id: name,
      name,
      initiative: s.objectives.find((o) => o.name === name)!.initiative,
    })),
  ];
  return entries.sort((a, b) => {
    const ia = a.initiative ?? 100;
    const ib = b.initiative ?? 100;
    if (ia !== ib) return ia - ib;
    // Ties: characters, then objectives/NPCs, then monsters.
    const rank = { character: 0, objective: 1, monster: 2 };
    return rank[a.kind] - rank[b.kind];
  });
}
