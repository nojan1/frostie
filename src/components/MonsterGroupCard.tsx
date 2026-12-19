import { renderActions, resolveLabel } from '../game/actions';
import { data } from '../game/data';
import { effectiveStat, type GameAction, type GameState, type MonsterGroup } from '../game/state';
import { monsterTypes } from '../game/stats';
import type { ResolvedStat } from '../game/types';
import { ActionList } from './ActionList';
import { ConditionPicker } from './ConditionPicker';

interface Props {
  group: MonsterGroup;
  state: GameState;
  dispatch: (a: GameAction) => void;
}

export function MonsterGroupCard({ group, state, dispatch }: Props) {
  const monster = data.monsters[group.monster];
  const deck = data.decks[group.deck] ?? [];
  const card = group.current !== undefined ? deck[group.current] : undefined;
  const types = monsterTypes(monster);
  const stats = types
    .map((t) => effectiveStat(data, state, group.monster, t))
    .filter((s): s is ResolvedStat => !!s);
  const notes = [...new Set(stats.flatMap((s) => s.notes))].map((n) => resolveLabel(n, data.labels)).filter(Boolean);
  const usedNumbers = new Set(group.standees.map((s) => s.number));
  const full = monster.count > 0 && usedNumbers.size >= monster.count;
  const base = import.meta.env.BASE_URL;

  return (
    <section className={`card monster ${group.standees.length ? '' : 'off-board'} ${group.ally ? 'ally' : ''}`}>
      <div className="monster-id">
        <div className="portrait-wrap">
          {monster.thumbnail ? (
            <img className="portrait" src={`${base}images/monsters/${monster.thumbnail}`} alt="" />
          ) : (
            <div className="portrait" />
          )}
          <span className="initiative">{card ? card.initiative : '–'}</span>
        </div>
        <div className="monster-title">
          <h2>{monster.displayName}</h2>
          <div className="tags">
            {group.ally && <span className="tag ally">ally</span>}
            {monster.boss && <span className="tag boss">boss</span>}
            {monster.flying && <span className="tag">flying</span>}
          </div>
          {card && (
            <p className="card-name">
              {card.name}
              {card.shuffle && <span className="tag shuffle" title="Shuffle the deck at end of round">⟳</span>}
            </p>
          )}
          <p className="muted small">{group.drawPile.length} cards left</p>
        </div>
        <button
          className="ghost remove"
          title="Remove monster group"
          onClick={() => dispatch({ type: 'removeGroup', monster: group.monster })}
        >
          ✕
        </button>
      </div>

      <div className="stat-columns">
        {stats.map((stat) => (
          <div key={stat.type} className={`stat ${stat.type}`}>
            <div className="stat-line">
              <span className="stat-type">{stat.type}</span>
              <span title="Hit points">♥ {stat.health}</span>
              <span title="Move">
                <img className="icon mono" src={`${base}images/actions/move.svg`} alt="Move" /> {stat.movement}
              </span>
              <span title="Attack">
                <img className="icon mono" src={`${base}images/actions/attack.svg`} alt="Attack" /> {stat.attack}
              </span>
            </div>
            <ActionList actions={renderActions(stat.actions, stat, data.labels)} />
            {stat.immunities.length > 0 && <p className="immune">Immune: {stat.immunities.join(', ')}</p>}
            {card && (
              <div className="ability">
                <ActionList actions={renderActions(card.actions, stat, data.labels)} />
              </div>
            )}
          </div>
        ))}
        {notes.length > 0 && (
          <div className="rule-notes">
            {notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        )}
      </div>

      <div className="standee-area">
        <ul className="standees">
          {group.standees.map((st) => {
            const max = stats.find((s) => s.type === st.type)?.health ?? st.hp;
            return (
              <li key={st.number} className={`standee ${st.type}`}>
                <div className="standee-head">
                  <span className="num" title={st.marker ? `Spawned at marker ${st.marker}` : undefined}>
                    {st.number}
                  </span>
                  <button
                    className="hp-btn"
                    aria-label="Damage"
                    onClick={() => dispatch({ type: 'changeStandeeHp', monster: group.monster, number: st.number, delta: -1 })}
                  >
                    −
                  </button>
                  <span className="hp">
                    {st.hp}/{max}
                  </span>
                  <button
                    className="hp-btn"
                    aria-label="Heal"
                    onClick={() => dispatch({ type: 'changeStandeeHp', monster: group.monster, number: st.number, delta: 1 })}
                  >
                    +
                  </button>
                  <button
                    className="ghost"
                    title="Remove standee (not a kill)"
                    onClick={() => dispatch({ type: 'removeStandee', monster: group.monster, number: st.number })}
                  >
                    ✕
                  </button>
                </div>
                <div className="hpbar">
                  <div style={{ width: `${(100 * st.hp) / Math.max(1, max)}%` }} />
                </div>
                <ConditionPicker
                  active={st.conditions}
                  onToggle={(condition) =>
                    dispatch({ type: 'toggleStandeeCondition', monster: group.monster, number: st.number, condition })
                  }
                />
              </li>
            );
          })}
        </ul>
        <div className="row add-standees">
          {types.map((t) => (
            <button
              key={t}
              disabled={full}
              className={t}
              onClick={() => dispatch({ type: 'addStandee', monster: group.monster, standeeType: t })}
            >
              + {t}
            </button>
          ))}
          {monster.count > 0 && (
            <span className="muted small">
              {usedNumbers.size}/{monster.count}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
