# Frosthaven Companion

A web app for running the monster side of Frosthaven at the table. It's designed for an **iPad in landscape**: a fixed top bar, the turn order on the left and a side panel on the right, each scrolling on its own. On narrow screens or in portrait it falls back to one column. The game state is saved in the browser, and you can undo the last 50 actions.

## What it does

- **Scenario setup:** pick a scenario (campaign or solo), the level and the player count. The starting room's monsters are spawned as normal or elite, based on the player count. Allies (such as the City Guards in scenario 1) are tagged.
- **Reveal rooms and sections:** spawns that room's or section's monsters and turns on its special rules.
- **Special rules** (taken from the scenario and section data):
  - Rules tied to a round, such as "at the start of round 3, spawn…", or rules on even rounds, pop up in the side panel at the right moment. They must be applied or skipped before the round continues.
  - Death-triggered rules, such as "when all X are dead…" or "after N kills…", are checked automatically. A standee counts as killed when its HP reaches 0.
  - **Apply** handles everything that can be automated: spawning monsters (with their map marker), revealing sections, setting elements (including permanently strong ones), giving conditions, healing, damage, setting HP, and ending earlier rules.
  - Scenario stat changes are applied to monster stats automatically: extra shield or retaliate, HP formulas, and replacement ability decks. The rule text is shown on the monster card.
- **Monster cards:** a portrait, normal, elite and boss stats, and the drawn ability card with move, attack and range already worked out, shown with the game's icons.
- **Turn order, standees, elements and the monster modifier deck:** the same as before, now with condition and element icons.
- **Campaign view** (switch in the top bar): every scenario with its status, worked out from the scenarios you've marked as done.
  - **Statuses:** available, done, locked, blocked by an alternative you chose, or needs a building or campaign sticker (tick these in the side panel).
  - **Flowchart:** one lane per campaign branch, showing what unlocks, links to or blocks what. Tap a scenario for details, then **Play ▶** to start it.
  - **Manual unlocks:** scenarios unlocked by events, buildings or puzzles have an **Unlock** button, labelled with the section that unlocks them.
  - **Spoilers:** names of locked scenarios are hidden unless you turn spoilers on.

## Development environment

With [devenv](https://devenv.sh) (Nix) you get Node 24, npm and git, with dependencies installed when you enter the shell. If you use direnv, `.envrc` loads the shell automatically.

```sh
devenv shell        # or: direnv allow
devenv up           # dev server on your network (open it on the iPad)
check               # lint + tests + build
import-data         # refresh game data and images
docker-build        # build the container image (docker or podman)
docker-run          # serve it on http://localhost:8080
devenv test         # what CI would run
```

Without devenv, you need Node ≥ 22.12 and git:

```sh
npm install
npm run dev          # http://localhost:5173 (use --host to open it on an iPad on the same network)
npm test             # game logic tests: every monster, card, scenario and rule is checked
npm run build        # static site in dist/, can be hosted anywhere
```

## Deployment

The `Dockerfile` builds a small static image (about 60 MB): Node builds and tests the app, then unprivileged nginx serves it on port **8080**. The nginx setup sends index.html to every route, caches hashed assets for good, compresses with gzip, and has a `/healthz` endpoint.

```sh
docker build -t frosthaven-companion .                          # uses the data already in the repo
docker build --build-arg REFRESH_DATA=true -t frosthaven-companion .   # downloads the latest data first
docker run -p 8080:8080 frosthaven-companion
```

With podman, add `--format docker` to keep the HEALTHCHECK (the `docker-build` script does this).

## Game data and images

`npm run import-data` sparse-clones [Gloomhaven Secretariat](https://github.com/Lurkars/gloomhavensecretariat) (Frosthaven data and images only) into `.cache/`. It writes:

- `src/data/fh.generated.json`: monsters, ability decks, scenarios, sections and rules
- `public/images/`: monster portraits plus condition, element and action icons (about 5 MB)

Run it again to pick up errata and fixes.

```
scripts/import-data.mjs     GHS data -> app data + images
src/game/expression.ts      safe evaluator for formulas and rule conditions ("Cx16", "R % 2 == 0")
src/game/stats.ts           stat lookup, baseStat fallback, scenario stat effects
src/game/actions.ts         ability card actions -> text + icons; label placeholders
src/game/rules.ts           when special rules trigger, how they are described
src/game/state.ts           game state reducer: decks, rounds, elements, spawns, applying rules
src/game/campaign.ts        campaign status (unlocked / blocked / requirements) and flowchart layout
src/components/             React UI
```

## Not supported yet

- Objectives (doors, pylons, escort targets) as figures. Rules that depend on them show up as text instead of triggering automatically.
- Rule conditions that need map positions, such as "standees at marker B" or HP thresholds. These are shown at round boundaries for you to check yourself.
- Campaign tracking only covers scenarios. Outpost phase, calendar, events, prosperity and achievements aren't tracked; buildings and stickers are simple checkboxes.
- Character ability cards, character modifier decks, summons, loot deck, syncing between devices.

## License

Released under AGPL-3.0, because the data comes from Gloomhaven Secretariat (AGPL-3.0).
Frosthaven and all game content and art © Cephalofair Games. Images come from the community sources credited by
Gloomhaven Secretariat (including Isaac Childres' Creator Pack, CC BY-NC-SA 4.0). This is an unofficial fan project for personal use; don't redistribute it commercially.
