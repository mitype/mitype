'use client';
// Seven Oaks on screen: little pop-ups ("@name entered the club"), the card
// you see when you tap someone, the Club menu (Friday night, invites, perks,
// the bowling leaders and quiet mode), and the bartender's first visit hello.

import { useEffect, useState } from 'react';
import { EVENT_NAME, EVENT_PARTS, EVENT_WHEN, eventStatus, startsInText } from './clubEvents';
import { PERKS, progressOf, type ClubStats } from './clubPerks';
import {
  hasReminder, inviteText, loadCard, loadFriends, sendInvite, setReminder,
  type Board, type Card, type Friend,
} from './clubData';
import { WISH_LENGTH } from './wishes';

// --- pop-ups ------------------------------------------------------------------------------

export interface Toast {
  key: string;
  text: string;
  action?: { label: string; run: () => void };
  /** Gold for celebrations (perks, wins). */
  tone?: 'gold';
}

export function Toasts({ items, onClose }: { items: Toast[]; onClose: (key: string) => void }) {
  return (
    <div className="so-toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.key} className={`so-toast${t.tone === 'gold' ? ' so-toast-gold' : ''}`}>
          <span>{t.text}</span>
          {t.action && (
            <button type="button" className="so-toast-btn" onClick={() => { t.action?.run(); onClose(t.key); }}>
              {t.action.label}
            </button>
          )}
          <button type="button" className="so-toast-x" aria-label="Dismiss" onClick={() => onClose(t.key)}>×</button>
        </div>
      ))}
    </div>
  );
}

// --- the card you see when you tap someone ---------------------------------------------------

interface CardProps {
  personId: string;
  myId: string;
  /** Their @name from the room, shown while the card loads. */
  label: string;
  muted: boolean;
  onMessage: (userId: string) => void;
  onWave: () => void;
  onInvitePlay: () => void;
  onMute: () => void;
  onBlock: () => Promise<boolean>;
  onReport: (reason: string) => Promise<boolean>;
  onClose: () => void;
}

