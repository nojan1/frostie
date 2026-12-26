import { useMemo, useState, useSyncExternalStore } from 'react';
import { renderSVG } from 'uqr';
import { createParty, leaveParty, partyUrl, unsharedCampaign, type AppDocs } from '../sync/setup';

const STATUS_TEXT = {
  connecting: 'Connecting…',
  live: 'Live: changes sync to every device',
  offline: 'Offline: changes are saved and will sync when the connection returns',
  missing: 'This party does not exist on the server',
} as const;

export function SyncBadge({ docs, onClick }: { docs: AppDocs; onClick: () => void }) {
  const status = useSyncExternalStore(
    docs.connection?.subscribe ?? (() => () => {}),
    docs.connection?.getStatus ?? (() => undefined),
  );
  return (
    <button className={`ghost sync-badge ${status ?? 'local'}`} onClick={onClick} title={status ? STATUS_TEXT[status] : 'Only on this device'}>
      <span className="sync-dot" />
      {status === 'live' ? 'Shared' : status ? (status === 'missing' ? 'Not found' : 'Offline') : 'Share'}
    </button>
  );
}

export function ShareDialog({ docs, onClose }: { docs: AppDocs; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const status = useSyncExternalStore(
    docs.connection?.subscribe ?? (() => () => {}),
    docs.connection?.getStatus ?? (() => undefined),
  );
  const url = docs.partyId ? partyUrl(docs.partyId) : undefined;
  const qr = useMemo(() => (url ? renderSVG(url, { border: 2 }) : ''), [url]);

  return (
    <div className="overlay" onClick={onClose}>
      <section className="card dialog share" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Share">
        <header>
          <h2>{url ? 'Shared party' : 'Share this game'}</h2>
          <button className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        {!url ? (
          <>
            <p>
              Right now the game and campaign are saved only on this device. Sharing uploads them to the server and gives you a
              link. Every device that opens it sees changes live, and can make changes too.
            </p>
            <p className="muted small">Anyone with the link can view and edit, so only share it with your group.</p>
            {error && <p className="error">Could not create the party: {error}</p>}
            <button
              className="primary big"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(undefined);
                try {
                  await createParty(docs);
                } catch (e) {
                  setError((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Creating…' : 'Create shared party'}
            </button>
          </>
        ) : (
          <>
            <p className={`sync-status ${status}`}>
              <span className="sync-dot" /> {status ? STATUS_TEXT[status] : ''}
            </p>
            <div className="share-body">
              <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR code for the party link" />
              <div className="share-link">
                <p className="muted small">Scan the code or open the link on another device:</p>
                <input readOnly value={url} onFocus={(e) => e.target.select()} />
                <button
                  onClick={async () => {
                    await navigator.clipboard?.writeText(url).catch(() => {});
                    setCopied(true);
                  }}
                >
                  {copied ? 'Copied ✓' : 'Copy link'}
                </button>
                <p className="muted small">Anyone with the link can view and edit. This device rejoins automatically.</p>
              </div>
            </div>
            <button
              className="ghost"
              onClick={() => {
                const replaces = unsharedCampaign() ? ' The copy REPLACES the unshared campaign already on this device.' : '';
                if (confirm(`Leave this party on this device? You keep a local copy; other devices are not affected.${replaces}`))
                  leaveParty(docs);
              }}
            >
              Leave party on this device
            </button>
          </>
        )}
      </section>
    </div>
  );
}
