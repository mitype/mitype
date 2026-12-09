'use client';
// BookShelf: books a member wrote, plus what they are reading, want to
// read and have finished, shown on their profile. Each cover opens that
// book in the Book Club. Hidden until the Book Club is live, and hidden
// when there is nothing to show.

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { BOOK_CLUB_LIVE } from '../lib/momentsFlags';
import { SHELVES, bookPath } from '../lib/bookClub';
import type { ShelfKind } from '../lib/bookClub';

interface Item { id: string; title: string; cover_url: string }
type Groups = { wrote: Item[] } & Record<ShelfKind, Item[]>;

const MAX = 12;

export function BookShelf({ profileUserId }: { profileUserId: string }) {
  const [groups, setGroups] = useState<Groups | null>(null);

  useEffect(() => {
    if (!BOOK_CLUB_LIVE) return;
    let cancelled = false;
    (async () => {
      try {
        const [{ data: wrote, error: e1 }, { data: shelfRows, error: e2 }] = await Promise.all([
          supabase.from('books').select('id, title, cover_url').eq('user_id', profileUserId)
            .eq('status', 'published').order('created_at', { ascending: false }).limit(MAX),
          supabase.from('book_shelves').select('book_id, shelf').eq('user_id', profileUserId)
            .order('updated_at', { ascending: false }).limit(60),
        ]);
        if (e1 || e2) { if (!cancelled) setGroups(null); return; }
        const ids = (shelfRows ?? []).map((r: { book_id: string }) => r.book_id);
        const byId = new Map<string, Item>();
        if (ids.length > 0) {
          const { data: shelfBooks } = await supabase.from('books').select('id, title, cover_url')
            .in('id', ids).eq('status', 'published');
          (shelfBooks ?? []).forEach((b: Item) => byId.set(b.id, b));
        }
        const out: Groups = { wrote: (wrote ?? []) as Item[], reading: [], want: [], finished: [] };
        (shelfRows ?? []).forEach((r: { book_id: string; shelf: ShelfKind }) => {
          const b = byId.get(r.book_id);
          if (b && out[r.shelf] && out[r.shelf].length < MAX) out[r.shelf].push(b);
        });
        if (!cancelled) setGroups(out);
      } catch {
        if (!cancelled) setGroups(null);
      }
    })();
    return () => { cancelled = true; };
  }, [profileUserId]);

  if (!BOOK_CLUB_LIVE || !groups) return null;
  const rows: Array<{ label: string; items: Item[] }> = [
    { label: 'Books they wrote', items: groups.wrote },
    ...SHELVES.map((s) => ({ label: s.label, items: groups[s.key] })),
  ].filter((r) => r.items.length > 0);
  if (rows.length === 0) return null;

  const wrote = groups.wrote;
  const count = wrote.length;

  return (
    <section aria-label="Book Club shelf" style={{ margin: '24px 0' }}>
      <h2 style={{ fontSize: 12, fontWeight: 800, color: 'var(--brand-personal)', textTransform: 'uppercase', letterSpacing: '1.4px', marginBottom: 12 }}>
        Book Club
      </h2>
      {count > 0 && (
        <a
          href={bookPath(wrote[0].id)}
          aria-label={`See ${count === 1 ? wrote[0].title : `their ${count} books`} in the Book Club`}
          style={{
            display: 'flex', alignItems: 'center', gap: 14, padding: 14, marginBottom: 18, borderRadius: 18,
            textDecoration: 'none', color: 'inherit',
            background: 'linear-gradient(135deg, rgba(200,149,108,0.16), rgba(200,149,108,0.06))',
            border: '1px solid rgba(200,149,108,0.4)',
          }}
        >
          <div style={{ position: 'relative', flex: '0 0 auto', width: 54 + Math.min(count - 1, 2) * 14, height: 78 }} aria-hidden="true">
            {wrote.slice(0, 3).map((b, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={b.id} src={b.cover_url} alt="" width={52} height={78} loading="lazy"
                style={{ position: 'absolute', left: i * 14, top: 0, width: 52, height: 78, objectFit: 'cover', borderRadius: 5,
                  boxShadow: '0 2px 8px rgba(0,0,0,.3)', zIndex: 3 - i }} />
            ))}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--brand-personal)', textTransform: 'uppercase', letterSpacing: '1.2px' }}>
              Author in the Book Club
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, margin: '3px 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {count === 1 ? wrote[0].title : `${count} books on the shelf`}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--brand-personal)' }}>See it in the Book Club &rarr;</div>
          </div>
        </a>
      )}
      {rows.map((r) => (
        <div key={r.label} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{r.label}</div>
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }} data-no-swipe-back="true">
            {r.items.map((b) => (
              <a key={b.id} href={bookPath(b.id)} aria-label={`Open ${b.title} in the Book Club`} style={{ flex: '0 0 auto', display: 'block' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.cover_url} alt={`Cover of ${b.title}`} loading="lazy" width={72} height={108}
                  style={{ width: 72, height: 108, objectFit: 'cover', borderRadius: 6, display: 'block', boxShadow: '0 2px 8px rgba(0,0,0,.25)' }} />
              </a>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
