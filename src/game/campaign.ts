// Campaign progress: which scenarios are done, and from that which are available,
// locked or blocked, plus a left-to-right flowchart layout of how they connect.

import type { CampaignScenario, GameData } from './types';

/** A character in the party roster (shared by everyone in the party). */
export interface PartyMember {
  id: string;
  /** Character name, as the player calls them. */
  name: string;
  /** CharacterClass.name */
  classId: string;
  level: number;
}

export type LogKind = 'started' | 'completed' | 'abandoned' | 'unlocked' | 'undone';

/** Something that happened in the campaign, newest last. */
export interface LogEntry {
  id: string;
  /** ISO time on the device that recorded it. */
  at: string;
  kind: LogKind;
  scenario?: string;
  level?: number;
  /** Character names. */
  characters?: string[];
  /** Round the scenario ended in. */
  rounds?: number;
  /** Scenarios that became unlocked / blocked because of this. */
  unlocked?: string[];
  blocked?: string[];
  /** Done in the campaign view instead of by playing. */
  manual?: boolean;
  /** Reminders that were shown when the scenario started. */
  notes?: string[];
}

/** A reminder shown when the next scenario starts ("start with wound"). */
export interface Note {
  id: string;
  text: string;
  at: string;
  /** Scenario that was being played or had just ended when it was written. */
  scenario?: string;
}

export interface CampaignState {
  /** Shown in the campaign list; empty if never named. */
  name: string;
  /** The party's characters; a scenario starts with some of them. */
  members: PartyMember[];
  log: LogEntry[];
  /** Reminders for the next scenario; moved into the game when it starts. */
  notes: Note[];
  completed: string[];
  /** Scenarios unlocked by something the app can't track (events, buildings, puzzles). */
  manualUnlocks: string[];
  /** Owned buildings/stickers, as "building:boat" or "sticker:into-the-forest". */
  owned: string[];
  showSpoilers: boolean;
}

export const emptyCampaign = (): CampaignState => ({
  name: '',
  members: [],
  log: [],
  notes: [],
  completed: [],
  manualUnlocks: [],
  owned: [],
  showSpoilers: false,
});

/** Max HP for a class at a level (1–9); undefined for an unknown class. */
export function classHealth(data: GameData, classId: string | undefined, level: number): number | undefined {
  const c = data.characters.find((x) => x.name === classId);
  return c?.health[Math.min(9, Math.max(1, level)) - 1];
}

/** Frosthaven scenario level: half the party's average level, rounded up, plus the difficulty (-1 easy … +2 very hard). */
export function recommendedLevel(levels: number[], difficulty = 0): number {
  if (levels.length === 0) return 1;
  const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
  return Math.min(7, Math.max(0, Math.ceil(avg / 2) + difficulty));
}

