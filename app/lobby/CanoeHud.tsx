'use client';
// What you see on screen in a canoe: start the ride, how far along you are,
// and at the end whether to go round again or step out.

import { useEffect, useState } from 'react';
import { ASHORE_AFTER, canoes, type CanoeStage } from './canoes';
import { CANOES } from './forestPath';

interface Props {
  stage: CanoeStage;
  /** Which canoe (while it waits at the dock). */
  slot: number;
  /** People sitting in it, you included. */
  aboard: number;
  onStart: () => void;
  onAgain: () => void;
  onLeave: () => void;
  /** Turn round in the seat (true), or back (false). */
  onTurn: (round: boolean) => void;
  onSelfie: () => void;
  /** Everyone in Seven Oaks just now. */
  friends: string[];
  nameOf: (id: string) => string;
  onInvite: (id: string) => void;
}

export function CanoeHud({ stage, slot, aboard, onStart, onAgain, onLeave, onTurn, onSelfie, friends, nameOf, onInvite }: Props) {
  // a slow tick for the progress line and the short waits
  const [now, setNow] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(t);
  }, []);
  const [turned, setTurned] = useState(false);
  const [backAt, setBackAt] = useState<number | null>(null);
  if (stage === 'back' && backAt === null && now > 0) setBackAt(now);
  if (stage !== 'back' && backAt !== null) setBackAt(null);
  const left = backAt === null ? ASHORE_AFTER : Math.max(0, Math.ceil(ASHORE_AFTER - (now - backAt) / 1000));
  useEffect(() => { if (stage === 'back' && left === 0) onLeave(); }, [stage, left, onLeave]);

  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState<ReadonlySet<string>>(() => new Set());
  const wait = Math.ceil(canoes.wait(now));
  const seats = CANOES[slot]?.seats ?? 2;
  const ride = canoes.find(canoes.mine);
  const busy = canoes.blocked(slot, now);
  const out = canoes.allOut(slot);
  const turn = <button type="button" className="lb-action" onClick={() => { setTurned(!turned); onTurn(!turned); }}>{turned ? 'Face forward' : 'Turn around'}</button>;

  const camera = <button type="button" className="lb-action" onClick={onSelfie}>Selfie</button>;

  if (stage === 'riding') {
    const k = ride ? canoes.progress(ride, now) : 0;
    return (
      <div className="so-canoe so-canoe-quiet" role="status" aria-label="Canoe ride">
        <span className="so-canoe-line" aria-hidden="true"><i style={{ transform: `scaleX(${k.toFixed(3)})` }} /></span>
        <div className="so-canoe-row">{camera}{turn}</div>
      </div>
    );
  }
  if (stage === 'back') {
    return (
      <div className="so-canoe" role="dialog" aria-label="Back at the dock">
        <div className="so-canoe-title">Back at the dock</div>
        <div className="so-canoe-row">
          <button type="button" className="lb-action lb-action-game" onClick={onAgain} disabled={wait > 0 || busy}>{busy ? 'Another canoe is landing' : wait > 0 ? `Ride again in ${wait}` : 'Ride again'}</button>
        </div>
        <div className="so-canoe-row">
          {camera}
          <button type="button" className="lb-action" onClick={onLeave}>Exit</button>
        </div>
      </div>
    );
  }
  if (asking) {
    return (
      <div className="so-canoe" role="dialog" aria-label="Invite a friend">
        <div className="so-canoe-title">Invite a friend</div>
        <div className="so-canoe-note">{friends.length ? 'They come straight to your canoe when they say yes.' : 'Nobody else is in Seven Oaks right now. Message a friend to come over and join you.'}</div>
        {friends.length > 0 && (
          <ul className="so-canoe-list">
            {friends.map((id) => (
              <li key={id}><span>{nameOf(id)}</span><button type="button" className="lb-action" disabled={asked.has(id)} onClick={() => { onInvite(id); setAsked(new Set([...asked, id])); }}>{asked.has(id) ? 'Invited' : 'Invite'}</button></li>
            ))}
          </ul>
        )}
        <div className="so-canoe-row"><button type="button" className="lb-action" onClick={() => { setAsking(false); setAsked(new Set()); }}>Back</button></div>
      </div>
    );
  }
  return (
    <div className="so-canoe" role="dialog" aria-label="Canoe">
      <div className="so-canoe-title">{aboard === 1 ? `Just you so far, room for ${seats}` : `${aboard} of ${seats} aboard`}</div>
      <div className="so-canoe-note">Only the people in this canoe can hear you. Whoever is in front can turn around, so you ride face to face.</div>
      <div className="so-canoe-row">
        <button type="button" className="lb-action lb-action-game" onClick={onStart} disabled={wait > 0 || busy || out}>{out ? 'Waiting for a canoe to come home' : busy ? 'Another canoe is landing' : wait > 0 ? `Leaving in ${wait}` : 'Start the ride'}</button>
        <button type="button" className="lb-action" onClick={onLeave}>Step out</button>
      </div>
      <div className="so-canoe-row">{turn}{camera}</div>
      {aboard < seats && <div className="so-canoe-row"><button type="button" className="lb-action" onClick={() => setAsking(true)}>Invite a friend</button></div>}
    </div>
  );
}