export function PersonCard({ personId, myId, label, muted, onMessage, onWave, onInvitePlay, onMute, onBlock, onReport, onClose }: CardProps) {
  const [card, setCard] = useState<Card | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'card' | 'report' | 'block'>('card');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let cancelled = false;
    void loadCard(personId, myId).then((c) => {
      if (cancelled) return;
      setCard(c);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [personId, myId]);

  const username = card?.username ?? label.replace(/^@/, '');

  const doBlock = async () => {
    setBusy(true);
    const ok = await onBlock();
    setBusy(false);
    if (!ok) setNote('That did not work. Check your connection and try again.');
  };
  const doReport = async () => {
    if (!reason.trim()) return;
    setBusy(true);
    const ok = await onReport(reason);
    setBusy(false);
    if (!ok) setNote('That did not work. Check your connection and try again.');
  };

  return (
    <div className="so-card" role="dialog" aria-label={`@${username}`}>
      <button type="button" className="so-card-x" aria-label="Close" onClick={onClose}>×</button>
      <div className="so-card-head">
        {card?.avatar
          ? <img className="so-avatar" src={card.avatar} alt="" width={64} height={64} />
          : <div className="so-avatar so-avatar-blank" aria-hidden="true">{username.slice(0, 1).toUpperCase()}</div>}
        <div>
          <div className="so-card-name">@{username}</div>
          {loading && <div className="so-card-sub">Loading their profile</div>}
          {!loading && card?.shared.length ? <div className="so-card-sub">You both: {card.shared.join(', ')}</div> : null}
        </div>
      </div>

      {mode === 'card' && (
        <>
          {card?.bio && <p className="so-card-bio">{card.bio}</p>}
          {card && card.categories.length > 0 && (
            <div className="so-tags">{card.categories.map((c) => <span key={c} className="so-tag">{c}</span>)}</div>
          )}
          <div className="so-card-actions">
            <button type="button" className="so-btn so-btn-main" onClick={() => onMessage(card?.userId ?? personId)}>Message</button>
            <button type="button" className="so-btn" onClick={onWave}>Wave</button>
            <button type="button" className="so-btn" onClick={onInvitePlay}>Invite to play</button>
          </div>
          <div className="so-card-more">
            <a className="so-link" href={`/profile/${encodeURIComponent(username)}`} target="_blank" rel="noopener noreferrer">View full profile</a>
            {!personId.endsWith('~npc') && (
              <>
                <button type="button" className="so-link" onClick={onMute}>{muted ? 'Unmute' : 'Mute'}</button>
                <button type="button" className="so-link" onClick={() => setMode('block')}>Block</button>
                <button type="button" className="so-link so-link-warn" onClick={() => setMode('report')}>Report</button>
              </>
            )}
          </div>
        </>
      )}

      {mode === 'block' && (
        <div className="so-card-confirm">
          <p>Block @{username}? You will not see or hear each other in Seven Oaks, and they cannot message you on Mitype.</p>
          <div className="so-card-actions">
            <button type="button" className="so-btn" onClick={() => setMode('card')} disabled={busy}>Cancel</button>
            <button type="button" className="so-btn so-btn-warn" onClick={() => void doBlock()} disabled={busy}>{busy ? 'Blocking' : 'Block'}</button>
          </div>
        </div>
      )}

      {mode === 'report' && (
        <div className="so-card-confirm">
          <p>Tell us what happened. Our team reviews every report, and @{username} is blocked for you right away.</p>
          <textarea
            className="so-textarea"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={480}
            rows={3}
            placeholder="What did they do?"
            aria-label="What happened"
          />
          <div className="so-card-actions">
            <button type="button" className="so-btn" onClick={() => setMode('card')} disabled={busy}>Cancel</button>
            <button type="button" className="so-btn so-btn-warn" onClick={() => void doReport()} disabled={busy || !reason.trim()}>{busy ? 'Sending' : 'Send report'}</button>
          </div>
        </div>
      )}
      {note && <div className="so-note" role="alert">{note}</div>}
    </div>
  );
}

// --- the Club menu ------------------------------------------------------------------------------

type Section = 'night' | 'invite' | 'perks' | 'leaders';

interface MenuProps {
  myId: string;
  stats: ClubStats | null;
  board: Board;
  quiet: boolean;
  onQuiet: (on: boolean) => void;
  canStartTrivia: boolean;
  onStartTrivia: () => void;
  onGo: (where: 'stage' | 'games' | 'bar' | 'terrace' | 'wish' | 'walk' | 'dock') => void;
  onClose: () => void;
}

export function ClubMenu({ myId, stats, board, quiet, onQuiet, canStartTrivia, onStartTrivia, onGo, onClose }: MenuProps) {
  const [section, setSection] = useState<Section>('night');
  return (
    <div className="so-menu" role="dialog" aria-label="Seven Oaks">
      <div className="so-menu-head">
        <img src="/seven-oaks/mark.svg" alt="" width={28} height={28} />
        <span>Seven Oaks Social Club</span>
        <button type="button" className="so-card-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="so-tabs" role="tablist">
        {([['night', 'Friday night'], ['invite', 'Invite'], ['perks', 'Perks'], ['leaders', 'Leaders']] as Array<[Section, string]>).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={section === k} className="so-tab" onClick={() => setSection(k)}>{label}</button>
        ))}
      </div>
      <div className="so-menu-body">
        {section === 'night' && <NightSection myId={myId} canStartTrivia={canStartTrivia} onStartTrivia={onStartTrivia} onGo={onGo} />}
        {section === 'invite' && <InviteSection myId={myId} />}
        {section === 'perks' && <PerksSection stats={stats} />}
        {section === 'leaders' && <LeadersSection board={board} onGo={onGo} />}
      </div>
      <button type="button" className="so-btn so-outside" onClick={() => onGo('terrace')}>Walk out to the terrace</button>
      <button type="button" className="so-btn so-outside" onClick={() => onGo('wish')}>Go to the wish circle</button>
      <button type="button" className="so-btn so-outside" onClick={() => onGo('walk')}>Go to the garden gate</button>
      <button type="button" className="so-btn so-outside" onClick={() => onGo('dock')}>Walk to the canoes</button>
      <label className="so-quiet">
        <input type="checkbox" checked={quiet} onChange={(e) => onQuiet(e.target.checked)} />
        <span>
          <b>Quiet mode</b>
          <small>Mutes everyone&apos;s voice and hides chat bubbles. You can still talk and chat.</small>
        </span>
      </label>
    </div>
  );
}