export const newId = () => `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;

export function newNote(text: string, scenario?: string, now = new Date()): Note {
  return { id: newId(), text: text.trim(), at: now.toISOString(), ...(scenario ? { scenario } : {}) };
}

/** Scenarios that went from locked to open, and that became blocked, between two campaign states. */
export function unlockChanges(data: GameData, before: CampaignState, after: CampaignState) {
  const idx = campaignIndex(data);
  const unlocked: string[] = [];
  const blocked: string[] = [];
  for (const c of data.campaign) {
    if (c.group === 'solo') continue;
    const a = scenarioStatus(c, before, idx).status;
    const b = scenarioStatus(c, after, idx).status;
    if (a === 'locked' && (b === 'available' || b === 'needs')) unlocked.push(c.id);
    if (a !== 'blocked' && b === 'blocked') blocked.push(c.id);
  }
  return { unlocked, blocked };
}

export type LogEvent = Omit<LogEntry, 'id' | 'at' | 'unlocked' | 'blocked'>;

/**
 * Applies a campaign change and records it in the log: the event, if given, with the
 * scenarios it unlocked or blocked; otherwise an 'unlocked' entry if anything opened up.
 */
export function changeCampaign(
  data: GameData,
  before: CampaignState,
  change: (c: CampaignState) => CampaignState,
  event?: LogEvent,
  now = new Date(),
): CampaignState {
  const after = change(before);
  if (after === before && !event) return before;
  const { unlocked, blocked } = unlockChanges(data, before, after);
  if (!event && !unlocked.length && !blocked.length) return after;
  const entry: LogEntry = {
    id: newId(),
    at: now.toISOString(),
    ...(event ?? { kind: 'unlocked' as const }),
    ...(unlocked.length ? { unlocked } : {}),
    ...(blocked.length ? { blocked } : {}),
  };
  return { ...after, log: [...after.log, entry] };
}

export type Status = 'completed' | 'available' | 'needs' | 'locked' | 'blocked';

export interface ScenarioStatus {
  status: Status;
  /** Completed scenarios that unlock or link to this one. */
  unlockedBy: string[];
  /** Completed scenarios that block this one. */
  blockedBy: string[];
  /** Human-readable unmet requirements. */
  missing: string[];
}

export const ownedKey = (kind: 'building' | 'sticker', name: string) => `${kind}:${name}`;

export function prettySticker(sticker: string): string {
  const [name, count] = sticker.split(':');
  const words = name.replace(/-/g, ' ');
  return count ? `${words} ×${count}` : words;
}

export function campaignIndex(data: GameData) {
  const byId = new Map(data.campaign.map((c) => [c.id, c]));
  // Reverse edges: who unlocks / links / blocks a scenario.
  const unlockers = new Map<string, string[]>();
  const blockers = new Map<string, string[]>();
  for (const c of data.campaign) {
    for (const t of new Set([...c.unlocks, ...c.links])) unlockers.set(t, [...(unlockers.get(t) ?? []), c.id]);
    for (const t of c.blocks) blockers.set(t, [...(blockers.get(t) ?? []), c.id]);
  }
  return { byId, unlockers, blockers };
}

export type CampaignIndex = ReturnType<typeof campaignIndex>;

export function scenarioStatus(c: CampaignScenario, s: CampaignState, idx: CampaignIndex): ScenarioStatus {
  const done = new Set(s.completed);
  const unlockedBy = (idx.unlockers.get(c.id) ?? []).filter((id) => done.has(id));
  const blockedBy = (idx.blockers.get(c.id) ?? []).filter((id) => done.has(id));

  const missing: string[] = [];
  if (c.requires.length && !c.requires.some((set) => set.every((id) => done.has(id)))) {
    missing.push(`Complete ${c.requires.map((set) => set.map((id) => `#${idx.byId.get(id)?.index ?? id}`).join(' + ')).join(' or ')}`);
  }
  for (const b of c.buildings) if (!s.owned.includes(ownedKey('building', b))) missing.push(`Needs the ${b}`);
  for (const st of c.stickers) if (!s.owned.includes(ownedKey('sticker', st))) missing.push(`Needs “${prettySticker(st)}”`);

  // Solo scenarios are unlocked by the character reaching level 5; treat them as open.
  const unlocked = c.initial || c.group === 'solo' || unlockedBy.length > 0 || s.manualUnlocks.includes(c.id);

  let status: Status;
  if (done.has(c.id)) status = 'completed';
  else if (blockedBy.length) status = 'blocked';
  else if (!unlocked) status = 'locked';
  else if (missing.length) status = 'needs';
  else status = 'available';
  return { status, unlockedBy, blockedBy, missing };
}

/** Whether to hide a scenario's name (not yet unlocked, spoilers off). */
export function isHidden(st: ScenarioStatus, s: CampaignState): boolean {
  return !s.showSpoilers && st.status === 'locked';
}

/** All building/sticker requirements that appear anywhere in the campaign. */
export function campaignRequirements(data: GameData) {
  const buildings = [...new Set(data.campaign.flatMap((c) => c.buildings))].sort();
  const stickers = [...new Set(data.campaign.flatMap((c) => c.stickers))].sort();
  return { buildings, stickers };
}

// ---------------------------------------------------------------- flowchart layout

export interface FlowNode {
  id: string;
  /** Grid column and row (whole chart). */
  col: number;
  row: number;
}

export interface FlowEdge {
  from: string;
  to: string;
  kind: 'unlock' | 'link' | 'block';
}

export interface FlowLane {
  group: string;
  label: string;
  row: number;
  rows: number;
}

const LANES: [string, string][] = [
  ['intro', 'Introduction'],
  ['algox-1', 'Algox I'],
  ['algox-2', 'Algox II'],
  ['algox-3', 'Algox III'],
  ['lurker', 'Lurkers'],
  ['unfettered', 'Unfettered'],
  ['puzzle-book', 'Puzzle book'],
  ['personal-quests', 'Personal quests'],
  ['job-postings', 'Job postings'],
  ['random-scenarios', 'Random scenarios'],
  ['other', 'Other'],
];

/**
 * Flowchart layout, left to right, one horizontal lane per campaign branch
 * (the flowChartGroup in the data). Within a lane a scenario's column is the
 * length of the longest unlock chain leading to it. Scenarios with no scenario
 * unlocking them (events, buildings, puzzles) are wrapped into a small grid at
 * the start of their lane. Rows follow the average row of a node's parents.
 */
export function flowLayout(data: GameData): { nodes: FlowNode[]; edges: FlowEdge[]; lanes: FlowLane[]; cols: number; rows: number } {
  const scenarios = data.campaign.filter((c) => c.group !== 'solo');
  const ids = new Set(scenarios.map((c) => c.id));
  const edges: FlowEdge[] = [];
  for (const c of scenarios) {
    for (const t of c.unlocks) if (ids.has(t)) edges.push({ from: c.id, to: t, kind: 'unlock' });
    for (const t of c.links) if (ids.has(t) && !c.unlocks.includes(t)) edges.push({ from: c.id, to: t, kind: 'link' });
    for (const t of c.blocks) if (ids.has(t)) edges.push({ from: c.id, to: t, kind: 'block' });
  }
  const parents = new Map<string, string[]>();
  for (const e of edges) if (e.kind !== 'block') parents.set(e.to, [...(parents.get(e.to) ?? []), e.from]);

  const rank = new Map<string, number>();
  const visiting = new Set<string>();
  const rankOf = (id: string): number => {
    if (rank.has(id)) return rank.get(id)!;
    if (visiting.has(id)) return 0; // cycle guard
    visiting.add(id);
    const ps = parents.get(id) ?? [];
    const r = ps.length ? Math.max(...ps.map(rankOf)) + 1 : 0;
    visiting.delete(id);
    rank.set(id, r);
    return r;
  };
  scenarios.forEach((c) => rankOf(c.id));

  const num = (c: CampaignScenario) => parseFloat(c.index) || 0;
  const pos = new Map<string, FlowNode>();
  const lanes: FlowLane[] = [];
  let laneRow = 0;
  const known = new Set(LANES.map(([g]) => g));
  const laneOf = (c: CampaignScenario) => (c.flowChartGroup && known.has(c.flowChartGroup) ? c.flowChartGroup : 'other');

  for (const [group, label] of LANES) {
    const members = scenarios.filter((c) => laneOf(c) === group);
    if (!members.length) continue;
    const maxRank = Math.max(...members.map((c) => rank.get(c.id)!));
    const byRank = Array.from({ length: maxRank + 1 }, (_, r) => members.filter((c) => rank.get(c.id) === r));
    const cap = Math.max(4, ...byRank.slice(1).map((col) => col.length));

    const roots = byRank[0].sort((a, b) => Number(b.initial) - Number(a.initial) || num(a) - num(b));
    const rootCols = Math.max(1, Math.ceil(roots.length / cap));
    roots.forEach((c, i) => pos.set(c.id, { id: c.id, col: Math.floor(i / cap), row: laneRow + (i % cap) }));

    for (let r = 1; r <= maxRank; r++) {
      const key = (c: CampaignScenario) => {
        const ps = (parents.get(c.id) ?? []).filter((p) => pos.has(p));
        return ps.length ? ps.reduce((n, p) => n + pos.get(p)!.row, 0) / ps.length : laneRow + cap;
      };
      byRank[r].sort((a, b) => key(a) - key(b) || num(a) - num(b));
      byRank[r].forEach((c, i) => pos.set(c.id, { id: c.id, col: rootCols - 1 + r, row: laneRow + i }));
    }
    const rows = Math.max(Math.min(cap, roots.length), ...byRank.slice(1).map((col) => col.length));
    lanes.push({ group, label, row: laneRow, rows });
    laneRow += rows;
  }

  const nodes = [...pos.values()];
  return { nodes, edges, lanes, cols: Math.max(...nodes.map((n) => n.col)) + 1, rows: laneRow };
}
