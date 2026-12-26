import { useState } from 'react';
import type { CampaignState } from '../game/campaign';
import { forgetCampaign, hasContent, knownCampaigns, summarize, type KnownCampaign } from '../sync/campaigns';
import { deleteUnshared, newCampaign, openCampaign, openUnshared, unsharedCampaign, type AppDocs } from '../sync/setup';

interface Props {
  docs: AppDocs;
  campaign: CampaignState;
  onRename: (name: string) => void;
  onClose: () => void;
}

/** Start a new campaign, or switch to another one this device has opened. */
export function CampaignsDialog({ docs, campaign, onRename, onClose }: Props) {
  const [name, setName] = useState('');
  const [currentName, setCurrentName] = useState(campaign.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [others, setOthers] = useState(() => knownCampaigns(localStorage).filter((k) => k.id !== docs.partyId));
  const [unshared, setUnshared] = useState(() => (docs.partyId ? unsharedCampaign() : undefined));
  const uploadsCurrent = !docs.partyId && (hasContent(campaign) || !!docs.game.view.scenario);

  const saveName = () => {
    if (currentName.trim() !== campaign.name) onRename(currentName.trim());
  };

  return (
    <div className="overlay" onClick={onClose}>
      <section className="card dialog campaigns" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Campaigns">
        <header>
          <h2>Campaigns</h2>
          <button className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <h3>This campaign</h3>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            saveName();
          }}
        >
          <input
            aria-label="Campaign name"
            placeholder="Give it a name"
            value={currentName}
            maxLength={60}
            onChange={(e) => setCurrentName(e.target.value)}
            onBlur={saveName}
          />
        </form>
        <p className="muted small">{describe(summarize(campaign))}</p>

        {(others.length > 0 || unshared) && <h3>Switch to</h3>}
        <ul className="campaign-list">
          {others.map((k) => (
            <Row
              key={k.id}
              summary={k}
              onOpen={() => openCampaign(k.id)}
              removeLabel="Forget"
              onRemove={() => {
                if (
                  !confirm(
                    `Remove “${title(k)}” from this device's list? It stays on the server, but you need its link to open it again.`,
                  )
                )
                  return;
                forgetCampaign(localStorage, k.id);
                setOthers((o) => o.filter((x) => x.id !== k.id));
              }}
            />
          ))}
          {unshared && (
            <Row
              summary={summarize(unshared)}
              note="Not shared, only on this device"
              onOpen={openUnshared}
              removeLabel="Delete"
              onRemove={() => {
                if (!confirm('Delete the campaign that is only on this device? This cannot be undone.')) return;
                deleteUnshared();
                setUnshared(undefined);
              }}
            />
          )}
        </ul>

        <h3>New campaign</h3>
        <p className="muted small">
          Starts from scratch with an empty party. This campaign is kept, and you can switch back to it here.
          {uploadsCurrent && ' It is only on this device now, so it is first saved to the server behind its own secret link.'}
        </p>
        {error && <p className="error">Could not start a new campaign: {error}. Nothing was changed.</p>}
        <form
          className="row"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(undefined);
            try {
              await newCampaign(docs, name.trim());
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <input
            aria-label="New campaign name"
            placeholder="Name (optional)"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Starting…' : 'Start new campaign'}
          </button>
        </form>
        <p className="muted small">Other players join it with its own link, under Shared at the top right.</p>
      </section>
    </div>
  );
}

type Summary = Omit<KnownCampaign, 'id'>;

const title = (k: Summary) => k.name || 'Unnamed campaign';
const describe = (k: Summary) => `${k.members.join(', ') || 'No characters'} · ${k.completed} completed`;

function Row(props: { summary: Summary; note?: string; onOpen: () => void; removeLabel: string; onRemove: () => void }) {
  const { summary, note, onOpen, removeLabel, onRemove } = props;
  return (
    <li>
      <span>
        <strong>{title(summary)}</strong>
        <span className="muted small">{describe(summary)}</span>
        {note && <span className="muted small">{note}</span>}
      </span>
      <button onClick={onOpen}>Open</button>
      <button className="ghost small" onClick={onRemove}>
        {removeLabel}
      </button>
    </li>
  );
}
