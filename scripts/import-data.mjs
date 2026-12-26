#!/usr/bin/env node
// Imports Frosthaven data and images from Gloomhaven Secretariat (AGPL-3.0)
// https://github.com/Lurkars/gloomhavensecretariat
//
// Usage: node scripts/import-data.mjs [path-to-existing-checkout]
// Without an argument it sparse-clones the repo into .cache/.
// Writes src/data/fh.generated.json (only what the app needs) and copies
// icons and monster portraits into public/images/.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { imageVersions } from './image-versions.mjs';

const REPO = 'https://github.com/Lurkars/gloomhavensecretariat.git';
const IMAGES = 'src/assets/images';
const SPARSE = [
  '/data/fh/',
  `/${IMAGES}/monster/thumbnail/fh-*`,
  `/${IMAGES}/fh/condition/`,
  `/${IMAGES}/fh/element/`,
  `/${IMAGES}/action/*.svg`,
  `/${IMAGES}/shuffle.svg`,
  `/${IMAGES}/character/icons/fh-*.svg`,
  `/${IMAGES}/fh/attackmodifier/icons/`,
  ...['plus0', 'plus1', 'minus1', 'plus2', 'minus2', 'null', 'double', 'bless', 'curse', 'am-back'].map(
    (c) => `/${IMAGES}/attackmodifier/${c}.webp`,
  ),
  `/${IMAGES}/fh/monster/abilities/`,
  // Frosthaven-style card fonts (both SIL Open Font License)
  '/src/fonts/germaniaone.woff2',
  '/src/fonts/markazi.woff2',
];

const root = resolve(import.meta.dirname, '..');
const checkout = process.argv[2] ? resolve(process.argv[2]) : join(root, '.cache', 'gloomhavensecretariat');
// safe.directory: the cache may be owned by another user on shared or mounted disks.
const git = (...args) =>
  execFileSync('git', ['-c', `safe.directory=${checkout}`, ...args], { cwd: checkout, encoding: 'utf8' }).trim();

if (!process.argv[2]) {
  if (!existsSync(join(checkout, 'data'))) {
    rmSync(checkout, { recursive: true, force: true });
    mkdirSync(join(root, '.cache'), { recursive: true });
    console.log(`Cloning ${REPO} (Frosthaven data and images only)...`);
    execFileSync('git', ['clone', '--depth', '1', '--filter=blob:none', '--no-checkout', REPO, checkout], {
      stdio: 'inherit',
    });
    git('sparse-checkout', 'set', '--no-cone', ...SPARSE);
    git('checkout');
  } else {
    console.log('Updating cached checkout...');
    git('sparse-checkout', 'set', '--no-cone', ...SPARSE);
    git('pull', '--ff-only');
  }
}
if (!existsSync(join(checkout, 'data', 'fh'))) throw new Error(`No data/fh in ${checkout}`);

const fh = join(checkout, 'data', 'fh');
const img = join(checkout, IMAGES);
const readJson = (...p) => JSON.parse(readFileSync(join(fh, ...p), 'utf8'));
const jsonFiles = (...p) => readdirSync(join(fh, ...p)).filter((f) => f.endsWith('.json')).sort();
const byIndex = (a, b) => a.index.localeCompare(b.index, undefined, { numeric: true });

const base = readJson('base.json');
const en = readJson('label', 'en.json');

// ---------------------------------------------------------------- images
const publicImages = join(root, 'public', 'images');
rmSync(publicImages, { recursive: true, force: true });

function copyDir(from, to, filter = () => true) {
  mkdirSync(to, { recursive: true });
  const files = existsSync(from) ? readdirSync(from).filter((f) => filter(f)) : [];
  for (const f of files) copyFileSync(join(from, f), join(to, f));
  return new Set(files);
}

