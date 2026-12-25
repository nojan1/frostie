import type { GameAction, ModifierDeck } from '../game/state';
import { ModifierBack, ModifierCard, ModifierIcon } from './ModifierCard';

export function ModifierDeckPanel({ deck, dispatch }: { deck: ModifierDeck; dispatch: (a: GameAction) => void }) {
  const count = (card: string) => deck.drawPile.filter((c) => c === card).length;
  const needsShuffle = deck.discard.some((c) => c === 'x2' || c === 'null');
  return (
    <section className="card modifiers">
      <header>
        <h2>Monster modifiers</h2>
      </header>
      <div className={`drawn n${deck.lastDrawn.length}`}>
        {deck.lastDrawn.length === 0 ? (
          <span className="none muted small">No card drawn</span>
        ) : (
          deck.lastDrawn.map((c, i) => <ModifierCard key={i} card={c} />)
        )}
      </div>
      <div className="row deck-row">
        <ModifierBack count={deck.drawPile.length} />
        <button onClick={() => dispatch({ type: 'drawModifier', count: 1 })}>Draw</button>
        <button onClick={() => dispatch({ type: 'drawModifier', count: 2 })} title="Advantage or disadvantage: draw two">
          Draw 2
        </button>
        <button className="ghost" onClick={() => dispatch({ type: 'shuffleModifiers' })}>
          Shuffle
        </button>
      </div>
      {needsShuffle && <p className="muted small shuffle-note">Shuffles at end of round</p>}
      <div className="row">
        {(['bless', 'curse'] as const).map((card) => (
          <span key={card} className="counter">
            <button onClick={() => dispatch({ type: 'removeModifier', card })} disabled={count(card) === 0} aria-label={`Remove ${card}`}>
              −
            </button>
            <ModifierIcon card={card} />
            {count(card)}
            <button onClick={() => dispatch({ type: 'addModifier', card })} aria-label={`Add ${card}`}>
              +
            </button>
          </span>
        ))}
      </div>
    </section>
  );
}
