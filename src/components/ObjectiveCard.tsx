import type { GameAction, Objective } from '../game/state';
import { ConditionPicker } from './ConditionPicker';
import { TurnToggle, type TurnMark } from './TurnToggle';

interface Props {
  name: string;
  /** All objectives with this name. */
  objectives: Objective[];
  /** Set while a round is being played, for objectives that take a turn. */
  turn?: TurnMark;
  dispatch: (a: GameAction) => void;
}

/** Objectives/NPCs with the same name (Crate 1, Crate 2…). Each leaves the board when its HP reaches 0. */
export function ObjectiveCard({ name, objectives, turn, dispatch }: Props) {
  const first = objectives[0];
  if (!first) return null;
  return (
    <section className={`card objective ${first.escort ? 'escort' : ''} ${turn?.done ? 'turn-done' : ''}`}>
      <div className="objective-title">
        {first.initiative !== undefined && <span className="initiative">{first.initiative}</span>}
        <h2>{name}</h2>
        {first.escort && <span className="tag ally">escort</span>}
        {first.initiative === undefined && <span className="muted small">objective</span>}
        {turn && <TurnToggle name={name} turn={turn} />}
      </div>
      <ul className="standees">
        {objectives.map((o) => (
          <li key={o.id} className="standee">
            {o.maxHp === 0 ? (
              <div className="standee-head">
                <span className="num">{o.marker ?? (objectives.length > 1 ? o.number : '')}</span>
                <span className="muted small">no hit points</span>
              </div>
            ) : (
              <>
                <div className="standee-head">
                  <span className="num" title={o.marker ? `At marker ${o.marker}` : undefined}>
                    {objectives.length > 1 || o.marker ? (o.marker ?? o.number) : ''}
                  </span>
                  <button
                    className="hp-btn"
                    aria-label="Damage"
                    onClick={() =>
                      dispatch({
                        type: 'changeObjectiveHp',
                        id: o.id,
                        delta: -1,
                      })
                    }
                  >
                    −
                  </button>
                  <span className="hp">
                    {o.hp}/{o.maxHp}
                  </span>
                  <button
                    className="hp-btn"
                    aria-label="Heal"
                    onClick={() =>
                      dispatch({
                        type: 'changeObjectiveHp',
                        id: o.id,
                        delta: 1,
                      })
                    }
                  >
                    +
                  </button>
                </div>
                <div className="hpbar">
                  <div style={{ width: `${(100 * o.hp) / Math.max(1, o.maxHp)}%` }} />
                </div>
              </>
            )}
            <ConditionPicker
              active={o.conditions}
              onToggle={(condition) =>
                dispatch({
                  type: 'toggleObjectiveCondition',
                  id: o.id,
                  condition,
                })
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
