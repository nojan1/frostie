import type { GameAction, ModifierDeck } from '../game/state';

export function ModifierDeckPanel({ deck, dispatch }: { deck: ModifierDeck; dispatch: (a: GameAction) => void }) {
  const count = (card: string) => deck.drawPile.filter((c) => c === card).length;
  const needsShuffle = deck.discard.some((c) => c === 'x2' || c === 'null');
  return (
    <section className="card modifiers">
      <header>
        <h2>Monster modifiers</h2>
        <span className="muted">
          {deck.drawPile.length} left{needsShuffle && ' · shuffles at end of round'}
        </span>
      </header>
      <div className="drawn">
        {deck.lastDrawn.length === 0 && <span className="muted">No card drawn</span>}
        {deck.lastDrawn.map((c, i) => (
          <span key={i} className={`modifier mod-${c.replace('+', 'p').replace('-', 'm')}`}>
            {c}
          </span>
        ))}
      </div>
      <div className="row">
        <button onClick={() => dispatch({ type: 'drawModifier', count: 1 })}>Draw</button>
        <button onClick={() => dispatch({ type: 'drawModifier', count: 2 })} title="Advantage or disadvantage: draw two">
          Draw 2
        </button>
        <button className="ghost" onClick={() => dispatch({ type: 'shuffleModifiers' })}>
          Shuffle
        </button>
      </div>
      <div className="row">
        {(['bless', 'curse'] as const).map((card) => (
          <span key={card} className="counter">
            <button onClick={() => dispatch({ type: 'removeModifier', card })} disabled={count(card) === 0}>
              −
            </button>
            {card} {count(card)}
            <button onClick={() => dispatch({ type: 'addModifier', card })}>+</button>
          </span>
        ))}
      </div>
    </section>
  );
}
