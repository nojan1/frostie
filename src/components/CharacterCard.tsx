import { data } from '../game/data';
import { imageUrl } from '../game/images';
import type { Character, GameAction } from '../game/state';
import { ConditionPicker } from './ConditionPicker';
import { TurnToggle, type TurnMark } from './TurnToggle';

interface Props {
  character: Character;
  /** Set while a round is being played. */
  turn?: TurnMark;
  dispatch: (a: GameAction) => void;
}

export function CharacterCard({ character: c, turn, dispatch }: Props) {
  const cls = data.characters.find((x) => x.name === c.classId);
  const update = (patch: Partial<Omit<Character, 'id'>>) => dispatch({ type: 'updateCharacter', id: c.id, patch });
  return (
    <section className={`card character ${c.hp === 0 ? 'dead' : ''} ${turn?.done ? 'turn-done' : ''}`}>
      <input
        className="initiative"
        inputMode="numeric"
        aria-label={`${c.name} initiative`}
        placeholder="??"
        value={c.initiative ?? ''}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          update({ initiative: Number.isNaN(n) ? undefined : Math.min(99, Math.max(1, n)) });
        }}
      />
      <div className="char-title">
        {cls?.icon && <img className="class-icon" src={imageUrl(`characters/${cls.icon}`)} alt="" />}
        <div>
          <h2>{c.name}</h2>
          <span className="muted small">
            {cls?.displayName}
            {!c.memberId && <span className="tag">guest</span>}
            {c.hp === 0 && <span className="tag exhausted">exhausted</span>}
          </span>
        </div>
      </div>
      <div className="char-hp">
        <button className="hp-btn" aria-label="Damage" onClick={() => update({ hp: c.hp - 1 })}>
          −
        </button>
        <div className="hp-block">
          <span className="hp">
            {c.hp}/{c.maxHp}
          </span>
          <div className="hpbar">
            <div style={{ width: `${(100 * c.hp) / Math.max(1, c.maxHp)}%` }} />
          </div>
        </div>
        <button className="hp-btn" aria-label="Heal" onClick={() => update({ hp: c.hp + 1 })}>
          +
        </button>
      </div>
      <ConditionPicker
        active={c.conditions}
        onToggle={(condition) => dispatch({ type: 'toggleCharacterCondition', id: c.id, condition })}
      />
      {turn && c.hp > 0 && <TurnToggle name={c.name} turn={turn} />}
    </section>
  );
}
