import { useMemo, useState } from 'react';
import {
  campaignIndex,
  classHealth,
  isHidden,
  newId,
  newNote,
  recommendedLevel,
  scenarioStatus,
  type CampaignState,
  type PartyMember,
} from '../game/campaign';
import { data, scenarioLabel } from '../game/data';
import { imageUrl } from '../game/images';
import { classOf, memberToCharacter } from '../game/party';
import { NotesEditor } from './NotesEditor';
import type { NewCharacter } from '../game/state';

const MAX_CHARACTERS = 4;
const DIFFICULTIES = [
  { value: -1, label: 'Easy (−1)' },
  { value: 0, label: 'Normal' },
  { value: 1, label: 'Hard (+1)' },
  { value: 2, label: 'Very hard (+2)' },
];

interface Props {
  campaign: CampaignState;
  updateCampaign: (fn: (c: CampaignState) => CampaignState) => void;
  /** Scenario to preselect (from the campaign view's Play button). */
  preset?: string;
  /** Shown above the form, e.g. what the last completed scenario unlocked. */
  notice?: string;
  onStart: (scenario: string, level: number, characters: NewCharacter[]) => void;
}


export function ClassIcon({ classId }: { classId?: string }) {
  const cls = classId ? classOf(classId) : undefined;
  return cls?.icon ? <img className="class-icon" src={imageUrl(`characters/${cls.icon}`)} alt="" /> : null;
}