const thumbnails = copyDir(join(img, 'monster', 'thumbnail'), join(publicImages, 'monsters'), (f) =>
  f.startsWith('fh-'),
);
copyDir(join(img, 'fh', 'condition'), join(publicImages, 'conditions'), (f) => f.endsWith('.svg'));
copyDir(join(img, 'fh', 'element'), join(publicImages, 'elements'), (f) =>
  /^(fire|ice|air|earth|light|dark|wild|consume)\.svg$/.test(f),
);
copyDir(join(img, 'action'), join(publicImages, 'actions'), (f) => f.endsWith('.svg'));
copyFileSync(join(img, 'shuffle.svg'), join(publicImages, 'shuffle.svg'));
// Character class icons, renamed fh-<class>.svg -> <class>.svg.
mkdirSync(join(publicImages, 'characters'), { recursive: true });
const classIcons = new Set();
for (const f of readdirSync(join(img, 'character', 'icons')).filter((f) => /^fh-.*\.svg$/.test(f))) {
  copyFileSync(join(img, 'character', 'icons', f), join(publicImages, 'characters', f.slice(3)));
  classIcons.add(f.slice(3, -4));
}
// Monster attack modifier cards (full card art and the card back), plus the bless/curse medallions.
copyDir(join(img, 'attackmodifier'), join(publicImages, 'modifiers'), (f) =>
  /^(plus0|plus1|plus2|minus1|minus2|null|double|bless|curse|am-back)\.(webp|png)$/.test(f),
);
copyDir(join(img, 'fh', 'attackmodifier', 'icons'), join(publicImages, 'modifiers', 'icons'), (f) =>
  /^(bless|curse)\.(webp|png)$/.test(f),
);
// Monster ability card frames: front (top), front-repeat (extends the card downwards), back.
copyDir(join(img, 'fh', 'monster', 'abilities'), join(publicImages, 'cards'), (f) => /\.(webp|png)$/.test(f));
const publicFonts = join(root, 'public', 'fonts');
rmSync(publicFonts, { recursive: true, force: true });
copyDir(join(checkout, 'src', 'fonts'), publicFonts, (f) => /^(germaniaone|markazi)\.woff2$/.test(f));

// The standee art a monster uses: its own, the standee it shares, or the base monster of a scenario variant.
function thumbnailFor(m) {
  const candidates = [
    m.thumbnail?.replace(/^fh-/, ''),
    m.name,
    m.standeeShare,
    m.name.replace(/-(scenario|section)-.*$|-solo$/, ''),
    m.name.replace(/-[^-]+-solo$/, ''),
  ];
  // GHS ships webp (png before late 2026).
  for (const ext of ['webp', 'png']) {
    const hit = candidates.find((c) => c && thumbnails.has(`fh-${c}.${ext}`));
    if (hit) return `fh-${hit}.${ext}`;
  }
  return undefined;
}

// ---------------------------------------------------------------- monsters
const monsters = {};
for (const file of jsonFiles('monster')) {
  const m = readJson('monster', file);
  monsters[m.name] = {
    name: m.name,
    displayName: en.monster?.[m.name] ?? m.name,
    deck: m.deck ?? m.name,
    count: m.count ?? 0,
    boss: !!m.boss,
    flying: !!m.flying,
    hidden: !!m.hidden,
    thumbnail: thumbnailFor(m),
    baseStat: m.baseStat,
    stats: m.stats,
  };
}

const decks = {};
for (const file of jsonFiles('monster', 'deck')) {
  const d = readJson('monster', 'deck', file);
  decks[d.name] = d.abilities.map((a) => ({
    name: a.name,
    cardId: a.cardId,
    initiative: a.initiative,
    shuffle: !!a.shuffle,
    bottomActions: a.bottomActions?.length ? a.bottomActions : undefined,
    actions: a.actions ?? [],
  }));
}

