import type { RenderedAction } from '../game/actions';

export function ActionList({ actions }: { actions: RenderedAction[] }) {
  if (actions.length === 0) return null;
  return (
    <ul className="actions">
      {actions.map((a, i) => (
        <li key={i} className={a.small ? 'small' : undefined}>
          {a.icon && <img className={`icon ${a.icon.includes('/actions/') ? 'mono' : ''}`} src={a.icon} alt="" />}
          {a.text && <span>{a.text}</span>}
          {a.area && <AreaHexes hexes={a.area} />}
          <ActionList actions={a.children} />
        </li>
      ))}
    </ul>
  );
}

/** Draws an area-of-effect pattern. Odd rows are offset half a hex, like the cards. */
export function AreaHexes({ hexes }: { hexes: [number, number, string][] }) {
  const r = 9;
  const w = Math.sqrt(3) * r;
  const h = 1.5 * r;
  const pts = hexes.map(([x, y, kind]) => ({ cx: x * w + (y % 2 ? w / 2 : 0) + w / 2 + 1, cy: y * h + r + 1, kind }));
  const width = Math.max(...pts.map((p) => p.cx)) + w / 2 + 1;
  const height = Math.max(...pts.map((p) => p.cy)) + r + 1;
  const hex = (cx: number, cy: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 30);
      return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
    }).join(' ');
  return (
    <svg className="area" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Area of effect">
      {pts.map((p, i) => (
        <polygon key={i} points={hex(p.cx, p.cy)} className={`hex-${p.kind}`} />
      ))}
    </svg>
  );
}
