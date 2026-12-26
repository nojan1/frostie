import { useState } from 'react';
import type { CampaignState } from '../game/campaign';
import { data, monsterList } from '../game/data';
import { tryEvaluate } from '../game/expression';
import { currentScenario } from '../game/rules';
import type { GameAction, GameState } from '../game/state';
import { monsterTypes } from '../game/stats';
import type { MonsterType } from '../game/types';
import { classOf, memberToCharacter } from '../game/party';
import { AddMemberForm, ClassIcon } from './SetupScreen';

type Tab = 'monster' | 'objective' | 'player';

interface Props {
  state: GameState;
  campaign: CampaignState;
  dispatch: (a: GameAction) => void;
  onClose: () => void;
}

/** During a scenario: add monsters, objectives/NPCs or extra players. */
export function AddMenu({ state, campaign, dispatch, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('monster');
  const [done, setDone] = useState<string>();
  const add = (action: GameAction, message: string) => {
    dispatch(action);
    setDone(message);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <section className="card dialog add-menu" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Add">
        <header>
          <h2>Add</h2>
          <button className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="segmented tabs">
          {(
            [
              ['monster', 'Monster'],
              ['objective', 'Object / NPC'],
              ['player', 'Player'],
            ] as const
          ).map(([t, label]) => (
            <button
              key={t}
              className={tab === t ? 'on' : ''}
              onClick={() => {
                setTab(t);
                setDone(undefined);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'monster' && <MonsterTab state={state} add={add} />}
        {tab === 'objective' && <ObjectiveTab state={state} add={add} />}
        {tab === 'player' && <PlayerTab state={state} campaign={campaign} add={add} />}
        <p className="done-line muted small" aria-live="polite">
          {done ? `✓ ${done}` : ' '}
        </p>
        <button className="primary" onClick={onClose}>
          Done
        </button>
      </section>
    </div>
  );
}

type Add = (action: GameAction, message: string) => void;

function MonsterTab({ state, add }: { state: GameState; add: Add }) {
  const scenario = currentScenario(data, state);
  const inScenario = new Set([...(scenario?.monsters ?? []), ...(scenario?.allies ?? [])]);
  const [monster, setMonster] = useState(() => scenario?.monsters[0] ?? '');
  const m = data.monsters[monster];
  const group = state.groups.find((g) => g.monster === monster);
  const onBoard = group?.standees.length ?? 0;
  const full = !!m && m.count > 0 && onBoard >= m.count;

  return (
    <div className="add-tab">
      <select value={monster} onChange={(e) => setMonster(e.target.value)} aria-label="Monster">
        <option value="">Choose a monster…</option>
        <optgroup label="In this scenario">
          {monsterList
            .filter((x) => inScenario.has(x.name))
            .map((x) => (
              <option key={x.name} value={x.name}>
                {x.displayName}
              </option>
            ))}
        </optgroup>
        <optgroup label="All monsters">
          {monsterList
            .filter((x) => !inScenario.has(x.name))
            .map((x) => (
              <option key={x.name} value={x.name}>
                {x.displayName}
                {x.hidden ? ` (${x.name})` : ''}
              </option>
            ))}
        </optgroup>
      </select>
      {m && (
        <>
          <div className="row">
            {monsterTypes(m).map((t: MonsterType) => (
              <button
                key={t}
                className={`big ${t}`}
                disabled={full}
                onClick={() => add({ type: 'addStandee', monster, standeeType: t }, `${m.displayName} (${t}) added`)}
              >
                + {t}
              </button>
            ))}
          </div>
          <p className="muted small">
            On the board: {onBoard}
            {m.count > 0 ? ` of ${m.count} standees` : ''}
            {full ? ' (all standees in use)' : ''}
          </p>
        </>
      )}
    </div>
  );
}

function ObjectiveTab({ state, add }: { state: GameState; add: Add }) {
  const scenario = currentScenario(data, state);
  const [name, setName] = useState('');
  const [hp, setHp] = useState('5');
  const [initiative, setInitiative] = useState('');
  const [escort, setEscort] = useState(false);
  // One button per distinct scenario objective.
  const presets = [...new Map((scenario?.objectives ?? []).map((o) => [`${o.name}|${o.marker ?? ''}`, o])).values()];

  return (
    <div className="add-tab">
      {presets.length > 0 && (
        <>
          <p className="muted small">From this scenario:</p>
          <div className="row wrap">
            {presets.map((o) => {
              const maxHp = Math.max(1, Math.round(tryEvaluate(String(o.health), { L: state.level, C: state.playerCount }, 1)));
              return (
                <button
                  key={`${o.name}|${o.marker ?? ''}`}
                  onClick={() =>
                    add(
                      { type: 'addObjective', name: o.name, maxHp, initiative: o.initiative, escort: o.escort, marker: o.marker },
                      `${o.name} added`,
                    )
                  }
                >
                  + {o.name}
                  {o.marker ? ` (${o.marker})` : ''} <span className="muted small">♥ {maxHp}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <p className="muted small">Or anything else:</p>
      <form
        className="row wrap"
        onSubmit={(e) => {
          e.preventDefault();
          const label = name.trim() || 'Objective';
          const init = parseInt(initiative, 10);
          add(
            {
              type: 'addObjective',
              name: label,
              maxHp: Math.max(1, parseInt(hp, 10) || 1),
              initiative: Number.isNaN(init) ? undefined : Math.min(99, Math.max(1, init)),
              escort: escort || undefined,
            },
            `${label} added`,
          );
          setName('');
        }}
      >
        <input placeholder="Name (Door, Crate, Prisoner…)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
        <label className="muted small">
          HP
          <input className="narrow" inputMode="numeric" value={hp} onChange={(e) => setHp(e.target.value)} />
        </label>
        <label className="muted small" title="Only for NPCs that take turns">
          Initiative
          <input className="narrow" inputMode="numeric" placeholder="—" value={initiative} onChange={(e) => setInitiative(e.target.value)} />
        </label>
        <label className="muted small">
          <input type="checkbox" checked={escort} onChange={(e) => setEscort(e.target.checked)} /> Escort (ally)
        </label>
        <button type="submit">Add</button>
      </form>
    </div>
  );
}

function PlayerTab({ state, campaign, add }: { state: GameState; campaign: CampaignState; add: Add }) {
  const notPlaying = campaign.members.filter((m) => !state.characters.some((c) => c.memberId === m.id));
  return (
    <div className="add-tab">
      {notPlaying.length > 0 && (
        <>
          <p className="muted small">From the party:</p>
          <div className="row wrap">
            {notPlaying.map((m) => (
              <button key={m.id} onClick={() => add({ type: 'addCharacter', ...memberToCharacter(m) }, `${m.name} joined`)}>
                <ClassIcon classId={m.classId} /> {m.name} <span className="muted small">{classOf(m.classId)?.displayName} · lvl {m.level}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <p className="muted small">A guest (only for this scenario, not added to the party):</p>
      <AddMemberForm
        submitLabel="Add guest"
        onAdd={(m) =>
          add(
            { type: 'addCharacter', ...memberToCharacter(m), memberId: undefined },
            `${m.name} joined as a guest`,
          )
        }
      />
      <p className="muted small">The scenario level and monster counts stay as they were set at the start.</p>
    </div>
  );
}
