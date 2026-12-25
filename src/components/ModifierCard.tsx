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

/** A monster attack modifier card (the printed card art; 2× and Null carry the shuffle mark). */
export function ModifierCard({ card }: { card: Modifier }) {
  return (
    <img
      className="modifier-card"
      src={`${base}images/modifiers/${ART[card]}.webp`}
      alt={LABEL[card]}
      title={LABEL[card]}
      width={600}
      height={400}
    />
  );
}

/** Small bless/curse medallion for the counters. */
export function ModifierIcon({ card }: { card: 'bless' | 'curse' }) {
  return <img className="modifier-icon" src={`${base}images/modifiers/icons/${card}.webp`} alt={card} title={LABEL[card]} />;
}

/** The face-down draw pile with the number of cards left. */
export function ModifierBack({ count }: { count: number }) {
  return (
    <span className={`modifier-pile ${count === 0 ? 'empty' : ''}`} title={`${count} cards in the draw pile`}>
      <img src={`${base}images/modifiers/am-back.webp`} alt="" width={600} height={400} />
      <span className="count">{count}</span>
    </span>
  );
}