// ---------------------------------------------------------------- scenarios
const RULE_KEYS = [
  'round', 'start', 'always', 'once', 'alwaysApply', 'note', 'noteTop', 'spawns', 'sections',
  'elements', 'figures', 'statEffects', 'disableRules', 'requiredRules', 'finish',
];
const slimRules = (kind, index, rules = []) =>
  rules
    .map((r, i) => ({ r, i }))
    // Random-dungeon and objective-only rules aren't supported by the app.
    .filter(({ r }) => !r.randomDungeon)
    .map(({ r, i }) => {
      const out = { id: `${kind}:${index}:${i}` };
      for (const k of RULE_KEYS) if (r[k] !== undefined) out[k] = r[k];
      if (typeof out.round === 'number') out.round = String(out.round);
      return out;
    });

const slimRoom = (r) => ({
  roomNumber: r.roomNumber,
  ref: r.ref,
  monster: r.monster ?? [],
  // 1-based indexes into the scenario's objectives (one entry per objective placed).
  ...(r.objectives?.length ? { objectives: r.objectives } : {}),
});
const hasContent = (r) => r.monster?.length || r.objectives?.length;
// Objectives and NPCs (doors, crates, escorts…): HP formula, map marker, and initiative for those that act.
const slimObjective = (o) => ({
  name: en.objective?.[o.name] ?? o.name,
  health: o.health ?? 1,
  ...(o.marker ? { marker: o.marker } : {}),
  ...(o.escort ? { escort: true } : {}),
  ...(o.initiative ? { initiative: o.initiative } : {}),
});

// Sections (read when a door opens, etc.) add rooms, monsters and rules to their parent scenario.
const sectionsByParent = {};
for (const file of jsonFiles('sections')) {
  const s = readJson('sections', file);
  if (!s.parent) continue;
  if (!s.rooms?.some(hasContent) && !s.rules?.length) continue;
  // Solo scenarios reuse main-campaign numbers, so key by group too.
  (sectionsByParent[`${s.group ?? ''}:${s.parent}`] ??= []).push(s);
}

// ---------------------------------------------------------------- character classes
// Only the starting classes have display names in GHS; the others use their
// community codenames (snowflake, drill…), which don't spoil the unlock.
const titleCase = (name) => name.replace(/(^|-)(\w)/g, (_, sep, c) => (sep ? ' ' : '') + c.toUpperCase());
const characters = jsonFiles('character').map((file) => {
  const c = readJson('character', file);
  const label = en.character?.fh?.[c.name];
  return {
    name: c.name,
    displayName: (typeof label === 'string' ? label : label?.['']) ?? titleCase(c.name),
    spoiler: !!c.spoiler,
    color: c.color,
    health: (c.stats ?? []).sort((a, b) => a.level - b.level).map((st) => st.health),
    icon: classIcons.has(c.name) ? `${c.name}.svg` : undefined,
  };
});
characters.sort((a, b) => Number(a.spoiler) - Number(b.spoiler) || a.displayName.localeCompare(b.displayName));

const scenarios = [];
for (const file of jsonFiles('scenarios')) {
  const s = readJson('scenarios', file);
  if (!s.monsters?.length) continue;
  const rooms = s.rooms ?? [];
  const sections = (sectionsByParent[`${s.group ?? ''}:${s.index}`] ?? []).sort(byIndex);
  // Unique id: solo scenarios share numbers with the campaign ("25" and "solo-25").
  const id = s.group ? `${s.group}-${s.index}` : s.index;
  const prefix = s.group ? `${s.group}-` : '';
  scenarios.push({
    id,
    index: s.index,
    name: s.name,
    group: s.group,
    monsters: s.monsters,
    allies: s.allies ?? [],
    objectives: (s.objectives ?? []).map(slimObjective),
    initialRooms: rooms.filter((r) => r.initial).map(slimRoom),
    rules: slimRules('scenario', id, s.rules),
    reveals: [
      ...rooms
        .filter((r) => !r.initial)
        .map((r) => ({
          key: `room-${r.roomNumber}`,
          label: `Room ${r.roomNumber}${r.ref ? ` (${r.ref})` : ''}`,
          rooms: [slimRoom(r)],
          rules: [],
        })),
      ...sections.map((sec) => ({
        key: `section-${sec.index}`,
        label: `Section ${sec.index}`,
        section: sec.index,
        rooms: (sec.rooms ?? []).filter(hasContent).map(slimRoom),
        rules: slimRules('section', prefix + sec.index, sec.rules),
      })),
    ],
  });
}
scenarios.sort(byIndex);

