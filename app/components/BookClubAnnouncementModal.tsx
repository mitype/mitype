'use client';
// The Book Club launch announcement, one-time modal.
//
// Rendered by the dashboard the first time a subscriber lands there with
// `profiles.book_club_announced_at IS NULL`. The dashboard is already gated
// to subscribers, so only subscribers ever see this. Any way of closing it
// stamps book_club_announced_at so it never shows again.

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import { liquidGlass } from '../lib/liquidGlass';

interface Props {
  userId: string;
  onDismiss: () => void;
}

export function BookClubAnnouncementModal({ userId, onDismiss }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') handleDismiss();
    }
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function stamp() {
    await supabase
      .from('profiles')
      .update({ book_club_announced_at: new Date().toISOString() })
      .eq('user_id', userId);
  }

  async function handleOpen() {
    setBusy(true);
    await stamp();
    setBusy(false);
    onDismiss();
    router.push('/book-club');
  }

  async function handleDismiss() {
    if (busy) return;
    await stamp();
    onDismiss();
  }

  const text = { color: 'var(--brand-personal-text-mid)', lineHeight: 1.55 } as const;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-club-announce-title"
      onClick={() => handleDismiss()}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(26,18,8,0.55)',
        backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 1000, padding: 20,
        animation: 'mitype-bc-announce-fade 0.18s ease-out',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'linear-gradient(180deg, #fff9f2 0%, var(--brand-personal-bg-peach) 100%)',
          border: '1px solid rgba(200,149,108,0.3)', borderRadius: 24,
          maxWidth: 480, width: '100%', maxHeight: '92vh', overflowY: 'auto',
          padding: '32px 28px 28px', position: 'relative',
          boxShadow: '0 24px 60px rgba(26,18,8,0.35)',
          fontFamily: "'Helvetica Neue', Arial, sans-serif",
        }}
      >
        <button
          type="button"
          onClick={() => handleDismiss()}
          aria-label="Close"
          style={{
            position: 'absolute', top: 14, right: 14, width: 30, height: 30, borderRadius: '50%',
            border: 'none', background: 'rgba(200,149,108,0.12)', color: 'var(--brand-personal-text-mid)',
            fontSize: 18, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            lineHeight: 1, fontFamily: 'inherit', padding: 0,
          }}
        >
          ×
        </button>

        <p style={{ color: 'var(--brand-personal)', fontSize: 11, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1.6px', margin: '0 0 12px' }}>
          New feature
        </p>

        <h2 id="book-club-announce-title" style={{ color: 'var(--brand-text-primary)', fontSize: 22, fontWeight: 900, letterSpacing: '-0.5px', lineHeight: 1.2, margin: '0 0 14px' }}>
          The Book Club is open
        </h2>

        <p style={{ ...text, fontSize: 15, margin: '0 0 14px' }}>
          A reading room made for Mitype members. Books written by members sit on a 3D ring in the middle of a library. Swipe to spin it, and the author of the book in front appears as a hologram with their photo and title.
        </p>

        <p style={{ ...text, fontSize: 14, fontWeight: 800, margin: '0 0 6px' }}>If you are an author</p>
        <ul style={{ ...text, fontSize: 14, margin: '0 0 14px', paddingLeft: 20 }}>
          <li>Tap <strong>Add your book</strong>, then add a cover, title, short summary and the link to where it is sold.</li>
          <li>It can be sold <strong>anywhere</strong>: Amazon, Barnes and Noble, Bookshop.org, Etsy, your own site and more.</li>
          <li>Your book is promoted to every member automatically, with no ads to buy. Your first book sends a notification to every member.</li>
          <li>Tap <strong>Promote this book</strong> for your link and ready-to-paste posts.</li>
          <li>Buy opens your store in a small window. Mitype takes no cut and never handles payment.</li>
          <li>Fill in <strong>About the author</strong> with your photo, title and bio. Only you can edit your books and author page.</li>
          <li>See views and clicks under <strong>My books and stats</strong>.</li>
        </ul>

        <p style={{ ...text, fontSize: 14, fontWeight: 800, margin: '0 0 6px' }}>If you love to read</p>
        <ul style={{ ...text, fontSize: 14, margin: '0 0 14px', paddingLeft: 20 }}>
          <li>Tap a cover or an author name to learn more, and tap <strong>Buy</strong> to open the seller.</li>
          <li><strong>Recommend</strong> books you like and add them to your Reading now, Want to read or Finished shelf. Shelves show on your profile.</li>
          <li>Books recommended by your Top Friends are highlighted, and you can get an alert when they add or recommend one.</li>
          <li>Switch the room between night and day from the Browse menu.</li>
        </ul>

        <p style={{ ...text, fontSize: 14, margin: '0 0 22px' }}>
          Open the menu and tap Book Club any time. The full guide is in the Information Center.
        </p>

        <div style={{ display: 'flex', gap: 10, flexDirection: 'column' }}>
          <button
            type="button" onClick={handleOpen} disabled={busy}
            style={{
              ...liquidGlass({ tone: 'warm' }), padding: '13px 22px', color: 'var(--brand-text-primary)',
              fontSize: 15, fontWeight: 800, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit',
            }}
          >
            {busy ? 'Opening...' : 'Enter the Book Club'}
          </button>
          <button
            type="button" onClick={() => handleDismiss()} disabled={busy}
            style={{
              ...liquidGlass({ tone: 'clear' }), padding: '13px 22px', color: 'var(--brand-personal-text-mid)',
              fontSize: 14, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit',
            }}
          >
            Maybe later
          </button>
        </div>

        <style>{`
          @keyframes mitype-bc-announce-fade { from { opacity: 0; } to { opacity: 1; } }
        `}</style>
      </div>
    </div>
  );
}
