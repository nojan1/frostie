import { data } from '../game/data';
import { currentScenario } from '../game/rules';
import type { GameAction, GameState } from '../game/state';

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
