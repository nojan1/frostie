// Scenario special rules, following Gloomhaven Secretariat's ScenarioRulesManager semantics
// closely enough for table use:
//   - "start" rules fire at the start of round R; other timed rules fire at the end of round R.
//   - "always" rules are also checked continuously (e.g. "when all X are dead, read section Y").
//   - "once" rules fire at most once per scenario.
//   - "alwaysApply" stat effects are passive and change monster stats while their source is active.
// Triggered rules become prompts; the players confirm (Apply) or skip (Dismiss) them.

import { resolveLabel, type Labels } from './actions';
import { tryEvaluate } from './expression';
import type { FigureIdentifier, FigureRule, GameData, RuleSpawn, ScenarioData, ScenarioRule, StatEffect } from './types';

/** The parts of GameState the rules engine reads. Kept structural to avoid an import cycle. */
export interface RuleState {
  scenario?: string;
  revealed: string[];
  round: number;
  playerCount: number;
  level: number;
  groups: { monster: string; ally?: boolean; standees: { number: number; hp: number }[] }[];
  characters: { name: string; hp: number }[];
  kills: Record<string, number>;
  disabledRules: string[];
  appliedRules: string[];
  handledRules: string[];
}

export type Moment = 'scenarioStart' | 'endOfRound' | 'continuous';

const CONDITION_TYPES = new Set(['present', 'dead', 'killed', 'exhausted', 'initiative']);

export function currentScenario(data: GameData, s: Pick<RuleState, 'scenario'>): ScenarioData | undefined {
  return data.scenarios.find((sc) => sc.id === s.scenario);
}

/** Rules from the scenario and every revealed section, minus disabled ones. */
export function activeRules(data: GameData, s: RuleState): ScenarioRule[] {
  const scenario = currentScenario(data, s);
  if (!scenario) return [];
  const rules = [...scenario.rules, ...scenario.reveals.filter((r) => s.revealed.includes(r.key)).flatMap((r) => r.rules)];
  return rules.filter((r) => !s.disabledRules.includes(r.id));
}

/** Id of a rule referenced by disableRules/requiredRules, within the current scenario's group. */
export function ruleRefId(ref: { scenario: string; index: number; section: boolean }, group?: string): string {
  const prefix = group ? `${group}-` : '';
  return `${ref.section ? 'section' : 'scenario'}:${prefix}${ref.scenario}:${ref.index}`;
}

/** Key used to remember that a rule prompt was handled (once rules: forever, others: per round). */
export function handledKey(rule: ScenarioRule, round: number): string {
  return rule.once ? rule.id : `${rule.id}@${round}`;
}

function nameMatches(pattern: string | undefined, name: string): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(`^(?:${pattern})$`).test(name);
  } catch {
    return pattern === name;
  }
}

function matchingStandees(s: RuleState, id: FigureIdentifier | undefined, includeAllies: boolean) {
  return s.groups
    .filter((g) => nameMatches(id?.name, g.monster) && (includeAllies || !g.ally || id?.name !== '.*'))
    .flatMap((g) =>
      g.standees
        .filter((st) => !id?.number || !!tryEvaluate(id.number, { N: st.number }, 0))
        .map((st) => ({ monster: g.monster, standee: st })),
    );
}

type Check = 'pass' | 'fail' | 'unsupported';

/** Evaluates the figure conditions (present/dead/killed/...) of a rule. */
export function checkFigures(rule: ScenarioRule, s: RuleState): Check {
  let result: Check = 'pass';
  for (const f of rule.figures ?? []) {
    if (!CONDITION_TYPES.has(f.type)) continue; // effects, not conditions
    const id = f.identifier;
    if (!id || id.marker || id.tags?.length || id.hp) {
      result = 'unsupported';
      continue;
    }
    const C = s.playerCount;
    const isMonster = !id.type || id.type === 'monster';
    let ok: boolean;
    switch (f.type) {
      case 'present': {
        const min = f.value ? tryEvaluate(f.value.split(':')[0], { C, L: s.level }, 1) : 1;
        const count = isMonster
          ? matchingStandees(s, id, true).length
          : s.characters.filter((c) => c.hp > 0 && nameMatches(id.name, c.name.toLowerCase())).length;
        ok = count >= min;
        break;
      }
      case 'dead': {
        if (!isMonster) return 'unsupported';
        const max = f.value ? tryEvaluate(f.value.split(':')[0], { C, L: s.level }, 0) : 0;
        // Require that at least one matching monster has been killed, so the rule
        // doesn't fire for monsters that simply haven't been spawned yet.
        const killed = Object.entries(s.kills).some(([m, n]) => n > 0 && nameMatches(id.name, m));
        ok = killed && matchingStandees(s, id, false).length <= max;
        break;
      }
      case 'killed': {
        if (!isMonster) return 'unsupported';
        const killed = Object.entries(s.kills)
          .filter(([m]) => nameMatches(id.name, m))
          .reduce((n, [, k]) => n + k, 0);
        if (f.value === 'all') ok = killed > 0 && matchingStandees(s, id, true).length === 0;
        else ok = killed > 0 && killed >= tryEvaluate(f.value ?? '1', { C, L: s.level }, 1);
        break;
      }
      case 'exhausted': {
        const exhausted = s.characters.filter((c) => c.hp <= 0).length;
        ok = exhausted > 0 && exhausted >= tryEvaluate(f.value ?? '1', { C, L: s.level }, 1);
        break;
      }
      default:
        result = 'unsupported';
        continue;
    }
    if (!ok) return 'fail';
  }
  return result;
}

