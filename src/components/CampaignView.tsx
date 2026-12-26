import { useMemo, useState } from 'react';
import {
  campaignIndex,
  campaignRequirements,
  flowLayout,
  isHidden,
  ownedKey,
  prettySticker,
  scenarioStatus,
  type CampaignState,
  type LogEvent,
  type ScenarioStatus,
  type Status,
} from '../game/campaign';
import { data } from '../game/data';
import type { CampaignScenario } from '../game/types';

const idx = campaignIndex(data);
const layout = flowLayout(data);
const requirements = campaignRequirements(data);

const STATUS_LABEL: Record<Status, string> = {
  completed: 'Done',
  available: 'Available',
  needs: 'Needs something',
  locked: 'Locked',
  blocked: 'Blocked',
};

type Filter = 'available' | 'all' | 'completed' | 'locked' | 'solo';
const FILTERS: [Filter, string][] = [
  ['available', 'Available'],
  ['completed', 'Done'],
  ['locked', 'Locked / blocked'],
  ['solo', 'Solo'],
  ['all', 'All'],
];

interface Props {
  campaign: CampaignState;
  update: (fn: (c: CampaignState) => CampaignState, event?: LogEvent) => void;
  onPlay: (id: string) => void;
  onCampaigns: () => void;
}

/** Log event for ticking a scenario done / not done in the campaign view. */
const doneEvent = (campaign: CampaignState, id: string): LogEvent =>
  campaign.completed.includes(id) ? { kind: 'undone', scenario: id, manual: true } : { kind: 'completed', scenario: id, manual: true };

const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

export function CampaignView({ campaign, update, onPlay, onCampaigns }: Props) {
  const [mode, setMode] = useState<'list' | 'chart'>('list');
  const [filter, setFilter] = useState<Filter>('available');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | undefined>();

  const statuses = useMemo(
    () => new Map(data.campaign.map((c) => [c.id, scenarioStatus(c, campaign, idx)])),
    [campaign],
  );
  const title = (c: CampaignScenario) => {
    const st = statuses.get(c.id)!;
    const prefix = c.group === 'solo' ? 'Solo ' : '#';
    return `${prefix}${c.index} ${isHidden(st, campaign) ? '???' : c.name}`;
  };

  return (
    <main>
      <div className="campaign-main">
        <div className="campaign-toolbar">
          <div className="segmented">
            <button className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>
              List
            </button>
            <button className={mode === 'chart' ? 'on' : ''} onClick={() => setMode('chart')}>
              Flowchart
            </button>
          </div>
          {mode === 'list' && (
            <>
              <div className="segmented">
                {FILTERS.map(([f, label]) => (
                  <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                    {label}
                  </button>
                ))}
              </div>
              <input className="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </>
          )}
          {mode === 'chart' && <Legend />}
        </div>

        {mode === 'list' ? (
          <ScenarioList
            filter={filter}
            query={query}
            statuses={statuses}
            campaign={campaign}
            selected={selected}
            title={title}
            onSelect={setSelected}
            onToggleDone={(id) => update((c) => ({ ...c, completed: toggle(c.completed, id) }), doneEvent(campaign, id))}
          />
        ) : (
          <FlowChart statuses={statuses} campaign={campaign} selected={selected} onSelect={setSelected} />
        )}
      </div>

      <aside>
        {selected ? (
          <ScenarioDetails
            scenario={idx.byId.get(selected)!}
            status={statuses.get(selected)!}
            statuses={statuses}
            campaign={campaign}
            title={title}
            update={update}
            onSelect={setSelected}
            onPlay={onPlay}
            onClose={() => setSelected(undefined)}
          />
        ) : (
          <CampaignSummary statuses={statuses} campaign={campaign} update={update} onCampaigns={onCampaigns} />
        )}
      </aside>
    </main>
  );
}

// ---------------------------------------------------------------- list

