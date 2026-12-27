import { imageUrl } from '../game/images';
import { iconFor, renderActions, resolveLabel } from '../game/actions';
import { data } from '../game/data';
import { effectiveStat, type GameAction, type GameState, type MonsterGroup, type Standee } from '../game/state';
import { monsterTypes } from '../game/stats';
import type { ResolvedStat } from '../game/types';
import { AbilityCard } from './AbilityCard';
import { ActionList } from './ActionList';
import { ConditionPicker } from './ConditionPicker';
import { TurnToggle, type TurnMark } from './TurnToggle';

interface Props {
  group: MonsterGroup;
  state: GameState;
  /** Set while a round is being played. */
  turn?: TurnMark;
  dispatch: (a: GameAction) => void;
}

export function MonsterGroupCard({ group, state, turn, dispatch }: Props) {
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

  return (
    <section className={`card monster ${group.standees.length ? '' : 'off-board'} ${group.ally ? 'ally' : ''} ${turn?.done ? 'turn-done' : ''}`}>
      <div className="monster-id">
        <div className="portrait-wrap">
          {monster.thumbnail ? (
            <img className="portrait" src={imageUrl(`monsters/${monster.thumbnail}`)} alt="" />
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
          <p className="muted small">{group.drawPile.length} cards left</p>
        </div>
        {turn && <TurnToggle name={monster.displayName} turn={turn} />}
      </div>

      <div className="stat-columns">
        {stats.map((stat) => (
          <div key={stat.type} className={`stat ${stat.type}`}>
            <div className="stat-line">
              <span className="stat-type">{stat.type}</span>
              <span title="Hit points">♥ {stat.health}</span>
              <span title="Move">
                <img className="icon mono" src={imageUrl('actions/move.svg')} alt="Move" /> {stat.movement}
              </span>
              <span title="Attack">
                <img className="icon mono" src={imageUrl('actions/attack.svg')} alt="Attack" /> {stat.attack}
              </span>
            </div>
            <ActionList actions={renderActions(stat.actions, stat, data.labels)} />
            {stat.immunities.length > 0 && (
              <p className="immune" aria-label={`Immune to ${stat.immunities.join(', ')}`}>
                <span>Immune</span>
                {stat.immunities.map((c) => {
                  const icon = iconFor('condition', c);
                  return icon ? <img key={c} src={icon} alt="" title={c} /> : <span key={c}>{c}</span>;
                })}
              </p>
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

      <div className="ability-slot">
        <AbilityCard card={card} stats={stats} deckName={monster.displayName} />
      </div>

      <div className="standee-area">
        <ul className="standees">
          {group.standees.map((st) => {
            const max = stats.find((s) => s.type === st.type)?.health ?? st.hp;
            return (
              <li key={st.number} className={`standee ${st.type}`}>
                <div className="standee-head">
                  <StandeeNumber
                    standee={st}
                    count={monster.count || 10}
                    used={usedNumbers}
                    onChange={(to) => dispatch({ type: 'setStandeeNumber', monster: group.monster, number: st.number, to })}
                  />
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

/** The standee's number; tap it to pick another. Taken numbers swap. */
function StandeeNumber(props: { standee: Standee; count: number; used: Set<number>; onChange: (to: number) => void }) {
  const { standee: st, count, used, onChange } = props;
  const marker = st.marker ? `Spawned at marker ${st.marker}` : undefined;
  if (count < 2) {
    return (
      <span className="num" title={marker}>
        {st.number}
      </span>
    );
  }
  return (
    <details className="num-picker">
      <summary className="num" title={marker ?? 'Change number'} aria-label={`Number ${st.number}, change`}>
        {st.number}
      </summary>
      <div className="num-menu">
        {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            className={n === st.number ? 'on' : used.has(n) ? 'taken' : ''}
            aria-label={used.has(n) && n !== st.number ? `${n}, swap` : `${n}`}
            onClick={(e) => {
              e.currentTarget.closest('details')!.open = false;
              onChange(n);
            }}
          >
            {n}
            {used.has(n) && n !== st.number && <span aria-hidden>⇄</span>}
          </button>
        ))}
      </div>
    </details>
  );
}