function roundMatches(rule: ScenarioRule, R: number, C: number): boolean {
  return !!tryEvaluate(rule.round ?? 'false', { R, C }, 0);
}

/** A rule that only carries passive stat effects never needs a prompt. */
function isPassive(rule: ScenarioRule): boolean {
  return !!rule.alwaysApply && !!rule.statEffects?.length;
}

function hasContent(rule: ScenarioRule): boolean {
  return !!(
    rule.note ||
    rule.noteTop ||
    rule.spawns?.length ||
    rule.sections?.length ||
    rule.elements?.length ||
    rule.finish ||
    rule.disableRules?.length ||
    rule.statEffects?.length ||
    rule.figures?.some((f) => !CONDITION_TYPES.has(f.type))
  );
}

/**
 * Which rules trigger right now.
 *   scenarioStart: start rules for round 1 (+ always rules)
 *   endOfRound:    end rules for this round, start rules for the next round (+ always rules)
 *   continuous:    only always rules (checked after every change)
 */
export function triggeredRules(data: GameData, s: RuleState, moment: Moment): ScenarioRule[] {
  const C = s.playerCount;
  return activeRules(data, s).filter((rule) => {
    if (isPassive(rule) || !hasContent(rule)) return false;
    const group = currentScenario(data, s)?.group;
    if (rule.requiredRules?.some((r) => !s.appliedRules.includes(ruleRefId(r, group)))) return false;

    const R = rule.start ? (moment === 'endOfRound' ? s.round + 1 : s.round) : s.round;
    const timed =
      moment === 'scenarioStart' ? !!rule.start : moment === 'endOfRound' ? true : false;
    if (!(rule.always || timed)) return false;
    if (!roundMatches(rule, R, C)) return false;
    if (s.handledRules.includes(handledKey(rule, R))) return false;
    if (rule.once && s.handledRules.includes(rule.id)) return false;

    const check = checkFigures(rule, s);
    if (check === 'fail') return false;
    // Can't verify the condition automatically: only prompt at round boundaries, never continuously.
    if (check === 'unsupported' && moment === 'continuous') return false;
    return true;
  });
}

/** Passive stat effects that currently apply to a monster, plus a deck override if any. */
export function statEffectsFor(data: GameData, s: RuleState, monster: string): { effects: StatEffect[]; deck?: string } {
  const effects: StatEffect[] = [];
  let deck: string | undefined;
  for (const rule of activeRules(data, s)) {
    if (!rule.statEffects?.length) continue;
    const on = (rule.alwaysApply && roundMatches(rule, s.round, s.playerCount)) || s.appliedRules.includes(rule.id);
    if (!on) continue;
    for (const se of rule.statEffects) {
      if (se.identifier.type && se.identifier.type !== 'monster') continue;
      if (!nameMatches(se.identifier.name, monster)) continue;
      effects.push({ ...se.statEffect, note: se.note ?? se.statEffect.note });
      if (se.statEffect.deck && data.decks[se.statEffect.deck]) deck = se.statEffect.deck;
    }
  }
  return { effects, deck };
}

// ---------------------------------------------------------------- descriptions

export function spawnType(spawn: RuleSpawn['monster'], playerCount: number) {
  const players = Math.min(4, Math.max(2, playerCount)) as 2 | 3 | 4;
  return spawn.type ?? spawn[`player${players}`];
}

export function spawnCount(spawn: RuleSpawn, s: Pick<RuleState, 'playerCount' | 'level'>): number {
  if (spawn.count === undefined) return 1;
  return Math.max(0, Math.round(tryEvaluate(spawn.count, { C: s.playerCount, L: s.level }, 1)));
}

