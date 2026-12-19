import type { Character, GameAction } from '../game/state';
import { ConditionPicker } from './ConditionPicker';

export function CharacterCard({ character: c, dispatch }: { character: Character; dispatch: (a: GameAction) => void }) {
  const update = (patch: Partial<Omit<Character, 'id'>>) => dispatch({ type: 'updateCharacter', id: c.id, patch });
  return (
    <section className={`card character ${c.hp === 0 ? 'dead' : ''}`}>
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
      <h2>{c.name}</h2>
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
      <button className="ghost remove" title="Remove character" onClick={() => dispatch({ type: 'removeCharacter', id: c.id })}>
        ✕
      </button>
    </section>
  );
}
