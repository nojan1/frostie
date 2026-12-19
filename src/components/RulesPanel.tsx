import { data } from '../game/data';
import { activeRules, describeRule } from '../game/rules';
import type { GameAction, GameState } from '../game/state';

/** Special rules that triggered and wait for the players to confirm. */
export function RulesPanel({ state, dispatch }: { state: GameState; dispatch: (a: GameAction) => void }) {
  if (state.pendingRules.length === 0) return null;
  const rules = activeRules(data, state);
  return (
    <section className="card rules">
      <h2>Special rules</h2>
      {state.pendingRules.map((p) => {
        const rule = rules.find((r) => r.id === p.id);
        if (!rule) return null;
        const { lines, automatic } = describeRule(rule, data, state);
        const source = rule.id.startsWith('section:') ? `Section ${rule.id.split(':')[1].replace(/^solo-/, '')}` : 'Scenario';
        return (
          <article key={p.id} className="rule">
            <p className="muted small">
              {source} · {rule.start ? 'start' : 'end'} of round {p.round}
            </p>
            {lines.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
            {automatic.length > 0 && (
              <ul className="auto">
                {automatic.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
            <div className="row">
              <button className="primary" onClick={() => dispatch({ type: 'applyRule', id: p.id })}>
                {automatic.length ? 'Apply' : 'Done'}
              </button>
              <button className="ghost" onClick={() => dispatch({ type: 'dismissRule', id: p.id })}>
                Skip
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
