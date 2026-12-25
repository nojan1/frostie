import type { Modifier } from '../game/state';

const base = import.meta.env.BASE_URL;

const ART: Record<Modifier, string> = {
  '+0': 'plus0',
  '+1': 'plus1',
  '-1': 'minus1',
  '+2': 'plus2',
  '-2': 'minus2',
  x2: 'double',
  null: 'null',
  bless: 'bless',
  curse: 'curse',
};

const LABEL: Record<Modifier, string> = {
  '+0': '+0',
  '+1': '+1',
  '-1': '−1',
  '+2': '+2',
  '-2': '−2',
  x2: '2× (double damage)',
  null: 'Null (no damage)',
  bless: 'Bless (2×, removed when drawn)',
  curse: 'Curse (null, removed when drawn)',
};

/** The modifiers that make the deck shuffle at the end of the round. */
const SHUFFLES = new Set<Modifier>(['x2', 'null']);

/** A monster attack modifier card with the Frosthaven medallion. */
export function ModifierCard({ card, small }: { card: Modifier; small?: boolean }) {
  const art = ART[card];
  return (
    <div className={`modifier-card ${art} ${small ? 'small' : ''}`} role="img" aria-label={LABEL[card]} title={LABEL[card]}>
      <img className="medallion" src={`${base}images/modifiers/${art}.webp`} alt="" />
      {SHUFFLES.has(card) && <img className="am-shuffle" src={`${base}images/shuffle.svg`} alt="" />}
    </div>
  );
}

/** The face-down draw pile. */
export function ModifierBack({ count }: { count: number }) {
  return (
    <div className={`modifier-card back ${count === 0 ? 'empty' : ''}`} aria-label={`${count} cards in the draw pile`}>
      <span className="count">{count}</span>
    </div>
  );
}
