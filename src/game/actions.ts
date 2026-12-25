import type { Action, GameData, ResolvedStat } from './types';

export interface RenderedAction {
  text: string;
  /** Icon path under /images, if there is one for this action. */
  icon?: string;
  small: boolean;
  /** Hex layout for area attacks: [x, y, kind] where kind is "target" | "active" | other. */
  area?: [number, number, string][];
  children: RenderedAction[];
}

export type Labels = GameData['labels'];

const ICON_ACTIONS = new Set(['attack', 'move', 'range', 'heal', 'shield', 'retaliate', 'jump', 'target', 'teleport', 'loot', 'fly', 'damage']);
const CONDITION_STYLE_ACTIONS = new Set(['push', 'pull', 'pierce', 'swing']);

/** Image path for an action, condition or element. Returns undefined when we have no icon. */
export function iconFor(kind: 'action' | 'condition' | 'element', name: string): string | undefined {
  const base = import.meta.env.BASE_URL;
  if (kind === 'element') return `${base}images/elements/${name}.svg`;
  if (kind === 'condition') return `${base}images/conditions/${name}.svg`;
  if (CONDITION_STYLE_ACTIONS.has(name)) return `${base}images/conditions/${name}.svg`;
  if (ICON_ACTIONS.has(name)) return `${base}images/actions/${name}.svg`;
  return undefined;
}

/** Readable text for "%game.…%" placeholders (icons in the official app). */
function gameLabel(key: string): string {
  const [path, value] = key.split(':') as [string, string | undefined];
  const parts = path.split('.');
  const [kind] = parts;
  const last = parts[parts.length - 1];
  switch (kind) {
    case 'target':
      return last === 'all' ? 'all' : 'target';
    case 'mapMarker':
      return `marker ${last}`;
    case 'damage':
      return value ? `${value} damage` : 'damage';
    case 'characterIconIdentity':
      return parts[1] ?? '';
    case 'attackmodifier':
      return last === 'double' ? '×2' : last;
    case 'card':
      return last === 'experience' ? `${value ?? ''} XP`.trim() : last;
    case 'element':
      return parts[1] === 'consume' ? `consume ${parts[2] ?? 'element'}` : last;
    case 'action':
      if (parts[2] === 'valueSign') {
        const n = Number(value);
        return `${n >= 0 ? '+' : ''}${value} ${cap(parts[1])}`;
      }
      return value ? `${cap(parts[1])} ${value}` : cap(parts[1]);
    case 'condition':
      return cap(last);
    default:
      return value ? `${cap(last)} ${value}` : last;
  }
}

