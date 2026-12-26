import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import './App.css';
import { CampaignView } from './components/CampaignView';
import { CharacterCard } from './components/CharacterCard';
import { ModifierDeckPanel } from './components/ModifierDeckPanel';
import { MonsterGroupCard } from './components/MonsterGroupCard';
import { RulesPanel } from './components/RulesPanel';
import { AddMenu } from './components/AddMenu';
import { EndScenarioDialog } from './components/EndScenarioDialog';
import { ObjectiveCard } from './components/ObjectiveCard';
import { RoomsPanel } from './components/RoomsPanel';
import { SetupScreen } from './components/SetupScreen';
import { ShareDialog, SyncBadge } from './components/ShareDialog';
import { iconFor } from './game/actions';
import { campaignIndex, scenarioStatus, type CampaignState } from './game/campaign';
import { data, scenarioLabel } from './game/data';
import { createReducer, ELEMENTS, turnOrder, type GameAction, type GameState, type NewCharacter } from './game/state';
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

  const [showShare, setShowShare] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const [view, setView] = useState<'play' | 'campaign'>('play');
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
    dispatch({ type: 'startScenario', id, level, characters });
    setNotice(undefined);
    setPreset(undefined);
  };

  const completeScenario = () => {
    const id = state.scenario!;
    const idx = campaignIndex(data);
    const availableBefore = new Set(
      data.campaign.filter((c) => scenarioStatus(c, campaign, idx).status === 'available').map((c) => c.id),
    );
    updateCampaign((c) => (c.completed.includes(id) ? c : { ...c, completed: [...c.completed, id] }));
    const after = docs.campaign.view;
    const unlocked = data.campaign.filter(
      (c) => !c.solo && !availableBefore.has(c.id) && scenarioStatus(c, after, idx).status === 'available',
    );
    const done = data.scenarios.find((s) => s.id === id);
    setNotice(
      `${done ? scenarioLabel(done) : 'Scenario'} completed.` +
        (unlocked.length ? ` Now available: ${unlocked.map((c) => scenarioLabel(c)).join(', ')}.` : ''),
    );
    docs.game.apply((s) => gameReducer(s, { type: 'endScenario' }));
    clearUndo();
    setShowEnd(false);
  };

  const abandonScenario = () => {
    docs.game.apply((s) => gameReducer(s, { type: 'endScenario' }));
    clearUndo();
    setNotice(undefined);
    setShowEnd(false);
  };

  const order = useMemo(() => turnOrder(state, data), [state]);
  const idleObjectives = [...new Set(state.objectives.filter((o) => o.initiative === undefined).map((o) => o.name))];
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
        {view === 'campaign' && <div className="spacer" />}
        <SyncBadge docs={docs} onClick={() => setShowShare(true)} />
      </header>

      {view === 'campaign' ? (
        <CampaignView campaign={campaign} update={updateCampaign} onPlay={playScenario} />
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
                <CharacterCard key={t.id} character={state.characters.find((c) => c.id === t.id)!} dispatch={dispatch} />
              ) : t.kind === 'objective' ? (
                <ObjectiveCard
                  key={`objective:${t.id}`}
                  name={t.id}
                  objectives={state.objectives.filter((o) => o.name === t.id)}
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
      {showShare && <ShareDialog docs={docs} onClose={() => setShowShare(false)} />}
    </div>
  );
}