function who(id: FigureIdentifier | undefined, data: GameData): string {
  if (!id) return 'figures';
  if (id.type === 'character') return id.name === '.*' ? 'all characters' : (id.name ?? 'character');
  if (id.name === '.*' || !id.name) return id.type === 'character' ? 'all characters' : 'all monsters';
  return id.name
    .split('|')
    .map((n) => data.monsters[n]?.displayName ?? n)
    .join(' / ');
}

function describeFigure(f: FigureRule, data: GameData, labels: Labels): string {
  const target = who(f.identifier, data);
  const value = f.value ? resolveLabel(String(f.value), labels) : '';
  switch (f.type) {
    case 'present':
      return `If ${target} ${f.value ? `(at least ${value}) ` : ''}are present`;
    case 'dead':
      return `If ${target} ${f.value ? `(at most ${value} left) ` : ''}are dead`;
    case 'killed':
      return `If ${f.value === 'all' ? 'all' : (value || '1')} ${target} have been killed`;
    case 'exhausted':
      return `If ${value || '1'} character(s) are exhausted`;
    case 'initiative':
      return `If ${target} have initiative ${value}`;
    case 'gainCondition':
      return `${target} gain ${value}`;
    case 'permanentCondition':
      return `${target} gain permanent ${value}`;
    case 'loseCondition':
      return `${target} lose ${value}`;
    case 'heal':
      return `Heal ${target} by ${value}`;
    case 'damage':
      return `${target} suffer ${value} damage`;
    case 'setHp':
      return `Set ${target} HP to ${value.replace(/^\[|\]$/g, '')}`;
    case 'remove':
      return `Remove ${target}`;
    case 'amAdd':
      return `Add ${value.replace(':', ' × ')} to ${target}' modifier decks`;
    case 'discard':
      return `${target} discard ${value} card(s)`;
    default:
      return `${f.type} ${target} ${value}`.trim();
  }
}

export interface RuleDescription {
  lines: string[];
  /** Things Apply will do automatically. */
  automatic: string[];
}

export function describeRule(rule: ScenarioRule, data: GameData, s: RuleState): RuleDescription {
  const labels = data.labels;
  const lines: string[] = [];
  const automatic: string[] = [];
  if (rule.noteTop) lines.push(resolveLabel(rule.noteTop, labels));
  if (rule.note) lines.push(resolveLabel(rule.note, labels));
  for (const f of rule.figures ?? []) {
    const text = describeFigure(f, data, labels);
    if (CONDITION_TYPES.has(f.type)) lines.push(`${text}:`);
    else if (isAutomaticFigure(f)) automatic.push(text);
    else lines.push(text);
  }
  for (const sp of rule.spawns ?? []) {
    const m = data.monsters[sp.monster.name];
    const type = spawnType(sp.monster, s.playerCount);
    if (!m || !type) continue;
    const n = spawnCount(sp, s);
    const text = `Spawn ${n} × ${m.boss ? '' : `${type} `}${m.displayName}${sp.marker ? ` at marker ${sp.marker}` : ''}`;
    if (sp.manual) lines.push(`${text} (place manually if applicable)`);
    else automatic.push(text);
  }
  const scenario = currentScenario(data, s);
  for (const sec of rule.sections ?? []) {
    const reveal = scenario?.reveals.find((r) => r.section === sec);
    (reveal ? automatic : lines).push(`Read section ${sec}`);
  }
  for (const e of rule.elements ?? []) {
    automatic.push(`${e.type} becomes strong${e.state === 'always' ? ' (stays strong)' : ''}`);
  }
  for (const se of rule.statEffects ?? []) {
    automatic.push(`Stat change for ${who(se.identifier, data)}${se.note ? `: ${resolveLabel(se.note, labels)}` : ''}`);
  }
  if (rule.disableRules?.length) automatic.push('Ends an earlier special rule');
  if (rule.finish) lines.push(rule.finish === 'won' ? 'The scenario is won!' : 'The scenario is lost.');
  return { lines, automatic };
}

const AUTOMATIC_FIGURES = new Set(['gainCondition', 'permanentCondition', 'loseCondition', 'heal', 'damage', 'setHp', 'remove']);

export function isAutomaticFigure(f: FigureRule): boolean {
  if (!AUTOMATIC_FIGURES.has(f.type)) return false;
  const id = f.identifier;
  if (!id || id.marker || id.tags?.length || id.hp) return false;
  return !id.type || id.type === 'monster' || id.type === 'character';
}

export { nameMatches };
