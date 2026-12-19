import { useEffect, useMemo, useReducer, useState } from 'react';
import './App.css';
import { CampaignView } from './components/CampaignView';
import { CharacterCard } from './components/CharacterCard';
import { ModifierDeckPanel } from './components/ModifierDeckPanel';
import { MonsterGroupCard } from './components/MonsterGroupCard';
import { RulesPanel } from './components/RulesPanel';
import { RoomsPanel, SetupDialog } from './components/SetupPanel';
import { iconFor } from './game/actions';
import { emptyCampaign, type CampaignState } from './game/campaign';
import { data, scenarioLabel } from './game/data';
import { createReducer, ELEMENTS, initialState, turnOrder, type GameAction, type GameState } from './game/state';

const STORAGE_KEY = 'fh-companion-state-v3';
const CAMPAIGN_KEY = 'fh-companion-campaign-v1';
const UNDO_LIMIT = 50;
const rng = Math.random;
const gameReducer = createReducer(data, rng);

interface History {
  present: GameState;
  past: GameState[];
}

function historyReducer(h: History, action: GameAction | { type: 'undo' }): History {
  if (action.type === 'undo') {
    const [prev, ...rest] = h.past;
    return prev ? { present: prev, past: rest } : h;
  }
  const next = gameReducer(h.present, action);
  return next === h.present ? h : { present: next, past: [h.present, ...h.past].slice(0, UNDO_LIMIT) };
}

function loadState(): History {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as GameState;
      // Drop groups for monsters that no longer exist after a data update.
      const present = {
        ...initialState(rng),
        ...parsed,
        groups: parsed.groups.filter((g) => data.monsters[g.monster]),
      };
      return { present, past: [] };
    }
  } catch {
    /* corrupt or old save: start fresh */
  }
  return { present: initialState(rng), past: [] };
}

function loadCampaign(): CampaignState {
  try {
    const saved = localStorage.getItem(CAMPAIGN_KEY);
    if (saved) return { ...emptyCampaign(), ...(JSON.parse(saved) as Partial<CampaignState>) };
  } catch {
    /* start fresh */
  }
  return emptyCampaign();
}

export default function App() {
  const [history, dispatchHistory] = useReducer(historyReducer, undefined, loadState);
  const state = history.present;
  const dispatch = (a: GameAction) => dispatchHistory(a);
  const [showSetup, setShowSetup] = useState(() => !state.scenario && state.groups.length === 0);
  const [view, setView] = useState<'play' | 'campaign'>('play');
  const [campaign, setCampaign] = useState(loadCampaign);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);
  useEffect(() => {
    localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(campaign));
  }, [campaign]);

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
              disabled={history.past.length === 0}
              onClick={() => dispatchHistory({ type: 'undo' })}
            >
              ↶ Undo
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
      </header>

      {view === 'campaign' ? (
        <CampaignView campaign={campaign} update={setCampaign} onPlay={playScenario} />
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
    </div>
  );
}
