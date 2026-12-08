'use client';
// /book-club/mine: an author's own books with views, clicks, recommendations
// and readers. Edit, hide and delete live on each book's page in the room.

import '../book-club.css';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { hasActiveAccess } from '../../lib/access';
import { BOOK_CLUB_LIVE } from '../../lib/momentsFlags';
import { bookPath } from '../../lib/bookClub';
import type { BookRow } from '../../lib/bookClub';

interface Stat { book_id: string; views: number; clicks: number }

export default function MyBooksPage() {
  const router = useRouter();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [books, setBooks] = useState<BookRow[]>([]);
  const [stats, setStats] = useState<Record<string, Stat>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!user) { router.replace('/login'); return; }
      const [{ data: sub }, { data: me }] = await Promise.all([
        supabase.from('subscriptions').select('status').eq('user_id', user.id).maybeSingle(),
        supabase.from('profiles').select('is_admin').eq('user_id', user.id).maybeSingle(),
      ]);
      if (cancelled) return;
      if (!hasActiveAccess(sub?.status)) { router.replace('/subscription'); return; }
      if (!BOOK_CLUB_LIVE && !me?.is_admin) { router.replace('/dashboard'); return; }
      const [{ data: rows, error }, { data: st }] = await Promise.all([
        supabase.from('books').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.rpc('book_stats'),
      ]);
      if (cancelled) return;
      if (error) { setState('error'); return; }
      const map: Record<string, Stat> = {};
      (st ?? []).forEach((s: Stat) => { map[s.book_id] = { book_id: s.book_id, views: Number(s.views), clicks: Number(s.clicks) }; });
      setBooks((rows ?? []) as BookRow[]);
      setStats(map);
      setState('ready');
    })();
    return () => { cancelled = true; };
  }, [router]);

  return (
    <div className="bc-root" style={{ overflowY: 'auto', padding: '16px 16px 48px' }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <div className="bc-top-l" style={{ marginBottom: 16 }}>
          <a className="bc-iconbtn" href="/book-club" aria-label="Back to the Book Club">
            <span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>&larr;</span>
          </a>
          <h1 className="bc-title">My books</h1>
        </div>
        {state === 'loading' && <p role="status">Loading your books...</p>}
        {state === 'error' && <p role="alert">Your books could not load. Check your connection and try again.</p>}
        {state === 'ready' && books.length === 0 && (
          <p>You have not added a book yet. <a href="/book-club" style={{ textDecoration: 'underline' }}>Open the Book Club</a> and tap Add your book.</p>
        )}
        {state === 'ready' && books.map((b) => {
          const s = stats[b.id];
          return (
            <a key={b.id} href={bookPath(b.id)} style={{ display: 'flex', gap: 12, padding: 12, marginBottom: 10, borderRadius: 14, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.12)', color: 'inherit', textDecoration: 'none' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.cover_url} alt={`Cover of ${b.title}`} width={64} height={96} style={{ width: 64, height: 96, objectFit: 'cover', borderRadius: 6, flex: '0 0 auto' }} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 16, overflowWrap: 'anywhere' }}>{b.title}</div>
                <div style={{ fontSize: 12, opacity: 0.75, margin: '2px 0 8px' }}>
                  {b.status === 'published' ? 'Live in the room' : b.status === 'hidden' ? 'Hidden' : 'Under review'}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                  <span>{s?.views ?? 0} views</span>
                  <span>{s?.clicks ?? 0} store clicks</span>
                  <span>{b.recommend_count} recommended</span>
                  <span>{b.reading_count} reading now</span>
                </div>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}
