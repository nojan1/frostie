import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import './App.css';
import { CampaignsDialog } from './components/CampaignsDialog';
import { CampaignView } from './components/CampaignView';
import { CharacterCard } from './components/CharacterCard';
import { LogView } from './components/LogView';
import { RemindersPanel } from './components/RemindersPanel';
import { ModifierDeckPanel } from './components/ModifierDeckPanel';
import { MonsterGroupCard } from './components/MonsterGroupCard';
import { RulesPanel } from './components/RulesPanel';
import { EasterEggs, type Eggs } from './components/EasterEggs';
import { AddMenu } from './components/AddMenu';
import { EndScenarioDialog } from './components/EndScenarioDialog';
import { ObjectiveCard } from './components/ObjectiveCard';
import { RoomsPanel } from './components/RoomsPanel';
import { SetupScreen } from './components/SetupScreen';
import { ShareDialog, SyncBadge } from './components/ShareDialog';
import { iconFor } from './game/actions';
import { changeCampaign, newNote, type CampaignState, type LogEvent } from './game/campaign';
import { data, scenarioLabel } from './game/data';
import { quipFor, VERSION_TAPS } from './game/eggs';
import { createReducer, ELEMENTS, turnKey, turnOrder, type GameAction, type GameState, type NewCharacter, type TurnEntry } from './game/state';
import type { AppDocs } from './sync/setup';
import { applyTheme, storedTheme, THEMES, type Theme } from './theme';

const UNDO_LIMIT = 50;
const gameReducer = createReducer(data, Math.random);

