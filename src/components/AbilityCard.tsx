import type { CSSProperties } from 'react';
import { imageUrl } from '../game/images';
import { mergeActions, renderActions, type MergedAction } from '../game/actions';
import { data } from '../game/data';
import type { AbilityCard as Card, ResolvedStat } from '../game/types';
import { AreaHexes } from './ActionList';


// The card frames are CSS backgrounds; pass their versioned URLs in as custom properties.
const FRAMES = {
  '--card-front': `url(${imageUrl('cards/monster-ability-front.webp')})`,
  '--card-front-repeat': `url(${imageUrl('cards/monster-ability-front-repeat.webp')})`,
  '--card-back': `url(${imageUrl('cards/monster-ability-back.webp')})`,
} as CSSProperties;

interface Props {
  /** The drawn card, or undefined to show the back of the deck. */
  card?: Card;
  /** Stats the values are worked out for: [normal, elite] or [boss]. */
  stats: ResolvedStat[];
  /** Shown on the back of the card. */
  deckName: string;
}

/** A monster ability card drawn like the printed Frosthaven card. */
export function AbilityCard({ card, stats, deckName }: Props) {
  if (!card) {
    return (
      <div className="ability-card back" style={FRAMES} aria-label={`${deckName} ability deck`}>
        <span className="deck-name">{deckName}</span>
      </div>
    );
  }
  const [normal, elite] = stats;
  const actions = normal
    ? mergeActions(
        renderActions(card.actions, normal, data.labels),
        elite ? renderActions(card.actions, elite, data.labels) : undefined,
      )
    : [];
  return (
    <div className="ability-card front" style={FRAMES} aria-label={`${card.name}, initiative ${card.initiative}`}>
      <span className="name">{card.name}</span>
      <span className="card-initiative">{String(card.initiative).padStart(2, '0')}</span>
      <div className="card-actions">
        <CardActions actions={actions} />
      </div>
      <span className="card-id">{card.cardId}</span>
      {card.shuffle && (
        <img className="card-shuffle" src={imageUrl('shuffle.svg')} alt="Shuffle" title="Shuffle the deck at end of round" />
      )}
    </div>
  );
}

function CardActions({ actions }: { actions: MergedAction[] }) {
  if (actions.length === 0) return null;
  return (
    <ul>
      {actions.map((a, i) => (
        <li key={i} className={a.small ? 'small' : undefined}>
          <span className="line">
            {a.icon && <img className={`icon ${a.icon.includes('/actions/') ? 'mono' : ''}`} src={a.icon} alt="" />}
            {a.parts.map((p, j) =>
              p.elite ? (
                <span key={j} className="elite-value">
                  {p.text}
                </span>
              ) : (
                <span key={j}>{p.text}</span>
              ),
            )}
          </span>
          {a.area && <AreaHexes hexes={a.area} />}
          <CardActions actions={a.children} />
        </li>
      ))}
    </ul>
  );
}
