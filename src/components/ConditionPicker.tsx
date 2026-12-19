import { iconFor } from '../game/actions';
import { data } from '../game/data';

export function ConditionIcon({ name }: { name: string }) {
  return <img className="icon" src={iconFor('condition', name)} alt="" />;
}

/** Active conditions as icon chips; tap "+" to open the full list. */
export function ConditionPicker({ active, onToggle }: { active: string[]; onToggle: (c: string) => void }) {
  return (
    <div className="conditions">
      {active.map((c) => (
        <button key={c} className="chip on" title={`Remove ${c}`} onClick={() => onToggle(c)}>
          <ConditionIcon name={c} />
          {c}
        </button>
      ))}
      <details>
        <summary className="chip add" aria-label="Add condition">
          +
        </summary>
        <div className="condition-menu">
          {data.conditions.map((c) => (
            <button key={c} className={`chip ${active.includes(c) ? 'on' : ''}`} onClick={() => onToggle(c)}>
              <ConditionIcon name={c} />
              {c}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
