import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import './App.css';
import { CampaignView } from './components/CampaignView';
import { CharacterCard } from './components/CharacterCard';
import { ModifierDeckPanel } from './components/ModifierDeckPanel';
import { MonsterGroupCard } from './components/MonsterGroupCard';
import { RulesPanel } from './components/RulesPanel';
import { RoomsPanel, SetupDialog } from './components/SetupPanel';
import { ShareDialog, SyncBadge } from './components/ShareDialog';
import { iconFor } from './game/actions';
import type { CampaignState } from './game/campaign';
import { data, scenarioLabel } from './game/data';
import { createReducer, ELEMENTS, turnOrder, type GameAction, type GameState } from './game/state';
import type { AppDocs } from './sync/setup';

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
  const dispatch = (action: GameAction) => {
    const prev = docs.game.view;
    if (docs.game.apply((s) => gameReducer(s, action))) {
      undoStack.current = [prev, ...undoStack.current].slice(0, UNDO_LIMIT);
      setCanUndo(true);
    }
  };
  const undo = () => {
    const [prev, ...rest] = undoStack.current;
    if (!prev) return;
    undoStack.current = rest;
    setCanUndo(rest.length > 0);
    docs.game.apply(() => prev);
  };
  const updateCampaign = (fn: (c: CampaignState) => CampaignState) => docs.campaign.apply(fn);

  const [showSetup, setShowSetup] = useState(() => !state.scenario && state.groups.length === 0 && !docs.partyId);
  const [showShare, setShowShare] = useState(false);
  const [view, setView] = useState<'play' | 'campaign'>('play');

  const playScenario = (id: string) => {
    if (state.scenario && state.scenario !== id && !confirm('Start this scenario? The current game will be reset.'))
      return;
    if (state.scenario !== id) dispatch({ type: 'startScenario', id });
    setShowSetup(false);
    setView('play');
  };

  const order = useMemo(() => turnOrder(state, data), [state]);
  const offBoard = state.groups.filter((g) => g.standees.length === 0);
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
        </div>
        {view === 'play' && (
          <>
            <div className="round">
              <strong>Round {state.round}</strong>
              <span className="muted">{scenario ? scenarioLabel(scenario) : 'No scenario'}</span>
            </div>

            <label>
              Lvl
              <select
                value={state.level}
                onChange={(e) => dispatch({ type: 'setLevel', level: Number(e.target.value) })}
              >
                {Array.from({ length: 8 }, (_, i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
            <label>
              Players
              <select
                value={state.playerCount}
                onChange={(e) => dispatch({ type: 'setPlayerCount', count: Number(e.target.value) })}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>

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
            <button
              className="ghost"
              disabled={!canUndo}
              onClick={undo}
              title="Undo your last change"
              aria-label="Undo"
            >
              ↶
            </button>
            <button className="ghost" onClick={() => setShowSetup(true)}>
              Setup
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
        {view === 'campaign' && <div className="spacer" />}
        <SyncBadge docs={docs} onClick={() => setShowShare(true)} />
      </header>

      {view === 'campaign' ? (
        <CampaignView campaign={campaign} update={updateCampaign} onPlay={playScenario} />
      ) : (
        <main>
          <div className="turns">
            {order.length === 0 && (
              <p className="muted empty">Open Setup to start a scenario or add monsters and characters.</p>
            )}
            {order.map((t) =>
              t.kind === 'character' ? (
                <CharacterCard
                  key={t.id}
                  character={state.characters.find((c) => c.id === t.id)!}
                  dispatch={dispatch}
                />
              ) : (
                <MonsterGroupCard
                  key={t.id}
                  group={state.groups.find((g) => g.monster === t.id)!}
                  state={state}
                  dispatch={dispatch}
                />
              ),
            )}
            {offBoard.length > 0 && <h3 className="divider">Not on the board</h3>}
            {offBoard.map((g) => (
              <MonsterGroupCard key={g.monster} group={g} state={state} dispatch={dispatch} />
            ))}
          </div>

          <aside>
            <RulesPanel state={state} dispatch={dispatch} />
            <ModifierDeckPanel deck={state.modifiers} dispatch={dispatch} />
            <RoomsPanel state={state} dispatch={dispatch} />
          </aside>
        </main>
      )}

      {showSetup && view === 'play' && (
        <SetupDialog state={state} dispatch={dispatch} onClose={() => setShowSetup(false)} />
      )}
      {showShare && <ShareDialog docs={docs} onClose={() => setShowShare(false)} />}
    </div>
  );
}
