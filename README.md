# Frosthaven Companion

A web app for running the monster side of Frosthaven at the table. It's designed for an **iPad in landscape**: a fixed top bar, the turn order on the left and a side panel on the right, each scrolling on its own. On narrow screens or in portrait it falls back to one column. The game state is saved in the browser, or shared live between all your devices (see below), and you can undo your last 50 actions.

## What it does

- **Party:** the party's characters (name, class, level) are stored with the campaign, so every device in a shared party sees the same roster. Max HP comes from the class and level.
- **Scenario setup, once:** tick which party members are playing, pick a scenario (available ones first, locked names hidden unless spoilers are on) and a difficulty. The scenario level is worked out from the party's average level (half, rounded up), and the player count is the number of characters. The starting room's monsters and objectives are placed automatically; allies (such as the City Guards in scenario 1) are tagged.
- **Locked in until it ends:** once started, the scenario can't be changed. **End** offers *Scenario completed* (marks it done in the campaign and tells you what it unlocked) or *Abandon scenario*; both go back to setup.
- **Add menu** during a scenario: monsters (normal, elite or boss), objects and NPCs (the scenario's own objectives with their HP worked out, or anything custom, optionally with an initiative and as an escort), and players (party members who weren't in the starting line-up, or a guest just for this scenario).
- **Who has gone:** once abilities are drawn, every character, monster group and NPC in the turn order has a **✓ Turn** button. Tap it when they have acted and the card fades; tap again to undo. **End round** clears all marks.
- **Standee numbers:** elites automatically get the lower numbers among monsters added in the same phase of a round. Tap a number to change it; picking one that is taken swaps the two. Monsters already on the table are never renumbered automatically.
- **Nothing to delete by hand:** monsters leave when they die, and a monster group leaves the turn order when all its standees are dead. Objectives leave when their HP reaches 0. Characters at 0 HP are marked exhausted. Undo covers mistakes.
- **Reminders for the next scenario:** write a note ("start the next scenario with Wound") in the End dialog, on the setup screen or in the Log. It shows on the setup screen and, once the scenario starts, at the top of the side panel, where you tick it off. Abandoning a scenario brings its reminders back for the next attempt.
- **Campaign log:** the Log tab lists when each scenario was started, completed or abandoned (level, round, characters, reminders), and which scenarios each completion unlocked or blocked. Ticking scenarios done or unlocking them by hand in the Campaign view is logged too.
- **Reveal rooms and sections:** places that room's or section's monsters and objectives and turns on its special rules.
- **Special rules** (taken from the scenario and section data):
  - Rules tied to a round, such as "at the start of round 3, spawn…", or rules on even rounds, pop up in the side panel at the right moment. They must be applied or skipped before the round continues.
  - Death-triggered rules, such as "when all X are dead…" or "after N kills…", are checked automatically. A standee counts as killed when its HP reaches 0.
  - **Apply** handles everything that can be automated: spawning monsters (with their map marker), revealing sections, setting elements (including permanently strong ones), giving conditions, healing, damage, setting HP, and ending earlier rules.
  - Scenario stat changes are applied to monster stats automatically: extra shield or retaliate, HP formulas, and replacement ability decks. The rule text is shown on the monster card.