/** Before a scenario: who is playing, which scenario, at what level. */
export function SetupScreen({ campaign, updateCampaign, preset, notice, onStart }: Props) {
  const members = campaign.members;
  const [selected, setSelected] = useState<Set<string>>(() => new Set(members.slice(0, MAX_CHARACTERS).map((m) => m.id)));
  const [difficulty, setDifficulty] = useState(0);
  const [scenario, setScenario] = useState(preset ?? '');

  const playing = members.filter((m) => selected.has(m.id));
  const level = recommendedLevel(
    playing.map((m) => m.level),
    difficulty,
  );
  const avg = playing.length ? playing.reduce((n, m) => n + m.level, 0) / playing.length : 0;

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_CHARACTERS) next.add(id);
      return next;
    });

  const updateMember = (id: string, patch: Partial<PartyMember>) =>
    updateCampaign((c) => ({ ...c, members: c.members.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));

  const canStart = !!scenario && playing.length > 0;

  return (
    <main className="setup-screen">
      <div className="setup-columns">
        <section className="card">
          <header>
            <h2>Party</h2>
            <span className="muted small">Tick who is playing (up to {MAX_CHARACTERS})</span>
          </header>
          {members.length === 0 && <p className="muted">Add your party's characters to get started.</p>}
          <ul className="roster">
            {members.map((m) => (
              <li key={m.id} className={selected.has(m.id) ? 'on' : ''}>
                <label className="roster-pick">
                  <input
                    type="checkbox"
                    checked={selected.has(m.id)}
                    disabled={!selected.has(m.id) && selected.size >= MAX_CHARACTERS}
                    onChange={() => toggle(m.id)}
                  />
                  <ClassIcon classId={m.classId} />
                  <span>
                    <strong>{m.name}</strong>
                    <span className="muted small"> {classOf(m.classId)?.displayName ?? m.classId}</span>
                  </span>
                </label>
                <label className="muted small">
                  Lvl
                  <select value={m.level} onChange={(e) => updateMember(m.id, { level: Number(e.target.value) })}>
                    {Array.from({ length: 9 }, (_, i) => (
                      <option key={i + 1}>{i + 1}</option>
                    ))}
                  </select>
                </label>
                <span className="muted small hp-note">♥ {classHealth(data, m.classId, m.level) ?? '?'}</span>
                <button
                  className="ghost small"
                  title="Remove from the party"
                  onClick={() => {
                    if (!confirm(`Remove ${m.name} from the party (retired, left the group…)?`)) return;
                    updateCampaign((c) => ({ ...c, members: c.members.filter((x) => x.id !== m.id) }));
                    setSelected((s) => new Set([...s].filter((x) => x !== m.id)));
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <AddMemberForm
            onAdd={(m) => {
              updateCampaign((c) => ({ ...c, members: [...c.members, m] }));
              if (selected.size < MAX_CHARACTERS) setSelected((s) => new Set([...s, m.id]));
            }}
          />
        </section>

        <section className="card">
          <header>
            <h2>Scenario</h2>
          </header>
          {notice && <p className="notice">{notice}</p>}
          <ScenarioSelect campaign={campaign} value={scenario} onChange={setScenario} />

          <div className="row wrap level-row">
            <label>
              Difficulty
              <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))}>
                {DIFFICULTIES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <span>
              Scenario level <strong>{level}</strong>
              {playing.length > 0 && <span className="muted small"> (party average {avg.toFixed(1).replace(/\.0$/, '')})</span>}
            </span>
          </div>
          <div className="setup-reminders">
            <h3>Reminders {campaign.notes.length > 0 && <span className="muted small">(shown when the scenario starts)</span>}</h3>
            <NotesEditor
              notes={campaign.notes}
              onAdd={(text) => updateCampaign((c) => ({ ...c, notes: [...c.notes, newNote(text)] }))}
              onRemove={(id) => updateCampaign((c) => ({ ...c, notes: c.notes.filter((n) => n.id !== id) }))}
            />
          </div>
          <p className="muted small">
            {playing.length} {playing.length === 1 ? 'character' : 'characters'}: {playing.map((m) => m.name).join(', ') || '—'}
          </p>

          <button
            className="primary big start"
            disabled={!canStart}
            onClick={() => onStart(scenario, level, playing.map(memberToCharacter))}
          >
            Start scenario
          </button>
          {!canStart && (
            <p className="muted small">{!scenario ? 'Choose a scenario.' : 'Tick at least one party member.'}</p>
          )}
        </section>
      </div>
      <p className="muted small-print credits">
        Data and images: Gloomhaven Secretariat ({data.source.license}), commit {data.source.commit.slice(0, 7)}. Frosthaven and all game
        art © Cephalofair Games.
      </p>
    </main>
  );
}

/** Name, class and level for a new party member (or a guest). */
export function AddMemberForm({ onAdd, submitLabel = 'Add to party' }: { onAdd: (m: PartyMember) => void; submitLabel?: string }) {
  const [name, setName] = useState('');
  const [classId, setClassId] = useState(data.characters[0]?.name ?? '');
  const [level, setLevel] = useState(1);
  return (
    <form
      className="row wrap add-member"
      onSubmit={(e) => {
        e.preventDefault();
        const cls = classOf(classId);
        onAdd({ id: newId(), name: name.trim() || cls?.displayName || 'Character', classId, level });
        setName('');
      }}
    >
      <input placeholder="Character name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Character name" />
      <ClassSelect value={classId} onChange={setClassId} />
      <label className="muted small">
        Lvl
        <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
          {Array.from({ length: 9 }, (_, i) => (
            <option key={i + 1}>{i + 1}</option>
          ))}
        </select>
      </label>
      <button type="submit">{submitLabel}</button>
    </form>
  );
}

export function ClassSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const starting = data.characters.filter((c) => !c.spoiler);
  const unlockable = data.characters.filter((c) => c.spoiler);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Class">
      <optgroup label="Starting classes">
        {starting.map((c) => (
          <option key={c.name} value={c.name}>
            {c.displayName}
          </option>
        ))}
      </optgroup>
      <optgroup label="Unlockable classes">
        {unlockable.map((c) => (
          <option key={c.name} value={c.name}>
            {c.displayName}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

/** Playable scenarios grouped by campaign status; locked names stay hidden unless spoilers are on. */
function ScenarioSelect({ campaign, value, onChange }: { campaign: CampaignState; value: string; onChange: (v: string) => void }) {
  const groups = useMemo(() => {
    const idx = campaignIndex(data);
    const out = { available: [] as Option[], solo: [] as Option[], completed: [] as Option[], other: [] as Option[] };
    for (const s of data.scenarios) {
      const c = idx.byId.get(s.id);
      const st = c ? scenarioStatus(c, campaign, idx) : undefined;
      const label = st && isHidden(st, campaign) ? `#${s.index} (locked)` : scenarioLabel(s);
      const option = { id: s.id, label };
      if (s.group === 'solo') out.solo.push(option);
      else if (st?.status === 'completed') out.completed.push(option);
      else if (!st || st.status === 'available') out.available.push(option);
      else out.other.push({ ...option, label: `${label} · ${st.status === 'needs' ? 'needs more' : st.status}` });
    }
    return out;
  }, [campaign]);

  return (
    <select className="scenario-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Scenario">
      <option value="">Choose a scenario…</option>
      <Group label="Available" options={groups.available} />
      <Group label="Completed (play again)" options={groups.completed} />
      <Group label="Solo scenarios" options={groups.solo} />
      <Group label="Not available yet" options={groups.other} />
    </select>
  );
}

interface Option {
  id: string;
  label: string;
}

function Group({ label, options }: { label: string; options: Option[] }) {
  if (options.length === 0) return null;
  return (
    <optgroup label={label}>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </optgroup>
  );
}
