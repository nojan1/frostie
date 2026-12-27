import { useEffect, type CSSProperties } from 'react';
import { data } from '../game/data';
import { imageUrl } from '../game/images';

export interface Eggs {
  /** The id restarts the effect when the same one is triggered twice. */
  quip?: { id: number; text: string };
  burst?: number;
  flyby?: number;
  snow?: boolean;
}

// Spread evenly but irregularly, without random values that change on every render.
const spread = (i: number, step: number) => ((i * step) % 100) / 100;

// The variation selector asks for plain text, so iPads don't swap in the emoji.
const FLAKE = '\u2744\uFE0E';

const FLAKES = Array.from({ length: 45 }, (_, i) => ({
  left: `${spread(i, 61.8) * 100}%`,
  fontSize: `${0.6 + spread(i, 37) * 1.1}rem`,
  animationDuration: `${7 + spread(i, 53) * 8}s`,
  animationDelay: `${-spread(i, 29) * 15}s`,
}));

const BURST = Array.from({ length: 36 }, (_, i) => {
  const angle = (i / 36) * 2 * Math.PI;
  const reach = 25 + spread(i, 47) * 30;
  return {
    '--x': `${Math.cos(angle) * reach}vmax`,
    '--y': `${Math.sin(angle) * reach}vmax`,
    color: ['var(--accent)', 'var(--elite)', 'var(--good)', 'var(--objective)'][i % 4],
  } as CSSProperties;
});

/** Decorations on top of the app; they ignore taps and screen readers skip all but the remark. */
export function EasterEggs({ eggs, onDone }: { eggs: Eggs; onDone: (key: 'quip' | 'burst' | 'flyby') => void }) {
  const hound = data.monsters.hound?.thumbnail;
  return (
    <div className="eggs">
      {eggs.snow && (
        <div aria-hidden>
          {FLAKES.map((style, i) => (
            <span key={i} className="flake" style={style}>
              {FLAKE}
            </span>
          ))}
        </div>
      )}
      {eggs.burst && (
        <Timed key={`burst${eggs.burst}`} ms={2000} onDone={() => onDone('burst')}>
          <div className="burst" aria-hidden>
            {BURST.map((style, i) => (
              <span key={i} style={style}>
                {i % 3 ? FLAKE : '✦'}
              </span>
            ))}
          </div>
        </Timed>
      )}
      {eggs.flyby && hound && (
        <Timed key={`flyby${eggs.flyby}`} ms={5000} onDone={() => onDone('flyby')}>
          <div className="flyby" aria-hidden>
            <img src={imageUrl(`monsters/${hound}`)} alt="" />
          </div>
        </Timed>
      )}
      <div role="status">
        {eggs.quip && (
          <Timed key={eggs.quip.id} ms={3500} onDone={() => onDone('quip')}>
            <p className="quip">{eggs.quip.text}</p>
          </Timed>
        )}
      </div>
    </div>
  );
}

function Timed({ ms, onDone, children }: { ms: number; onDone: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const t = setTimeout(onDone, ms);
    return () => clearTimeout(t);
    // Runs once per effect: a re-render of the app must not restart the clock.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return children;
}