export default function App({ docs }: { docs: AppDocs }) {
  const state = useSyncExternalStore(docs.game.subscribe, docs.game.getView);
  const campaign = useSyncExternalStore(docs.campaign.subscribe, docs.campaign.getView);

  // Undo is per device: it steps back through this device's own changes and is
  // cleared when another device changes the game, so it never overwrites their work.
  const undoStack = useRef<GameState[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  useEffect(
    () =>
      docs.game.subscribe((remote) => {
        if (remote && undoStack.current.length) {
          undoStack.current = [];
          setCanUndo(false);
        }
      }),
    [docs],
  );
  const [eggs, setEggs] = useState<Eggs>({});
  const say = (text: string) => setEggs((e) => ({ ...e, quip: { id: Date.now(), text } }));

  const dispatch = (action: GameAction) => {
    const prev = docs.game.view;
    if (docs.game.apply((s) => gameReducer(s, action))) {
      undoStack.current = [prev, ...undoStack.current].slice(0, UNDO_LIMIT);
      setCanUndo(true);
      const quip = quipFor(prev, docs.game.view, action);
      if (quip) say(quip);
    }
  };
  const undo = () => {
    const [prev, ...rest] = undoStack.current;
    if (!prev) return;
    undoStack.current = rest;
    setCanUndo(rest.length > 0);
    docs.game.apply(() => prev);
  };
  /** Changes the campaign and records it (and anything it unlocked) in the log. */
  const updateCampaign = (fn: (c: CampaignState) => CampaignState, event?: LogEvent) =>
    docs.campaign.apply((c) => changeCampaign(data, c, fn, event));

  const [showCampaigns, setShowCampaigns] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const [view, setView] = useState<'play' | 'campaign' | 'log'>('play');
  /** Scenario picked in the campaign view, preselected on the setup screen. */
  const [preset, setPreset] = useState<string>();
  /** Message for the setup screen after a scenario ends. */
  const [notice, setNotice] = useState<string>();

  const clearUndo = () => {
    undoStack.current = [];
    setCanUndo(false);
  };

  const playScenario = (id: string) => {
    if (state.scenario && state.scenario !== id) {
      alert('A scenario is in progress. Complete or abandon it before starting another one.');
    } else if (!state.scenario) {
      setPreset(id);
    }
    setView('play');
  };

  const startScenario = (id: string, level: number, characters: NewCharacter[]) => {
    // Pending reminders move into the game, where they're shown until ticked off.
    const notes = docs.campaign.view.notes;
    dispatch({ type: 'startScenario', id, level, characters, notes });
    const carried = new Set(notes.map((n) => n.id));
    updateCampaign((c) => ({ ...c, notes: c.notes.filter((n) => !carried.has(n.id)) }), {
      kind: 'started',
      scenario: id,
      level,
      characters: characters.map((c) => c.name),
      ...(notes.length ? { notes: notes.map((n) => n.text) } : {}),
    });
    setNotice(undefined);
    setPreset(undefined);
  };

  /** Log details for the scenario that is ending. */
  const ending = () => ({
    scenario: state.scenario!,
    level: state.level,
    rounds: state.round,
    characters: state.characters.map((c) => c.name),
  });
  const withNote = (c: CampaignState, note: string) => (note.trim() ? [...c.notes, newNote(note, state.scenario)] : c.notes);

  const completeScenario = (note: string) => {
    const id = state.scenario!;
    updateCampaign(
      (c) => ({ ...c, completed: c.completed.includes(id) ? c.completed : [...c.completed, id], notes: withNote(c, note) }),
      { kind: 'completed', ...ending() },
    );
    const entry = docs.campaign.view.log.at(-1);
    const unlocked = (entry?.kind === 'completed' && entry.unlocked) || [];
    const done = data.scenarios.find((s) => s.id === id);
    const label = (cid: string) => {
      const c = data.campaign.find((x) => x.id === cid);
      return c ? scenarioLabel(c) : cid;
    };
    setNotice(
      `${done ? scenarioLabel(done) : 'Scenario'} completed.` + (unlocked.length ? ` Unlocked: ${unlocked.map(label).join(', ')}.` : ''),
    );
    docs.game.apply((s) => gameReducer(s, { type: 'endScenario' }));
    setEggs((e) => ({ ...e, burst: Date.now() }));
    clearUndo();
    setShowEnd(false);
  };

  /** Tapping the version number: a snowstorm, or something faster in the Nyan theme. */
  const versionSecret = () => {
    if (storedTheme() === 'nyan' && !eggs.snow) {
      setEggs((e) => ({ ...e, flyby: Date.now() }));
      return;
    }
    say(eggs.snow ? 'The storm has passed.' : 'A storm rolls in over Frosthaven…');
    setEggs((e) => ({ ...e, snow: !e.snow }));
  };

  const abandonScenario = (note: string) => {
    // The reminders weren't used up: bring them back for the next attempt.
    const carried = state.notes.map(({ done: _done, ...n }) => n);
    updateCampaign(
      (c) => {
        const known = new Set(c.notes.map((n) => n.id));
        return { ...c, notes: withNote({ ...c, notes: [...carried.filter((n) => !known.has(n.id)), ...c.notes] }, note) };
      },
      { kind: 'abandoned', ...ending() },
    );
    docs.game.apply((s) => gameReducer(s, { type: 'endScenario' }));
    clearUndo();
    setNotice(undefined);
    setShowEnd(false);
  };

  const order = useMemo(() => turnOrder(state, data), [state]);
  const idleObjectives = [...new Set(state.objectives.filter((o) => o.initiative === undefined).map((o) => o.name))];
  const turnMark = (t: TurnEntry) => {
    if (state.phase !== 'play') return undefined;
    const key = turnKey(t);
    return { done: state.turnsDone.includes(key), onToggle: () => dispatch({ type: 'toggleTurnDone', key }) };
  };
  const scenario = data.scenarios.find((s) => s.id === state.scenario);
  const blocked = state.pendingRules.length > 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="segmented views">
          <button className={view === 'play' ? 'on' : ''} onClick={() => setView('play')}>
            Play
          </button>
          <button className={view === 'campaign' ? 'on' : ''} onClick={() => setView('campaign')}>
            Campaign
          </button>
          <button className={view === 'log' ? 'on' : ''} onClick={() => setView('log')}>
            Log
          </button>
        </div>
        {view === 'play' && !scenario && (
          <>
            <div className="round">
              <strong>Scenario setup</strong>
            </div>
            <div className="spacer" />
          </>
        )}
        {view === 'play' && scenario && (
          <>
            <div className="round">
              <strong>Round {state.round}</strong>
              <span className="muted">{scenarioLabel(scenario)}</span>
            </div>
            <span className="level-badge" title="Scenario level and number of characters, set at the start">
              Lvl {state.level} · {state.playerCount}P
            </span>

            <div className="elements">
              {ELEMENTS.map((el) => (
                <button
                  key={el}
                  className={`element ${state.elements[el]} ${state.permanentElements.includes(el) ? 'permanent' : ''}`}
                  title={`${el}: ${state.elements[el]} (tap to change)`}
                  aria-label={`${el} ${state.elements[el]}`}
                  onClick={() => dispatch({ type: 'cycleElement', element: el })}
                >
                  <img src={iconFor('element', el)} alt="" />
                </button>
              ))}
            </div>

            <div className="spacer" />
            <button className="ghost" disabled={!canUndo} onClick={undo} title="Undo your last change" aria-label="Undo">
              ↶
            </button>
            <button onClick={() => setShowAdd(true)}>+ Add</button>
            <button className="ghost" onClick={() => setShowEnd(true)}>
              End
            </button>
            {state.phase === 'draw' ? (
              <button
                className="primary big"
                disabled={blocked}
                title={blocked ? 'Resolve the special rules first' : undefined}
                onClick={() => dispatch({ type: 'drawAbilities' })}
              >
                Draw abilities
              </button>
            ) : (
              <button
                className="primary big"
                disabled={blocked}
                title={blocked ? 'Resolve the special rules first' : undefined}
                onClick={() => dispatch({ type: 'endRound' })}
              >
                End round
              </button>
            )}
          </>
        )}
        {view !== 'play' && <div className="spacer" />}
        <SyncBadge docs={docs} onClick={() => setShowShare(true)} />
      </header>

      {view === 'log' ? (
        <LogView campaign={campaign} update={updateCampaign} />
      ) : view === 'campaign' ? (
        <CampaignView campaign={campaign} update={updateCampaign} onPlay={playScenario} onCampaigns={() => setShowCampaigns(true)} />
      ) : !scenario ? (
        <SetupScreen
          key={preset ?? ''}
          campaign={campaign}
          updateCampaign={updateCampaign}
          preset={preset}
          notice={notice}
          onStart={startScenario}
        />
      ) : (
        <main>
          <div className="turns">
            {order.length === 0 && idleObjectives.length === 0 && (
              <p className="muted empty">Nothing on the board. Use “+ Add” to add monsters, objects or players.</p>
            )}
            {order.map((t) =>
              t.kind === 'character' ? (
                <CharacterCard
                  key={t.id}
                  character={state.characters.find((c) => c.id === t.id)!}
                  turn={turnMark(t)}
                  dispatch={dispatch}
                />
              ) : t.kind === 'objective' ? (
                <ObjectiveCard
                  key={`objective:${t.id}`}
                  name={t.id}
                  objectives={state.objectives.filter((o) => o.name === t.id)}
                  turn={turnMark(t)}
                  dispatch={dispatch}
                />
              ) : (
                <MonsterGroupCard
                  key={t.id}
                  group={state.groups.find((g) => g.monster === t.id)!}
                  state={state}
                  turn={turnMark(t)}
                  dispatch={dispatch}
                />
              ),
            )}
            {idleObjectives.length > 0 && <h3 className="divider">Objectives</h3>}
            {idleObjectives.map((name) => (
              <ObjectiveCard
                key={`objective:${name}`}
                name={name}
                objectives={state.objectives.filter((o) => o.name === name)}
                dispatch={dispatch}
              />
            ))}
          </div>

          <aside>
            <RemindersPanel notes={state.notes} dispatch={dispatch} />
            <RulesPanel state={state} dispatch={dispatch} />
            <ModifierDeckPanel deck={state.modifiers} dispatch={dispatch} />
            <RoomsPanel state={state} dispatch={dispatch} />
          </aside>
        </main>
      )}

      {showAdd && scenario && view === 'play' && (
        <AddMenu state={state} campaign={campaign} dispatch={dispatch} onClose={() => setShowAdd(false)} />
      )}
      {showEnd && scenario && view === 'play' && (
        <EndScenarioDialog
          scenarioId={scenario.id}
          onComplete={completeScenario}
          onAbandon={abandonScenario}
          onClose={() => setShowEnd(false)}
        />
      )}
      <Footer onSecret={versionSecret} />
      <EasterEggs eggs={eggs} onDone={(key) => setEggs((e) => ({ ...e, [key]: undefined }))} />
      {showCampaigns && (
        <CampaignsDialog
          docs={docs}
          campaign={campaign}
          onRename={(name) => updateCampaign((c) => ({ ...c, name }))}
          onClose={() => setShowCampaigns(false)}
        />
      )}
      {showShare && <ShareDialog docs={docs} onClose={() => setShowShare(false)} />}
    </div>
  );
}

/** Release number, set when the image is built (see Dockerfile); 'dev' for local builds. */
const version = String(import.meta.env.VITE_APP_VERSION || 'dev').replace(/^(?=\d)/, 'v');

function Footer({ onSecret }: { onSecret: () => void }) {
  const taps = useRef({ count: 0, last: 0 });
  const tap = () => {
    const now = Date.now();
    const count = now - taps.current.last < 1000 ? taps.current.count + 1 : 1;
    taps.current = { count: count % VERSION_TAPS, last: now };
    if (count === VERSION_TAPS) onSecret();
  };
  const [theme, setTheme] = useState<Theme>(storedTheme);
  return (
    <footer className="footer">
      <span className="version" onClick={tap}>
        Frosthaven Companion {version}
      </span>
      <span className="credits">
        Data and images: Gloomhaven Secretariat ({data.source.license}), commit {data.source.commit.slice(0, 7)}. Frosthaven and all
        game art © Cephalofair Games.
      </span>
      <label>
        Theme
        <select
          value={theme}
          onChange={(e) => {
            const t = e.target.value as Theme;
            setTheme(t);
            applyTheme(t);
          }}
        >
          {THEMES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
    </footer>
  );
}
