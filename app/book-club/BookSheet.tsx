'use client';
// The full details panel for one book: cover, summary, store, who
// recommends it, the member's own shelf, and the owner controls.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { genreLabel, LIMITS_TEXT, recommendedByText, SHELVES } from '../lib/bookClub';
import type { AuthorView, BookRow, ShelfKind } from '../lib/bookClub';
import { PromoKit } from './PromoKit';

interface Rec { username: string; reason: string | null }

export function BookSheet({
  book, author, meId, isAdmin, recommended, shelf, startRecommend,
  onClose, onBuy, onRecommend, onUnrecommend, onShelf, onShare, onReport, onAuthor, onEdit, onToggleHidden, onDelete,
}: {
  book: BookRow;
  author: AuthorView;
  meId: string;
  isAdmin: boolean;
  recommended: boolean;
  shelf: ShelfKind | null;
  startRecommend: boolean;
  onClose: () => void;
  onBuy: () => void;
  onRecommend: (reason: string) => Promise<void>;
  onUnrecommend: () => Promise<void>;
  onShelf: (kind: ShelfKind | null) => void;
  onShare: () => void;
  onReport: () => void;
  onAuthor: () => void;
  onEdit: () => void;
  onToggleHidden: () => void;
  onDelete: () => void;
}) {
  const isOwn = book.user_id === meId;
  const [recs, setRecs] = useState<Rec[] | null>(null);
  const [asking, setAsking] = useState(startRecommend && !recommended && !isOwn);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [friendRecs, setFriendRecs] = useState<string[]>([]);
  const [promo, setPromo] = useState(false);

  // Which of my Top Friends recommend this book.
  useEffect(() => {
    if (isOwn) return;
    let off = false;
    (async () => {
      try {
        const { data: tf } = await supabase
          .from('top_friends')
          .select('friend_id')
          .eq('owner_id', meId)
          .eq('status', 'approved')
          .limit(6);
        const friendIds = (tf ?? []).map((r: { friend_id: string }) => r.friend_id);
        if (friendIds.length === 0) { if (!off) setFriendRecs([]); return; }
        const { data: rr } = await supabase
          .from('book_recommendations')
          .select('user_id')
          .eq('book_id', book.id)
          .in('user_id', friendIds);
        const hit = (rr ?? []).map((r: { user_id: string }) => r.user_id);
        if (hit.length === 0) { if (!off) setFriendRecs([]); return; }
        const { data: profs } = await supabase.from('profiles_directory').select('user_id, username').in('user_id', hit);
        if (!off) setFriendRecs((profs ?? []).map((p: { username: string }) => p.username));
      } catch {
        if (!off) setFriendRecs([]);
      }
    })();
    return () => { off = true; };
  }, [book.id, book.recommend_count, meId, isOwn]);

  useEffect(() => {
    let off = false;
    (async () => {
      const { data } = await supabase
        .from('book_recommendations')
        .select('user_id, reason, created_at')
        .eq('book_id', book.id)
        .order('created_at', { ascending: false })
        .limit(6);
      const rows = (data ?? []) as Array<{ user_id: string; reason: string | null }>;
      const ids = rows.map((r) => r.user_id);
      const names = new Map<string, string>();
      if (ids.length > 0) {
        const { data: profs } = await supabase.from('profiles_directory').select('user_id, username').in('user_id', ids);
        (profs ?? []).forEach((p: { user_id: string; username: string }) => names.set(p.user_id, p.username));
      }
      if (!off) setRecs(rows.map((r) => ({ username: names.get(r.user_id) ?? 'member', reason: r.reason })));
    })();
    return () => { off = true; };
  }, [book.id, book.recommend_count]);

  async function submitRecommend() {
    if (busy) return;
    setBusy(true);
    try {
      await onRecommend(reason);
      setAsking(false);
      setReason('');
    } finally {
      setBusy(false);
    }
  }

  async function removeRecommend() {
    if (busy) return;
    setBusy(true);
    try { await onUnrecommend(); } finally { setBusy(false); }
  }

  const names = (recs ?? []).map((r) => r.username);
  const withReasons = (recs ?? []).filter((r) => r.reason && r.reason.trim());

  if (promo && isOwn) {
    return <PromoKit book={book} authorName={author.name} onShare={onShare} onBack={() => setPromo(false)} />;
  }

  return (
    <div>
      <div className="bc-sheet-top">
        <div className="bc-wrap" style={{ flex: 1 }}>
          <span className="bc-tag">{genreLabel(book.genre)}</span>
          {book.is_affiliate && <span className="bc-tag">Affiliate link</span>}
          {book.status !== 'published' && <span className="bc-tag">{book.status === 'review' ? 'Held for review' : 'Hidden'}</span>}
        </div>
        <button type="button" className="bc-iconbtn" onClick={onClose} aria-label="Close book details">
          <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>×</span>
        </button>
      </div>

      <div className="bc-sh">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="bc-cover-lg" src={book.cover_url} alt={`Cover of ${book.title}`} />
        <div style={{ minWidth: 0 }}>
          <h2>{book.title}</h2>
          <button type="button" className="bc-link bc-by" onClick={onAuthor}>by {author.name}</button>
          <div className="bc-src">
            {recommendedByText(names, book.recommend_count) || 'Be the first to recommend this book'}
          </div>
          {friendRecs.length > 0 && (
            <div className="bc-src" style={{ color: 'var(--bc-gold, #e0c196)', fontWeight: 700 }}>
              {friendRecs.length === 1 ? 'Recommended by your Top Friend ' : 'Recommended by your Top Friends '}
              {friendRecs.map((n, i) => (
                <span key={n}>{i > 0 ? (i === friendRecs.length - 1 ? ' and ' : ', ') : ''}<Link href={`/profile/${n}`}>@{n}</Link></span>
              ))}
            </div>
          )}
          {book.reading_count > 0 && <div className="bc-src">{book.reading_count} reading now</div>}
        </div>
      </div>

      <p className="bc-bio">{book.summary}</p>

      <div className="bc-dl"><span>Price</span><span>{book.price_text ?? 'See the store'}</span></div>
      <div className="bc-dl"><span>Sold at</span><span>{book.store_name}</span></div>

      <div className="bc-wrap" style={{ marginTop: 14 }}>
        <button type="button" className="bc-btn p" onClick={onBuy}>Buy at {book.store_name}</button>
        <button type="button" className="bc-btn" onClick={onShare}>Share link</button>
      </div>
      <div className="bc-note">
        Buy opens {book.store_name} in a new window. You pay the seller directly. Mitype does not handle the payment.
      </div>

      {!isOwn && (
        <>
          <div className="bc-lab">Recommend</div>
          {recommended ? (
            <button type="button" className="bc-btn on" style={{ width: '100%' }} onClick={removeRecommend} aria-pressed="true" disabled={busy}>
              You recommend this. Tap to undo.
            </button>
          ) : asking ? (
            <div>
              <label className="bc-label" htmlFor="bc-reason" style={{ marginTop: 0 }}>Why do you recommend it? (optional)</label>
              <textarea
                id="bc-reason"
                className="bc-textarea"
                style={{ minHeight: 76 }}
                maxLength={LIMITS_TEXT.reason}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="A line or two for other members"
              />
              <div className="bc-help">{reason.length} of {LIMITS_TEXT.reason}</div>
              <div className="bc-wrap" style={{ marginTop: 8 }}>
                <button type="button" className="bc-btn p" onClick={submitRecommend} disabled={busy}>Recommend this book</button>
                <button type="button" className="bc-btn" onClick={() => setAsking(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <button type="button" className="bc-btn" style={{ width: '100%' }} onClick={() => setAsking(true)}>Recommend this book</button>
          )}

          <div className="bc-lab">Your shelf</div>
          <div className="bc-wrap">
            {SHELVES.map((s) => (
              <button
                key={s.key}
                type="button"
                className={`bc-btn${shelf === s.key ? ' on' : ''}`}
                aria-pressed={shelf === s.key}
                onClick={() => onShelf(shelf === s.key ? null : s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="bc-help">Shelves show on your profile so friends can see what you read.</div>
        </>
      )}

      {withReasons.length > 0 && (
        <>
          <div className="bc-lab">What members say</div>
          {withReasons.map((r, i) => (
            <div key={`${r.username}-${i}`} className="bc-rec">
              <Link href={`/profile/${r.username}`}>@{r.username}</Link> {r.reason}
            </div>
          ))}
        </>
      )}

      {(isOwn || isAdmin) && (
        <>
          <div className="bc-lab">{isOwn ? 'Your book' : 'Admin'}</div>
          <div className="bc-wrap">
            {isOwn && <button type="button" className="bc-btn p" onClick={() => setPromo(true)}>Promote this book</button>}
            {isOwn && <button type="button" className="bc-btn" onClick={onEdit}>Edit book</button>}
            {isOwn && book.status !== 'review' && (
              <button type="button" className="bc-btn" onClick={onToggleHidden}>
                {book.status === 'hidden' ? 'Show in the room' : 'Hide from the room'}
              </button>
            )}
            <button type="button" className="bc-btn danger" onClick={onDelete}>Delete book</button>
          </div>
          {isOwn && <div style={{ marginTop: 8 }}><Link className="bc-un" href="/book-club/mine">See views and clicks</Link></div>}
        </>
      )}

      {!isOwn && (
        <div style={{ marginTop: 10 }}>
          <button type="button" className="bc-link bc-by" style={{ color: '#a8dce8' }} onClick={onReport}>Report this book</button>
        </div>
      )}
    </div>
  );
}
