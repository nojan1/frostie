import type { Dispatch } from 'react';
import type { GameAction, ScenarioNote } from '../game/state';

/** Reminders carried over from earlier scenarios, ticked off once handled. */
export function RemindersPanel({ notes, dispatch }: { notes: ScenarioNote[]; dispatch: Dispatch<GameAction> }) {
  if (notes.length === 0) return null;
  const open = notes.filter((n) => !n.done).length;
  return (
    <section className={`card reminders ${open ? '' : 'all-done'}`}>
      <h2>Reminders {open > 0 && <span className="muted small">({open} to do)</span>}</h2>
      <ul>
        {notes.map((n) => (
          <li key={n.id} className={n.done ? 'done' : ''}>
            <label className="check">
              <input type="checkbox" checked={!!n.done} onChange={() => dispatch({ type: 'toggleNote', id: n.id })} />
              {n.text}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