function NightSection({ myId, canStartTrivia, onStartTrivia, onGo }: { myId: string; canStartTrivia: boolean; onStartTrivia: () => void; onGo: MenuProps['onGo'] }) {
  const [status] = useState(() => eventStatus(Date.now()));
  const [remind, setRemind] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    let cancelled = false;
    void hasReminder(myId).then((on) => { if (!cancelled) setRemind(on); });
    return () => { cancelled = true; };
  }, [myId]);
  const toggle = async () => {
    setBusy(true);
    const want = !remind;
    const ok = await setReminder(myId, want);
    setBusy(false);
    if (ok) {
      setRemind(want);
      setNote(want ? 'You will get a notification 15 minutes before it starts.' : 'Reminder turned off.');
    } else setNote('That did not work. Check your connection and try again.');
  };
  return (
    <div>
      <div className="so-event-title">{EVENT_NAME}</div>
      <div className="so-event-when">
        {status.live ? 'Happening now!' : `${EVENT_WHEN}. Next one starts ${startsInText(status.startsIn)}.`}
      </div>
      <ul className="so-event-parts">
        {EVENT_PARTS.map((p) => (
          <li key={p.key}>
            <b>{p.title}</b>
            <span>{p.where}{p.key === 'trivia' ? ', 7 PM' : ', from 7:30 PM'}</span>
          </li>
        ))}
      </ul>
      <div className="so-row">
        <button type="button" className="so-btn so-btn-main" onClick={() => void toggle()} disabled={busy || remind === null}>
          {remind ? 'Reminder on' : 'Remind me'}
        </button>
        <button type="button" className="so-btn" onClick={() => onGo('stage')}>Take me to the stage</button>
      </div>
      {note && <div className="so-note">{note}</div>}
      <div className="so-divider" />
      <div className="so-event-title so-small">Trivia any time</div>
      <p className="so-muted">Start a round on the stage and everyone in the club can play. Eight questions, about three minutes.</p>
      <button type="button" className="so-btn" onClick={onStartTrivia} disabled={!canStartTrivia}>
        {canStartTrivia ? 'Start a trivia round' : 'A round is running now'}
      </button>
    </div>
  );
}

