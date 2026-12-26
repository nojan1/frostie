import { useState } from 'react';
import { data, scenarioLabel } from '../game/data';

interface Props {
  scenarioId: string;
  onComplete: (note: string) => void;
  onAbandon: (note: string) => void;
  onClose: () => void;
}

/** The only way out of a running scenario: complete it (counts for the campaign) or abandon it. */
export function EndScenarioDialog({ scenarioId, onComplete, onAbandon, onClose }: Props) {
  const scenario = data.scenarios.find((s) => s.id === scenarioId);
  const [note, setNote] = useState('');
  return (
    <div className="overlay" onClick={onClose}>
      <section className="card dialog end-scenario" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="End scenario">
        <header>
          <h2>End {scenario ? scenarioLabel(scenario) : 'scenario'}</h2>
          <button className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <label className="end-note">
          <span className="muted small">Reminder for the next scenario (optional)</span>
          <textarea
            rows={2}
            placeholder="e.g. Start the next scenario with Wound"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <button className="primary big" onClick={() => onComplete(note)}>
          ✓ Scenario completed
        </button>
        <p className="muted small">Marks it as done in the campaign, which unlocks the scenarios that follow.</p>
        <button
          className="big danger"
          onClick={() => {
            if (confirm('Abandon this scenario? The game is reset and nothing is marked as done.')) onAbandon(note);
          }}
        >
          Abandon scenario
        </button>
        <p className="muted small">Lost, or stopping without finishing. You can play it again later.</p>
      </section>
    </div>
  );
}
