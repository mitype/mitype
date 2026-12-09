'use client';
// The author promotion kit: one place with the share link and ready-to-paste
// captions, plus a plain list of what Mitype already does for the book.

import Link from 'next/link';
import { toast } from '../lib/toast';
import { bookShareUrl, promoCaptions } from '../lib/bookClub';
import type { BookRow } from '../lib/bookClub';

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error('Could not copy. Try again.');
  }
}

export function PromoKit({ book, authorName, onShare, onBack }: {
  book: BookRow;
  authorName: string;
  onShare: () => void;
  onBack: () => void;
}) {
  const url = bookShareUrl(book.id, typeof window === 'undefined' ? 'https://www.mitypeapp.com' : window.location.origin);
  const captions = promoCaptions(book, url, authorName);
  const toAll = book.announce_all === true;

  return (
    <div>
      <div className="bc-sheet-top">
        <h2>Promote {book.title}</h2>
        <button type="button" className="bc-iconbtn" onClick={onBack} aria-label="Back">
          <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>×</span>
        </button>
      </div>

      <div className="bc-lab" style={{ marginTop: 0 }}>Mitype already promotes it for you</div>
      <p className="bc-bio" style={{ marginTop: 4 }}>
        Your book sits on the ring in front of every member. {toAll
          ? 'When you added it, every member got a notification.'
          : 'When you added it, the members you are in approved messaging with got a notification.'} Members can also add it to their shelves, which show on their profiles, and recommend it to friends.
      </p>

      <div className="bc-lab">Step 1. Your link</div>
      <div className="bc-dl" style={{ wordBreak: 'break-all' }}><span>{url}</span></div>
      <div className="bc-wrap" style={{ marginTop: 8 }}>
        <button type="button" className="bc-btn p" onClick={() => void copy(url, 'Link copied.')}>Copy link</button>
        <button type="button" className="bc-btn" onClick={onShare}>Share</button>
      </div>

      <div className="bc-lab">Step 2. Paste a ready-made post</div>
      {captions.map((c) => (
        <div key={c.key} className="bc-note" style={{ marginTop: 8 }}>
          <strong style={{ color: '#e8faff' }}>{c.label}</strong>
          <div style={{ margin: '6px 0', whiteSpace: 'pre-wrap', color: '#e8faff' }}>{c.text}</div>
          <div className="bc-help" style={{ marginTop: 0 }}>{c.where}</div>
          <button type="button" className="bc-btn" style={{ marginTop: 8 }} onClick={() => void copy(c.text, 'Copied. Paste it where you want it.')}>
            Copy
          </button>
        </div>
      ))}

      <div className="bc-lab">Step 3. Post it</div>
      <div className="bc-wrap">
        <Link className="bc-btn p" href="/currents">Open The Current</Link>
        <Link className="bc-btn" href="/messages">Open messages</Link>
      </div>
      <div className="bc-help">Posting on The Current shows your book to the wider community. Messages reach the people you talk with.</div>

      <div style={{ marginTop: 14 }}>
        <button type="button" className="bc-btn" style={{ width: '100%' }} onClick={onBack}>Back to the book</button>
      </div>
    </div>
  );
}