// ---------------------------------------------------------------- campaign
// Every scenario (with or without monsters) and how they unlock/block each other.
const scenarioId = (s) => (s.group ? `${s.group}-${s.index}` : s.index);

// Sections that unlock scenarios outside of a scenario conclusion (events, buildings, puzzles...).
const unlockSources = {};
for (const file of jsonFiles('sections')) {
  const sec = readJson('sections', file);
  const prefix = sec.group ? `${sec.group}-` : '';
  for (const target of [...(sec.unlocks ?? []), ...(sec.forcedLinks ?? [])]) {
    (unlockSources[prefix + target] ??= []).push({ section: sec.index, name: sec.name });
  }
}

const campaign = [];
for (const file of jsonFiles('scenarios')) {
  const s = readJson('scenarios', file);
  if (s.group === 'randomDungeon') continue;
  const prefix = s.group ? `${s.group}-` : '';
  const ids = (list) => (list ?? []).map((x) => prefix + x);
  campaign.push({
    id: scenarioId(s),
    index: s.index,
    name: s.name,
    group: s.group,
    solo: s.solo,
    initial: !!s.initial,
    complexity: s.complexity,
    flowChartGroup: s.flowChartGroup,
    location: s.coordinates?.gridLocation,
    unlocks: ids(s.unlocks),
    links: ids([...(s.links ?? []), ...(s.forcedLinks ?? [])]),
    blocks: ids(s.blocks),
    // Any one of these sets of scenarios must be completed.
    requires: [
      ...new Set([...(s.requires ?? []), ...(s.requirements ?? []).flatMap((r) => r.scenarios ?? [])].map((r) => JSON.stringify(ids(r)))),
    ].map((r) => JSON.parse(r)),
    buildings: [...new Set((s.requirements ?? []).flatMap((r) => r.buildings ?? []))],
    stickers: [...new Set((s.requirements ?? []).flatMap((r) => r.campaignSticker ?? []))],
    unlockedBySections: unlockSources[scenarioId(s)] ?? [],
    playable: scenarios.some((x) => x.id === scenarioId(s)),
  });
}
campaign.sort((a, b) => (a.group ?? '').localeCompare(b.group ?? '') || byIndex(a, b));

// ---------------------------------------------------------------- output
let commit = 'unknown';
try {
  commit = git('rev-parse', 'HEAD');
} catch {
  /* not a git checkout */
}

const out = {
  source: { repo: REPO, commit, license: 'AGPL-3.0', importedAt: new Date().toISOString() },
  conditions: base.conditions,
  monsters,
  decks,
  characters,
  scenarios,
  campaign,
  labels: { custom: en.custom?.fh ?? {}, scenarioRules: en.scenario?.rules?.fh ?? {} },
};

mkdirSync(join(root, 'src', 'data'), { recursive: true });
const target = join(root, 'src', 'data', 'fh.generated.json');
writeFileSync(target, JSON.stringify(out));
writeFileSync(join(root, 'src', 'data', 'images.generated.json'), JSON.stringify(imageVersions()) + '\n');
const withThumb = Object.values(monsters).filter((m) => m.thumbnail).length;
const ruleCount = scenarios.reduce((n, s) => n + s.rules.length + s.reveals.reduce((k, r) => k + r.rules.length, 0), 0);
console.log(
  `Wrote ${target}: ${Object.keys(monsters).length} monsters (${withThumb} with portraits), ` +
    `${Object.keys(decks).length} decks, ${scenarios.length} scenarios, ${ruleCount} rules ` +
    `(commit ${commit.slice(0, 7)})`,
);