function lookupRuleLabel(rules: Record<string, unknown>, path: string): string | undefined {
  if (typeof rules[path] === 'string') return rules[path] as string;
  // Nested labels: "115.1" -> rules["115"]["1"], "115" -> rules["115"][""]
  const [head, ...rest] = path.split('.');
  let node: unknown = rules[head];
  for (const part of rest) node = (node as Record<string, unknown> | undefined)?.[part];
  if (typeof node === 'string') return node;
  if (node && typeof node === 'object' && typeof (node as Record<string, unknown>)['']  === 'string') {
    return (node as Record<string, string>)[''];
  }
  return undefined;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const SPECIAL_TARGETS: Record<string, string> = {
  self: 'Self',
  enemiesAdjacent: 'All adjacent enemies',
  focusEnemyFarthest: 'Focus: farthest enemy',
  enemiesMovedThroughAdjacent: 'All enemies moved through or adjacent to',
  enemyOneAll: 'One enemy, all allies',
  allies: 'All allies',
  alliesAdjacent: 'All adjacent allies',
  allAdjacent: 'All adjacent figures',
};

/** Replaces %data.custom.fh.x.y% and %game.*% placeholders with readable text. */
export function resolveLabel(text: string, labels: Labels): string {
  return text
    .replace(/%data\.custom\.fh\.([^.%]+)\.([^%]+)%/g, (_, group: string, key: string) => {
      return resolveLabel(labels.custom[group]?.[key] ?? `${group} ${key}`, labels);
    })
    .replace(/%data\.scenario\.rules\.fh\.([^%]+)%/g, (_, path: string) =>
      resolveLabel(lookupRuleLabel(labels.scenarioRules, path) ?? '', labels),
    )
    .replace(/%data\.section:([^%]+)%/g, (_, sec: string) => `section ${sec}`)
    .replace(/%data\.[^%]+%/g, '')
    .replace(/%game\.([^%]+)%/g, (_, key: string) => gameLabel(key))
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function statValue(action: Action, stat: ResolvedStat | undefined): string {
  const v = action.value ?? '';
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

  if (action.valueType === 'add') return typeof v === 'number' ? sign(v) : `+${v}`;
  if (action.valueType === 'subtract') return typeof v === 'number' ? sign(-v) : `-${v}`;

  const relative = action.valueType === 'plus' || action.valueType === 'minus';
  if (relative && typeof v === 'number') {
    const delta = action.valueType === 'minus' ? -v : v;
    const base =
      action.type === 'move' ? stat?.movement : action.type === 'attack' ? stat?.attack : action.type === 'range' ? stat?.range : undefined;
    if (base !== undefined && !Number.isNaN(base)) return String(Math.max(0, base + delta));
    return sign(delta);
  }
  return String(v);
}

/** Turns ability-card actions into display text, computing move/attack from the stat line. */
export function renderActions(actions: Action[], stat: ResolvedStat | undefined, labels: Labels): RenderedAction[] {
  return actions.flatMap((a) => renderAction(a, stat, labels));
}

function renderAction(action: Action, stat: ResolvedStat | undefined, labels: Labels): RenderedAction[] {
  const small = !!action.small;
  const children = () => renderActions(action.subActions ?? [], stat, labels);
  const raw = typeof action.value === 'string' ? resolveLabel(action.value, labels) : action.value;
  const node = (text: string, extra: Partial<RenderedAction> = {}): RenderedAction[] => [
    { text, small, icon: iconFor('action', action.type), children: children(), ...extra },
  ];

  switch (action.type) {
    case 'move':
      return node(`Move ${statValue(action, stat)}`);
    case 'attack':
      return node(`Attack ${statValue(action, stat)}`);
    case 'range':
      return node(`Range ${statValue(action, stat)}`);
    case 'jump':
      return node('Jump');
    case 'teleport':
      return node('Teleport');
    case 'condition':
      return node(cap(String(raw)), { icon: iconFor('condition', String(raw)) });
    case 'target':
      return node(action.valueType === 'add' ? `Target ${statValue(action, stat)}` : `Target ${raw}`);
    case 'specialTarget':
      return node(SPECIAL_TARGETS[String(raw)] ?? cap(String(raw)));
    case 'element': {
      const names = String(raw).split(':');
      const els = names.map(cap).join(' or ');
      const icon = iconFor('element', names.length > 1 ? 'wild' : names[0]);
      return node(action.valueType === 'minus' ? `Consume ${els}:` : `Infuse ${els}`, { icon });
    }
    case 'area': {
      const area = String(action.value)
        .split('|')
        .map((h) => h.replace(/[()]/g, '').split(','))
        .map(([x, y, kind]) => [Number(x), Number(y), kind] as [number, number, string]);
      return node('Area', { area });
    }
    case 'summon': {
      const list = Array.isArray(action.valueObject) ? action.valueObject : [];
      const names = list
        .map((o: { monster?: { name: string; type?: string } }) => o.monster && `${o.monster.type ?? ''} ${o.monster.name}`.trim())
        .filter(Boolean);
      return node(`Summon ${names.join(', ') || raw}`);
    }
    case 'special': {
      const idx = Number(action.value) - 1;
      const special = stat?.special[idx];
      if (special) {
        return [{ text: `Special ${idx + 1}:`, small, children: renderActions(special, stat, labels) }];
      }
      return node(`Special ${idx + 1}`);
    }
    case 'monsterType':
      return node(`${cap(String(raw))}s:`);
    case 'concatenation':
    case 'grid':
      return [{ text: '', small, children: children() }];
    case 'custom':
    case 'nonCalc':
    case 'switchType':
    case 'grant':
      return node(String(raw ?? ''));
    case 'sufferDamage':
      return node(`Suffer ${raw} damage`);
    case 'damage':
      return node(`${raw} damage`);
    default:
      return node(`${cap(action.type)} ${statValue(action, stat)}`.trim());
  }
}

/** A piece of action text. `elite` marks the elite value when it differs from the normal one. */
export interface TextPart {
  text: string;
  elite?: boolean;
}

export interface MergedAction extends Omit<RenderedAction, 'text' | 'children'> {
  parts: TextPart[];
  children: MergedAction[];
}

/**
 * Combines the same ability rendered for normal and elite stats into one list,
 * the way the cards are read at the table: "Attack 3 / 4" with the elite value marked.
 * Values are paired word by word; if the wording differs, the elite text is added in full.
 */
export function mergeActions(normal: RenderedAction[], elite?: RenderedAction[]): MergedAction[] {
  return normal.map((n, i) => {
    const e = elite?.length === normal.length ? elite[i] : undefined;
    return {
      icon: n.icon,
      small: n.small,
      area: n.area,
      parts: e ? mergeText(n.text, e.text) : [{ text: n.text }],
      children: mergeActions(n.children, e?.children),
    };
  });
}

function mergeText(normal: string, elite: string): TextPart[] {
  if (normal === elite) return [{ text: normal }];
  const a = normal.split(' ');
  const b = elite.split(' ');
  if (a.length !== b.length) return [{ text: normal }, { text: ' / ' }, { text: elite, elite: true }];
  const parts: TextPart[] = [];
  const push = (text: string, isElite = false) => {
    const last = parts[parts.length - 1];
    if (last && !last.elite && !isElite) last.text += text;
    else parts.push(isElite ? { text, elite: true } : { text });
  };
  a.forEach((word, i) => {
    if (i > 0) push(' ');
    push(word);
    if (b[i] !== word) {
      push(' / ');
      push(b[i], true);
    }
  });
  return parts;
}