function InviteSection({ myId }: { myId: string }) {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [sent, setSent] = useState<Record<string, 'sending' | 'sent' | 'failed'>>({});
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void loadFriends(myId).then((f) => { if (!cancelled) setFriends(f); });
    return () => { cancelled = true; };
  }, [myId]);
  const text = inviteText(typeof window !== 'undefined' ? window.location.origin : '');
  const invite = async (f: Friend) => {
    setSent((s) => ({ ...s, [f.conversationId]: 'sending' }));
    const ok = await sendInvite(myId, f.conversationId, text);
    setSent((s) => ({ ...s, [f.conversationId]: ok ? 'sent' : 'failed' }));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch { /* clipboard blocked */ }
  };
  return (
    <div>
      <p className="so-muted">Send a friend a Mitype message with a link straight to the door.</p>
      {friends === null && <p className="so-muted">Loading your conversations</p>}
      {friends && friends.length === 0 && <p className="so-muted">Start a conversation with someone on Mitype and they will show up here.</p>}
      <ul className="so-list">
        {(friends ?? []).slice(0, 25).map((f) => (
          <li key={f.conversationId}>
            <span>@{f.username}</span>
            <button type="button" className="so-btn so-btn-small" disabled={!!sent[f.conversationId] && sent[f.conversationId] !== 'failed'} onClick={() => void invite(f)}>
              {sent[f.conversationId] === 'sent' ? 'Invited' : sent[f.conversationId] === 'sending' ? 'Sending' : sent[f.conversationId] === 'failed' ? 'Try again' : 'Invite'}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="so-link" onClick={() => void copy()}>{copied ? 'Invite copied' : 'Copy the invite to share anywhere'}</button>
    </div>
  );
}

function PerksSection({ stats }: { stats: ClubStats | null }) {
  if (!stats) return <p className="so-muted">Your perks will show here once Seven Oaks is fully set up.</p>;
  return (
    <div>
      <p className="so-muted">
        {stats.visit_days} day{stats.visit_days === 1 ? '' : 's'} visited · {stats.games} game{stats.games === 1 ? '' : 's'} played · {stats.wins} win{stats.wins === 1 ? '' : 's'}
      </p>
      <ul className="so-perks">
        {PERKS.map((p) => {
          const [have, goal] = progressOf(p, stats);
          const done = have >= goal;
          return (
            <li key={p.id} className={done ? 'so-perk-done' : undefined}>
              <div className="so-perk-top">
                <b>{p.title}</b>
                <span>{done ? 'Unlocked' : `${have} of ${goal}`}</span>
              </div>
              <small>{done ? `${p.what} Choose it in My look.` : `${p.need}. ${p.what}`}</small>
              <div className="so-bar"><i style={{ width: `${(have / goal) * 100}%` }} /></div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LeadersSection({ board, onGo }: { board: Board; onGo: MenuProps['onGo'] }) {
  return (
    <div>
      <div className="so-event-title so-small">Bowling leaders this week</div>
      {board.top.length === 0 && <p className="so-muted">No games yet this week. Bowl a game to take the top spot.</p>}
      <ol className="so-leaders">
        {board.top.map((r, i) => <li key={`${r.username}-${i}`}><span>@{r.username}</span><b>{r.score}</b></li>)}
      </ol>
      <p className="so-muted">
        {board.champion
          ? `Last week's champion: @${board.champion.username} with ${board.champion.score}. Champions wear a gold star.`
          : 'The week ends Friday at 7 PM Pacific. The top score is crowned champion and wears a gold star for a week.'}
      </p>
      <button type="button" className="so-btn" onClick={() => onGo('games')}>Take me to the lanes</button>
    </div>
  );
}

// --- Bunny's drink menu ----------------------------------------------------------------------------

export type DrinkChoice = 'coffee' | 'lemonade' | 'water' | 'oaks';

export const DRINK_MENU: ReadonlyArray<{ id: DrinkChoice; name: string; what: string }> = [
  { id: 'coffee', name: 'Coffee', what: 'Hot, fresh and strong.' },
  { id: 'lemonade', name: 'Lemonade', what: 'Fresh squeezed, nice and cold.' },
  { id: 'water', name: 'Sparkling water', what: 'Bubbles with a wedge of lime.' },
  { id: 'oaks', name: 'Seven Oaks Old Fashioned', what: 'The house drink, glowing gold.' },
];

export function DrinkMenu({ current, holding, houseUnlocked, houseNeed, onPick, onClose }: {
  current: DrinkChoice;
  holding: boolean;
  houseUnlocked: boolean;
  houseNeed: string;
  onPick: (d: DrinkChoice) => void;
  onClose: () => void;
}) {
  return (
    <div className="so-drinks" role="dialog" aria-label="Order a drink">
      <div className="so-drinks-head">
        <span>Bunny&apos;s bar</span>
        <button type="button" className="so-card-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="so-drinks-q">What will we be having to drink today?</div>
      <div className="so-drinks-list">
        {DRINK_MENU.map((d) => {
          const locked = d.id === 'oaks' && !houseUnlocked;
          const mine = holding && current === d.id;
          return (
            <button
              key={d.id}
              type="button"
              className={`so-drink${mine ? ' so-drink-mine' : ''}${locked ? ' so-drink-locked' : ''}${d.id === 'oaks' ? ' so-drink-house' : ''}`}
              disabled={locked || mine}
              onClick={() => onPick(d.id)}
            >
              <b>{d.name}</b>
              <small>{locked ? `Earn it: ${houseNeed}` : mine ? 'In your hand' : d.what}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// --- the host's hello on a first visit ------------------------------------------------------

export function Greeting({ username, onTour, onClose }: { username: string; onTour: () => void; onClose: () => void }) {
  return (
    <div className="so-greet" role="dialog" aria-label="Welcome">
      <img src="/seven-oaks/seal-neon.svg" alt="" width={84} height={84} />
      <div>
        <div className="so-greet-who">Your host, at the door</div>
        <p>Welcome to Seven Oaks, @{username}! Follow the gold lights to find the bar, the stage and the games. Bunny at the bar will fix you a drink, and DJ Neo is on the decks.</p>
        <div className="so-row">
          <button type="button" className="so-btn so-btn-main" onClick={onTour}>Show me around</button>
          <button type="button" className="so-btn" onClick={onClose}>I&apos;ll explore</button>
        </div>
      </div>
    </div>
  );
}

// --- wish lanterns -------------------------------------------------------------------------

/** Write a wish (only you see it) and send a lantern up from the terrace. */
export function WishPanel({ onLight, onClose }: { onLight: (wish: string) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  return (
    <form
      className="so-drinks so-wish"
      role="dialog"
      aria-label="Make a wish"
      onSubmit={(e) => { e.preventDefault(); onLight(text); }}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}
    >
      <div className="so-drinks-head">
        <span>Wish lantern</span>
        <button type="button" className="so-card-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="so-drinks-q">Make a wish</div>
      <input
        className="so-textarea so-wish-text"
        value={text}
        maxLength={WISH_LENGTH}
        onChange={(e) => setText(e.target.value)}
        placeholder="Write it on your lantern"
        aria-label="Your wish"
        autoFocus
      />
      <p className="so-muted">Only you can see what you write. Everyone outside sees your lantern rise.</p>
      <button type="submit" className="so-btn so-btn-main so-wish-go">Light the lantern</button>
    </form>
  );
}