function ScenarioList(props: {
  filter: Filter;
  query: string;
  statuses: Map<string, ScenarioStatus>;
  campaign: CampaignState;
  selected?: string;
  title: (c: CampaignScenario) => string;
  onSelect: (id: string) => void;
  onToggleDone: (id: string) => void;
}) {
  const { filter, query, statuses, campaign, selected, title, onSelect, onToggleDone } = props;
  const q = query.trim().toLowerCase();
  const rows = data.campaign.filter((c) => {
    const st = statuses.get(c.id)!;
    const solo = c.group === 'solo';
    const matches =
      filter === 'all' ||
      (filter === 'solo' && solo) ||
      (filter === 'completed' && st.status === 'completed') ||
      (filter === 'available' && !solo && (st.status === 'available' || st.status === 'needs')) ||
      (filter === 'locked' && !solo && (st.status === 'locked' || st.status === 'blocked'));
    if (!matches) return false;
    if (!q) return true;
    return title(c).toLowerCase().includes(q) || c.index === q;
  });

  if (rows.length === 0) return <p className="muted empty">No scenarios here.</p>;
  return (
    <ul className="scenario-list">
      {rows.map((c) => {
        const st = statuses.get(c.id)!;
        const done = st.status === 'completed';
        return (
          <li key={c.id} className={`scenario-row status-${st.status} ${selected === c.id ? 'selected' : ''}`}>
            <button className="done-toggle" aria-pressed={done} title={done ? 'Mark as not done' : 'Mark as done'} onClick={() => onToggleDone(c.id)}>
              {done ? '✓' : ''}
            </button>
            <button className="scenario-main" onClick={() => onSelect(c.id)}>
              <span className="scenario-title">{title(c)}</span>
              <span className="scenario-meta">
                <span className={`status-chip ${st.status}`}>{STATUS_LABEL[st.status]}</span>
                {c.location && !isHidden(st, campaign) && <span className="muted">{c.location}</span>}
                {st.status !== 'completed' &&
                  st.missing.map((m) => (
                    <span key={m} className="need">
                      {m}
                    </span>
                  ))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- flowchart

const NODE_W = 156;
const NODE_H = 34;
const COL_W = 196;
const ROW_H = 44;
const LANE_GAP = 14;
const LEFT = 120;
const TOP = 12;

function FlowChart(props: {
  statuses: Map<string, ScenarioStatus>;
  campaign: CampaignState;
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const { statuses, campaign, selected, onSelect } = props;
  const laneIndex = new Map<number, number>();
  layout.lanes.forEach((l, i) => {
    for (let r = l.row; r < l.row + l.rows; r++) laneIndex.set(r, i);
  });
  const xy = (n: { col: number; row: number }) => ({
    x: LEFT + n.col * COL_W,
    y: TOP + n.row * ROW_H + (laneIndex.get(n.row) ?? 0) * LANE_GAP,
  });
  const pos = new Map(layout.nodes.map((n) => [n.id, xy(n)]));
  const width = LEFT + layout.cols * COL_W;
  const height = TOP * 2 + layout.rows * ROW_H + layout.lanes.length * LANE_GAP;
  const related = (e: { from: string; to: string }) => !selected || e.from === selected || e.to === selected;

  return (
    <div className="flowchart">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <marker id="arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L8,4 L0,8 z" className="arrowhead" />
          </marker>
        </defs>
        {layout.lanes.map((l, i) => {
          const y = TOP + l.row * ROW_H + i * LANE_GAP - 6;
          return (
            <g key={l.group}>
              <rect x={0} y={y} width={width} height={l.rows * ROW_H + 4} className={`lane ${i % 2 ? 'odd' : ''}`} />
              <text x={10} y={y + 20} className="lane-label">
                {l.label}
              </text>
            </g>
          );
        })}
        {layout.edges
          .filter((e) => e.kind !== 'block' || (selected && related(e)))
          .map((e, i) => {
            const a = pos.get(e.from)!;
            const b = pos.get(e.to)!;
            let d: string;
            if (a.x === b.x) {
              // Same column: short vertical connector, bowing out to the right.
              const down = b.y > a.y;
              const x = a.x + NODE_W * 0.75;
              const y1 = down ? a.y + NODE_H : a.y;
              const y2 = down ? b.y : b.y + NODE_H;
              const bow = Math.min(40, Math.abs(y2 - y1));
              d = `M${x},${y1} C${x + bow},${(y1 + y2) / 2} ${x + bow},${(y1 + y2) / 2} ${x},${y2}`;
            } else {
              const x1 = a.x + NODE_W;
              const y1 = a.y + NODE_H / 2;
              const x2 = b.x;
              const y2 = b.y + NODE_H / 2;
              const dx = x2 <= x1 ? 60 : Math.max(30, (x2 - x1) / 2);
              d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
            }
            return (
              <path
                key={i}
                d={d}
                className={`edge ${e.kind} ${selected ? (related(e) ? 'hl' : 'dim') : ''}`}
                markerEnd="url(#arrow)"
              />
            );
          })}
        {layout.nodes.map((n) => {
          const c = idx.byId.get(n.id)!;
          const st = statuses.get(n.id)!;
          const { x, y } = pos.get(n.id)!;
          const hidden = isHidden(st, campaign);
          const label = `#${c.index} ${hidden ? '???' : c.name}`;
          const max = st.status === 'completed' ? 19 : 22;
          return (
            <g
              key={n.id}
              className={`node status-${st.status} ${selected === n.id ? 'selected' : ''}`}
              transform={`translate(${x},${y})`}
              onClick={() => onSelect(n.id)}
              role="button"
              aria-label={label}
            >
              <rect width={NODE_W} height={NODE_H} rx={7} />
              <text x={8} y={NODE_H / 2 + 4}>
                {label.length > max ? `${label.slice(0, max - 1)}…` : label}
              </text>
              {st.status === 'completed' && (
                <text x={NODE_W - 16} y={NODE_H / 2 + 5} className="check">
                  ✓
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Legend() {
  return (
    <div className="legend">
      {(['available', 'needs', 'completed', 'locked', 'blocked'] as Status[]).map((s) => (
        <span key={s} className={`status-chip ${s}`}>
          {STATUS_LABEL[s]}
        </span>
      ))}
      <span className="muted small">→ unlocks · ⇢ links · tap a scenario to see what it blocks</span>
    </div>
  );
}

// ---------------------------------------------------------------- side panel

function ScenarioDetails(props: {
  scenario: CampaignScenario;
  status: ScenarioStatus;
  statuses: Map<string, ScenarioStatus>;
  campaign: CampaignState;
  title: (c: CampaignScenario) => string;
  update: (fn: (c: CampaignState) => CampaignState, event?: LogEvent) => void;
  onSelect: (id: string) => void;
  onPlay: (id: string) => void;
  onClose: () => void;
}) {
  const { scenario: c, status: st, statuses, campaign, title, update, onSelect, onPlay, onClose } = props;
  const hidden = isHidden(st, campaign);
  const done = st.status === 'completed';
  const unlockers = [...new Set(idx.unlockers.get(c.id) ?? [])];
  const blockers = idx.blockers.get(c.id) ?? [];

  const links = (heading: string, ids: string[], note?: string) =>
    ids.length > 0 && (
      <div className="relation">
        <h3>{heading}</h3>
        {note && <p className="muted small">{note}</p>}
        <ul>
          {[...new Set(ids)].map((id) => {
            const other = idx.byId.get(id);
            if (!other) return null;
            const s = statuses.get(id)!;
            return (
              <li key={id}>
                <button className={`link status-${s.status}`} onClick={() => onSelect(id)}>
                  <span className={`dot ${s.status}`} />
                  {title(other)}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );

  return (
    <section className="card details">
      <header>
        <h2>{title(c)}</h2>
        <button className="ghost" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </header>
      <p className="row wrap">
        <span className={`status-chip ${st.status}`}>{STATUS_LABEL[st.status]}</span>
        {!hidden && c.location && <span className="muted small">Map {c.location}</span>}
        {!hidden && c.complexity && <span className="muted small">Complexity {c.complexity}</span>}
        {c.solo && <span className="muted small">Solo: {c.solo}</span>}
      </p>

      <div className="row wrap">
        <button
          className={done ? '' : 'primary'}
          onClick={() => update((s) => ({ ...s, completed: toggle(s.completed, c.id) }), doneEvent(campaign, c.id))}
        >
          {done ? 'Mark as not done' : '✓ Mark as done'}
        </button>
        {st.status === 'locked' && (
          <button
            onClick={() =>
              update((s) => ({ ...s, manualUnlocks: [...s.manualUnlocks, c.id] }), { kind: 'unlocked', scenario: c.id, manual: true })
            }
          >
            Unlock
          </button>
        )}
        {campaign.manualUnlocks.includes(c.id) && !st.unlockedBy.length && !c.initial && (
          <button className="ghost" onClick={() => update((s) => ({ ...s, manualUnlocks: s.manualUnlocks.filter((x) => x !== c.id) }))}>
            Lock again
          </button>
        )}
        {c.playable && (st.status === 'available' || st.status === 'needs' || done) && (
          <button onClick={() => onPlay(c.id)}>Play ▶</button>
        )}
      </div>

      {st.missing.length > 0 && !done && (
        <div className="relation">
          <h3>Requirements</h3>
          <ul className="needs">
            {st.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {c.initial && <p className="muted small">Available from the start of the campaign.</p>}
      {links('Unlocked by', unlockers)}
      {c.unlockedBySections.length > 0 && (
        <div className="relation">
          <h3>Also unlocked by</h3>
          <ul>
            {c.unlockedBySections.map((s) => (
              <li key={s.section} className="muted">
                Section {s.section}
                {campaign.showSpoilers || !hidden ? ` (${s.name.replace(/%[^%]+%/g, '').trim()})` : ''}
              </li>
            ))}
          </ul>
          {st.status === 'locked' && <p className="muted small">Tap Unlock when you read one of these sections.</p>}
        </div>
      )}
      {!hidden && links('Unlocks', c.unlocks)}
      {!hidden && links('Links to', c.links.filter((id) => !c.unlocks.includes(id)), 'Can be played right after this one.')}
      {!hidden && links('Completing it blocks', c.blocks)}
      {links('Blocked by', blockers, blockers.length ? 'Completing any of these makes this scenario unavailable.' : undefined)}
    </section>
  );
}

function CampaignSummary(props: {
  statuses: Map<string, ScenarioStatus>;
  campaign: CampaignState;
  update: (fn: (c: CampaignState) => CampaignState, event?: LogEvent) => void;
  onCampaigns: () => void;
}) {
  const { statuses, campaign, update, onCampaigns } = props;
  const counts = new Map<Status, number>();
  for (const [id, st] of statuses) {
    if (idx.byId.get(id)?.group === 'solo') continue;
    counts.set(st.status, (counts.get(st.status) ?? 0) + 1);
  }
  const owned = (key: string) => campaign.owned.includes(key);
  const toggleOwned = (key: string) => update((c) => ({ ...c, owned: toggle(c.owned, key) }));

  return (
    <>
      <section className="card">
        <h2>{campaign.name || 'Campaign'}</h2>
        <div className="counts">
          {(['completed', 'available', 'needs', 'locked', 'blocked'] as Status[]).map((s) => (
            <div key={s} className={`count ${s}`}>
              <strong>{counts.get(s) ?? 0}</strong>
              <span>{STATUS_LABEL[s]}</span>
            </div>
          ))}
        </div>
        <p className="muted small-print">Tap a scenario to see how it connects. Tick the box to mark it done.</p>
        <button onClick={onCampaigns}>New / switch campaign</button>
      </section>

      <section className="card">
        <h2>Outpost &amp; stickers</h2>
        <p className="muted small-print">Some scenarios need a building or a campaign sticker.</p>
        <div className="toggles">
          {requirements.buildings.map((b) => (
            <label key={b} className="check">
              <input type="checkbox" checked={owned(ownedKey('building', b))} onChange={() => toggleOwned(ownedKey('building', b))} />
              {b}
            </label>
          ))}
          {requirements.stickers.map((s) => (
            <label key={s} className="check">
              <input type="checkbox" checked={owned(ownedKey('sticker', s))} onChange={() => toggleOwned(ownedKey('sticker', s))} />
              {prettySticker(s)}
            </label>
          ))}
        </div>
      </section>

      <section className="card">
        <label className="check">
          <input type="checkbox" checked={campaign.showSpoilers} onChange={() => update((c) => ({ ...c, showSpoilers: !c.showSpoilers }))} />
          Show names of locked scenarios (spoilers)
        </label>
        <button
          className="ghost"
          onClick={() => {
            if (confirm('Clear all campaign progress, the log and the reminders? The party roster is kept.'))
              update((c) => ({ ...c, completed: [], manualUnlocks: [], owned: [], log: [], notes: [] }));
          }}
        >
          Reset campaign progress
        </button>
      </section>
    </>
  );
}
