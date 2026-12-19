import { useState } from 'react';
import { data, monsterList, scenarioLabel } from '../game/data';
import { currentScenario } from '../game/rules';
import type { GameAction, GameState } from '../game/state';

interface Props {
  state: GameState;
  dispatch: (a: GameAction) => void;
  onClose: () => void;
}

/** Setup dialog: scenario, extra monsters and characters. */
export function SetupDialog({ state, dispatch, onClose }: Props) {
  const [scenario, setScenario] = useState(state.scenario ?? '1');
  const [monster, setMonster] = useState('');
  const [name, setName] = useState('');
  const [hp, setHp] = useState('10');

  return (
    <div className="overlay" onClick={onClose}>
      <section className="card dialog setup" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Setup">
        <header>
          <h2>Setup</h2>
          <button className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <label>
          Scenario
          <div className="row">
            <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
              {data.scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {scenarioLabel(s)}
                </option>
              ))}
            </select>
            <button
              className="primary"
              onClick={() => {
                if (!state.scenario || confirm('Start a new scenario? Monster state will be reset.')) {
                  dispatch({ type: 'startScenario', id: scenario });
                  onClose();
                }
              }}
            >
              Start
            </button>
          </div>
        </label>

        <label>
          Add monster
          <div className="row">
            <select value={monster} onChange={(e) => setMonster(e.target.value)}>
              <option value="">Choose…</option>
              {monsterList.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.displayName}
                  {m.hidden ? ` (${m.name})` : ''}
                </option>
              ))}
            </select>
            <button disabled={!monster} onClick={() => dispatch({ type: 'addGroup', monster })}>
              Add
            </button>
          </div>
        </label>

        <label>
          Add character
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              dispatch({ type: 'addCharacter', name: name.trim(), maxHp: Math.max(1, parseInt(hp, 10) || 1) });
              setName('');
            }}
          >
            <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="narrow" inputMode="numeric" aria-label="Max HP" value={hp} onChange={(e) => setHp(e.target.value)} />
            <button type="submit">Add</button>
          </form>
        </label>

        <p className="muted small-print">
          Data and images: Gloomhaven Secretariat ({data.source.license}), commit {data.source.commit.slice(0, 7)}.
          Frosthaven and all game art © Cephalofair Games.
        </p>
      </section>
    </div>
  );
}

/** Buttons to spawn monsters for rooms or sections that haven't been revealed yet. */
export function RoomsPanel({ state, dispatch }: { state: GameState; dispatch: (a: GameAction) => void }) {
  const pending = currentScenario(data, state)?.reveals.filter((r) => !state.revealed.includes(r.key)) ?? [];
  if (pending.length === 0) return null;
  return (
    <section className="card">
      <h2>Reveal</h2>
      <p className="muted small-print">Tap when you open a door or read a section.</p>
      <div className="row wrap">
        {pending.map((r) => (
          <button key={r.key} onClick={() => dispatch({ type: 'reveal', key: r.key })}>
            {r.label.replace(/^Section /, '§ ')}
          </button>
        ))}
      </div>
    </section>
  );
}
