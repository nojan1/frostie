// Shapes of the imported Gloomhaven Secretariat data (only the parts we use).

export type MonsterType = 'normal' | 'elite' | 'boss';

export type Value = number | string;

export interface Action {
  type: string;
  value?: Value;
  valueType?: 'plus' | 'minus' | 'add' | 'subtract' | 'fixed';
  valueObject?: unknown;
  small?: boolean;
  subActions?: Action[];
}

export interface RawStat {
  type?: MonsterType;
  level?: number;
  health?: Value;
  movement?: Value;
  attack?: Value;
  range?: Value;
  actions?: Action[];
  immunities?: string[];
  special?: Action[][];
  note?: string;
}

export interface MonsterData {
  name: string;
  displayName: string;
  deck: string;
  count: number;
  boss: boolean;
  flying: boolean;
  hidden: boolean;
  /** Portrait file name in public/images/monsters, if one exists. */
  thumbnail?: string;
  baseStat: RawStat;
  stats: RawStat[];
}

export interface AbilityCard {
  name: string;
  cardId: number;
  initiative: number;
  shuffle: boolean;
  actions: Action[];
  bottomActions?: Action[];
}

export interface RoomMonster {
  name: string;
  type?: MonsterType;
  player2?: MonsterType;
  player3?: MonsterType;
  player4?: MonsterType;
}


export interface ScenarioData {
  /** Unique id. Equals index for campaign scenarios, "solo-<index>" for solo scenarios. */
  id: string;
  index: string;
  name: string;
  group?: string;
  monsters: string[];
  allies: string[];
  objectives: ScenarioObjective[];
  initialRooms: Room[];
  rules: ScenarioRule[];
  /** Extra rooms or sections that spawn monsters (or add rules) when revealed. */
  reveals: Reveal[];
}

export interface Reveal {
  key: string;
  label: string;
  /** Section index for sections ("5.3"), used by rules that say "read section X". */
  section?: string;
  rooms: Room[];
  rules: ScenarioRule[];
}

export interface FigureIdentifier {
  type?: string;
  edition?: string;
  name?: string;
  marker?: string;
  tags?: string[];
  number?: string;
  hp?: string;
}

export interface FigureRule {
  identifier?: FigureIdentifier;
  type: string;
  value?: string;
}

export interface RuleSpawn {
  monster: RoomMonster;
  count?: Value;
  marker?: string;
  manual?: boolean;
  summon?: boolean;
}

export interface StatEffect {
  health?: Value;
  movement?: Value;
  attack?: Value;
  range?: Value;
  actions?: Action[];
  special?: Action[][];
  immunities?: string[];
  deck?: string;
  absolute?: boolean;
  note?: string;
}

/** A scenario/section special rule, in Gloomhaven Secretariat's format. */
export interface ScenarioRule {
  /** Stable id: "scenario:<index>:<n>" or "section:<index>:<n>". */
  id: string;
  round?: string;
  start?: boolean;
  always?: boolean;
  once?: boolean;
  alwaysApply?: boolean;
  note?: string;
  noteTop?: string;
  spawns?: RuleSpawn[];
  sections?: string[];
  elements?: { type: string; state: string }[];
  figures?: FigureRule[];
  statEffects?: { identifier: FigureIdentifier; statEffect: StatEffect; note?: string }[];
  disableRules?: { scenario: string; index: number; section: boolean }[];
  requiredRules?: { scenario: string; index: number; section: boolean }[];
  finish?: 'won' | 'lost';
}

export interface Room {
  roomNumber: number;
  ref?: string;
  monster: RoomMonster[];
  /** 1-based indexes into ScenarioData.objectives, one per objective placed. */
  objectives?: number[];
}

/** An objective or NPC a scenario places: door, crate, altar, escort… */
export interface ScenarioObjective {
  name: string;
  /** HP formula ("L+C", "Cx(L+2)") or a number. */
  health: string | number;
  marker?: string;
  /** Fights on the players' side (escort). */
  escort?: boolean;
  /** Acts in the turn order at this initiative. */
  initiative?: number;
}

/** A playable character class. */
export interface CharacterClass {
  name: string;
  displayName: string;
  /** Unlocked during the campaign (codename only, no spoiler). */
  spoiler: boolean;
  color: string;
  /** Max HP at levels 1–9. */
  health: number[];
  /** Icon file name in public/images/characters. */
  icon?: string;
}

/** A scenario's place in the campaign: how it is unlocked, blocked and linked. */
export interface CampaignScenario {
  id: string;
  index: string;
  name: string;
  group?: string;
  /** Character a solo scenario belongs to. */
  solo?: string;
  initial: boolean;
  complexity?: number;
  flowChartGroup?: string;
  /** Map grid location, e.g. "N6". */
  location?: string;
  unlocks: string[];
  links: string[];
  blocks: string[];
  /** Any one of these sets of scenarios must be completed. */
  requires: string[][];
  buildings: string[];
  stickers: string[];
  /** Sections (events, buildings, puzzles…) that unlock this scenario. */
  unlockedBySections: { section: string; name: string }[];
  /** Has monster data, so it can be played in the app. */
  playable: boolean;
}

export interface GameData {
  source: { repo: string; commit: string; license: string; importedAt: string };
  conditions: string[];
  monsters: Record<string, MonsterData>;
  decks: Record<string, AbilityCard[]>;
  characters: CharacterClass[];
  scenarios: ScenarioData[];
  campaign: CampaignScenario[];
  labels: { custom: Record<string, Record<string, string>>; scenarioRules: Record<string, unknown> };
}

/** A monster stat line with formulas evaluated and base stats merged in. */
export interface ResolvedStat {
  type: MonsterType;
  level: number;
  health: number;
  movement: number;
  attack: number;
  range: number;
  actions: Action[];
  immunities: string[];
  special: Action[][];
  note?: string;
  /** Notes from scenario stat effects. */
  notes: string[];
}