- **Monster cards:** a portrait, normal, elite and boss stats, and the ability deck drawn like the printed Frosthaven cards: the skull back (with the monster's name) until you draw, then the card front with its initiative, card number and shuffle mark. Values are already worked out for this monster's stats, with the elite value in gold (`Attack 2 / 3`). Boss cards expand "Special 1/2" into that boss's actual abilities.
- **Monster modifier deck:** the cards you just drew, shown as the printed modifier cards (GHS ships the Gloomhaven edition's card art, which has the same cards), next to the face-down draw pile and its count. Bless and curse use the Frosthaven medallions.
- **Turn order, standees, elements and the monster modifier deck:** the same as before, now with condition and element icons.
- **Campaign view** (switch in the top bar): every scenario with its status, worked out from the scenarios you've marked as done.
  - **Statuses:** available, done, locked, blocked by an alternative you chose, or needs a building or campaign sticker (tick these in the side panel).
  - **Flowchart:** one lane per campaign branch, showing what unlocks, links to or blocks what. Tap a scenario for details, then **Play ▶** to start it.
  - **Manual unlocks:** scenarios unlocked by events, buildings or puzzles have an **Unlock** button, labelled with the section that unlocks them.
  - **Spoilers:** names of locked scenarios are hidden unless you turn spoilers on.

## Sharing between devices

The game and campaign live on one device until you tap **Share** (top right) and **Create shared party**. That uploads both to the server and gives you a secret link plus a QR code. Every device that opens the link joins the party:

- **Live:** changes show up on every other device within about a second. Two people tapping at the same time is fine: each change is replayed on top of the other, so neither is lost.
- **Offline:** if the connection drops, the badge turns orange and you can keep playing. Changes are saved on the device (also across reloads) and sent when the connection returns.
- **Rejoining:** a device remembers its party, so opening the app's normal address goes straight back to it.
- **Undo** steps back through *your* changes on this device. It's cleared when someone else changes the game, so it never undoes their work.
- **Several campaigns:** **New / switch campaign** in the Campaign tab starts an empty campaign with its own link and lists the other campaigns this device has opened. The old campaign is kept; if it was only on the device, it's saved to the server first.
- **Leave party on this device** (in the Share dialog) keeps a local copy and stops syncing. Other devices aren't affected.

There are no accounts: the link *is* the key, so anyone who has it can view and edit. Party ids are 128-bit random values, so they can't be guessed.

How it works: the Node server (`server/`) keeps one JSON document per party for the game and one for the campaign in SQLite, each with a version number. Every write says which version it's based on. The server accepts it if that's still the latest version and sends it to everyone else; if it isn't, the server sends back the newer version, the device replays its pending changes on top, and tries again (`src/sync/client.ts`).

## Development environment

With [devenv](https://devenv.sh) (Nix) you get Node 24, npm and git, with dependencies installed when you enter the shell. If you use direnv, `.envrc` loads the shell automatically.

```sh
devenv shell        # or: direnv allow
devenv up           # dev server on your network (open it on the iPad) + sync server
check               # lint + tests + build
import-data         # refresh game data and images
docker-build        # build the container image (docker or podman)
docker-run          # serve it on http://localhost:8080 (data in the frosthaven-data volume)
devenv test         # what CI would run
```

Without devenv, you need Node ≥ 22.12 and git:

```sh
npm install
npm run dev          # http://localhost:5173 (use --host to open it on an iPad on the same network)
npm run dev:server   # sync server on :8787 (data in .data/); the dev server forwards /api to it
npm test             # game logic and sync tests: every monster, card, scenario and rule is checked
npm run build        # built site in dist/
npm start            # production server: dist/ + sync API on :8080 (PORT, DATA_DIR, STATIC_DIR)
```

## Deployment

The `Dockerfile` builds an image of about 190 MB: Node builds and tests the app, then a slim Node runtime (running as the unprivileged `node` user) serves the site and the sync API on port **8080**. The server sends index.html to every route, caches hashed assets for good, compresses with gzip, and has a `/healthz` endpoint.

Party data is stored in SQLite at `/data/frosthaven.sqlite`. **Mount a volume on `/data`**, or the data is lost when the container is replaced:

```sh
docker build -t frosthaven-companion .                          # uses the data already in the repo
docker build --build-arg REFRESH_DATA=true -t frosthaven-companion .   # downloads the latest data first
docker run -d -p 8080:8080 -v frosthaven-data:/data --restart unless-stopped frosthaven-companion
```

### Published images

Publishing a GitHub release (tag `v1.2.3`) runs `.github/workflows/release.yml`, which builds the image for amd64 and arm64 and pushes it to the GitHub Container Registry as `ghcr.io/nojan1/frostie` with the tags `1.2.3`, `1.2`, `1` and `latest` (pre-releases don't move `latest`; `1` is skipped for 0.x). The version is shown in the app's footer (local builds say `dev`; set it with `--build-arg APP_VERSION=…`). You can also run it by hand from the Actions tab.

```sh
docker run -d -p 8080:8080 -v frosthaven-data:/data --restart unless-stopped ghcr.io/nojan1/frostie:latest
```

The package is private if the repository is; pull it with `docker login ghcr.io` (a personal access token with `read:packages`), or make it public under the package's settings on GitHub.

With podman, add `--format docker` to keep the HEALTHCHECK (the `docker-build` script does this).

If you put it behind a reverse proxy (for HTTPS, which iPads need for the copy-link button), make sure the proxy forwards WebSocket upgrades on `/api/parties/<id>/ws`. Backups are a copy of `/data` (or `sqlite3 frosthaven.sqlite .backup`).

## Game data and images

`npm run import-data` sparse-clones [Gloomhaven Secretariat](https://github.com/Lurkars/gloomhavensecretariat) (Frosthaven data and images only) into `.cache/`. It writes:

- `src/data/fh.generated.json`: monsters, ability decks, scenarios, sections and rules
- `public/images/`: monster portraits, condition, element and action icons, attack modifier cards and medallions, and the monster ability card frames (about 2 MB, webp)
- `public/fonts/`: the Frosthaven card fonts Germania One and Markazi Text (SIL Open Font License)

Run it again to pick up errata and fixes. It also writes `src/data/images.generated.json`, a content hash for each image. The app adds it to image URLs (`?v=…`), so a changed image always gets a new URL and browsers never show a stale copy. If you change files in `public/images` by hand, run `npm run image-versions` (a test fails if you forget).

```
scripts/import-data.mjs     GHS data -> app data + images
src/game/expression.ts      safe evaluator for formulas and rule conditions ("Cx16", "R % 2 == 0")
src/game/stats.ts           stat lookup, baseStat fallback, scenario stat effects
src/game/actions.ts         ability card actions -> text + icons; label placeholders
src/game/rules.ts           when special rules trigger, how they are described
src/game/state.ts           game state reducer: decks, rounds, elements, spawns, applying rules
src/game/campaign.ts        campaign status (unlocked / blocked / requirements) and flowchart layout
src/sync/client.ts          live sync: pending changes, rebasing on conflicts, reconnecting
src/sync/setup.ts           local mode vs party mode, create / leave a party
src/components/             React UI
server/                     Node server: static files, party API, WebSocket sync, SQLite store
```

## Not supported yet

- Special rules that refer to objectives (e.g. "when the door is destroyed") show up as text instead of triggering automatically.
- Rule conditions that need map positions, such as "standees at marker B" or HP thresholds. These are shown at round boundaries for you to check yourself.
- Campaign tracking only covers scenarios. Outpost phase, calendar, events, prosperity and achievements aren't tracked; buildings and stickers are simple checkboxes.
- Character ability cards, character modifier decks, summons, loot deck.

## License

Released under AGPL-3.0, because the data comes from Gloomhaven Secretariat (AGPL-3.0).
Frosthaven and all game content and art © Cephalofair Games. Images come from the community sources credited by
Gloomhaven Secretariat (including Isaac Childres' Creator Pack, CC BY-NC-SA 4.0). This is an unofficial fan project for personal use; don't redistribute it commercially.
