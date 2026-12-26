import {
  campaignIndex,
  isHidden,
  newNote,
  scenarioStatus,
  type CampaignState,
  type LogEntry,
  type LogEvent,
} from '../game/campaign';
import { data } from '../game/data';
import { NotesEditor } from './NotesEditor';

const idx = campaignIndex(data);

interface Props {
  campaign: CampaignState;
  update: (fn: (c: CampaignState) => CampaignState, event?: LogEvent) => void;
}

const dayKey = (iso: string) => new Date(iso).toDateString();
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** Campaign history (newest first) and reminders for the next scenario. */
export function LogView({ campaign, update }: Props) {
  const name = (id: string) => {
    const c = idx.byId.get(id);
    if (!c) return `#${id}`;
    const hidden = isHidden(scenarioStatus(c, campaign, idx), campaign);
    return `${c.group === 'solo' ? 'Solo ' : '#'}${c.index} ${hidden ? '???' : c.name}`;
  };

  const entries = [...campaign.log].reverse();
  const days: { key: string; label: string; entries: LogEntry[] }[] = [];
  for (const e of entries) {
    const key = dayKey(e.at);
    if (days.at(-1)?.key !== key) days.push({ key, label: dayLabel(e.at), entries: [] });
    days.at(-1)!.entries.push(e);
  }
  const played = campaign.log.filter((e) => e.kind === 'started').length;
  const won = campaign.log.filter((e) => e.kind === 'completed' && !e.manual).length;
  const lost = campaign.log.filter((e) => e.kind === 'abandoned').length;

  return (
    <main>
      <div className="turns log">
        <h2 className="log-title">Campaign log</h2>
        {days.length === 0 && (
          <p className="muted empty">
            Nothing yet. Scenarios you start, complete or abandon are recorded here, with what they unlocked.
          </p>
        )}
        {days.map((d) => (
          <section key={d.key}>
            <h3 className="divider">{d.label}</h3>
            <ul className="log-entries">
              {d.entries.map((e) => (
                <Entry
                  key={e.id}
                  entry={e}
                  name={name}
                  onDelete={() => {
                    if (confirm('Delete this log entry? This only removes it from the log; campaign progress is unchanged.'))
                      update((c) => ({ ...c, log: c.log.filter((x) => x.id !== e.id) }));
                  }}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <aside>
        <section className="card">
          <h2>Reminders for the next scenario</h2>
          <p className="muted small-print">Shown on the setup screen and when the next scenario starts.</p>
          <NotesEditor
            notes={campaign.notes}
            onAdd={(text) => update((c) => ({ ...c, notes: [...c.notes, newNote(text)] }))}
            onRemove={(id) => update((c) => ({ ...c, notes: c.notes.filter((n) => n.id !== id) }))}
          />
        </section>
        <section className="card">
          <h2>Played</h2>
          <div className="counts three">
            <div className="count">
              <strong>{played}</strong>
              <span>Started</span>
            </div>
            <div className="count completed">
              <strong>{won}</strong>
              <span>Completed</span>
            </div>
            <div className="count blocked">
              <strong>{lost}</strong>
              <span>Abandoned</span>
            </div>
          </div>
        </section>
      </aside>
    </main>
  );
}

function Entry({ entry: e, name, onDelete }: { entry: LogEntry; name: (id: string) => string; onDelete: () => void }) {
  const scenario = e.scenario ? name(e.scenario) : '';
  let icon = '•';
  let text: string;
  switch (e.kind) {
    case 'started':
      icon = '▶';
      text = `Started ${scenario}`;
      break;
    case 'completed':
      icon = '✓';
      text = e.manual ? `Marked ${scenario} as done` : `Completed ${scenario}`;
      break;
    case 'abandoned':
      icon = '✗';
      text = `Abandoned ${scenario}`;
      break;
    case 'undone':
      icon = '↺';
      text = `Marked ${scenario} as not done`;
      break;
    case 'unlocked':
      icon = '🔓';
      text = e.scenario ? `Unlocked ${scenario} by hand` : 'Campaign change';
      break;
  }
  const details = [
    e.level !== undefined && `level ${e.level}`,
    e.rounds !== undefined && `round ${e.rounds}`,
    e.characters?.length && e.characters.join(', '),
  ].filter(Boolean);
  // A hand unlock lists the scenario itself; don't repeat it.
  const unlocked = (e.unlocked ?? []).filter((id) => !(e.kind === 'unlocked' && id === e.scenario));

  return (
    <li className={`log-entry ${e.kind}`}>
      <span className="log-icon" aria-hidden>
        {icon}
      </span>
      <div className="log-body">
        <div>
          <strong>{text}</strong>
          {details.length > 0 && <span className="muted small"> · {details.join(' · ')}</span>}
        </div>
        {unlocked.length > 0 && <div className="log-unlocked">Unlocked: {unlocked.map(name).join(', ')}</div>}
        {e.blocked?.length ? <div className="log-blocked">Blocked: {e.blocked.map(name).join(', ')}</div> : null}
        {e.notes?.length ? <div className="muted small">Reminders: {e.notes.join(' · ')}</div> : null}
      </div>
      <span className="muted small log-time">{timeLabel(e.at)}</span>
      <button className="ghost small log-delete" title="Delete log entry" aria-label="Delete log entry" onClick={onDelete}>
        ✕
      </button>
    </li>
  );
}
