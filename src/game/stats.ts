import { tryEvaluate } from './expression';
import type { Action, MonsterData, MonsterType, RawStat, ResolvedStat, StatEffect, Value } from './types';

export interface FormulaVars {
  /** Character count */
  C: number;
  /** Scenario level */
  L: number;
}

/**
 * Evaluates stat formulas like "Cx16", "(3xC)/2", "C+2", "[Math.floor(21xC/2)]".
 * Mirrors Gloomhaven Secretariat: the result is rounded with Math.round.
 * Unknown expressions return NaN so the UI can show the raw text instead.
 */
export function evalFormula(value: Value | undefined, vars: FormulaVars & Record<string, number>): number {
  if (value === undefined || value === '' || value === '-') return 0;
  const v = tryEvaluate(value, vars);
  return Number.isNaN(v) ? NaN : Math.round(v);
}

/**
 * Finds the stat line for a monster type at a level, filling missing fields
 * from baseStat (same rule as Gloomhaven Secretariat's Monster constructor),
 * then applies scenario stat effects.
 */
export function resolveStat(
  monster: MonsterData,
  type: MonsterType,
  level: number,
  vars: Omit<FormulaVars, 'L'>,
  effects: StatEffect[] = [],
): ResolvedStat | undefined {
  const base = monster.baseStat;
  const raw: RawStat | undefined = monster.stats.find(
    (s) => (s.type ?? base.type ?? 'normal') === type && (s.level ?? 0) === level,
  );
  if (!raw) return undefined;

  const pick = <K extends keyof RawStat>(key: K): RawStat[K] => (raw[key] !== undefined ? raw[key] : base[key]);
  const fv = { ...vars, L: level };

  const stat: ResolvedStat = {
    type,
    level,
    health: evalFormula(pick('health'), fv),
    movement: evalFormula(pick('movement'), fv),
    attack: evalFormula(pick('attack'), fv),
    range: evalFormula(pick('range'), fv),
    actions: pick('actions') ?? [],
    immunities: pick('immunities') ?? [],
    special: pick('special') ?? [],
    note: pick('note'),
    notes: [],
  };

  for (const e of effects) applyStatEffect(stat, e, fv);
  return stat;
}

/** Same semantics as GHS MonsterManager: "absolute" replaces, otherwise adds. H/M/A/R refer to the current value. */
function applyStatEffect(stat: ResolvedStat, e: StatEffect, vars: FormulaVars) {
  const numeric = (key: 'health' | 'movement' | 'attack' | 'range', letter: string) => {
    const value = e[key];
    if (value === undefined || value === '') return;
    const v = evalFormula(value, { ...vars, [letter]: stat[key] });
    if (Number.isNaN(v)) return;
    if (e.absolute) stat[key] = v;
    else if (key !== 'range' || stat.range) stat[key] = stat[key] + v;
  };
  numeric('health', 'H');
  numeric('movement', 'M');
  numeric('attack', 'A');
  numeric('range', 'R');
  if (e.absolute) {
    if (e.actions) stat.actions = e.actions;
    if (e.special) stat.special = e.special;
    if (e.immunities) stat.immunities = e.immunities;
  } else {
    if (e.actions) stat.actions = mergeActions(stat.actions, e.actions);
    if (e.special) stat.special = [...stat.special, ...e.special];
    if (e.immunities) stat.immunities = [...new Set([...stat.immunities, ...e.immunities])];
  }
  if (e.note) stat.notes.push(e.note);
}

const STACKING = new Set(['shield', 'retaliate']);

/** Adds actions, summing plain Shield/Retaliate bonuses (Shield 1 + Shield 1 = Shield 2). */
function mergeActions(current: Action[], extra: Action[]): Action[] {
  const out = [...current];
  for (const a of extra) {
    const i = out.findIndex(
      (b) =>
        STACKING.has(a.type) &&
        b.type === a.type &&
        !a.subActions?.length &&
        !b.subActions?.length &&
        typeof a.value === 'number' &&
        typeof b.value === 'number',
    );
    if (i >= 0) out[i] = { ...out[i], value: (out[i].value as number) + (a.value as number) };
    else out.push(a);
  }
  return out;
}

/** Which standee types a monster can have. Bosses only have "boss". */
export function monsterTypes(monster: MonsterData): MonsterType[] {
  return monster.boss ? ['boss'] : ['normal', 'elite'];
}
