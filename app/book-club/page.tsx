'use client';
// /book-club: The Book Club.
//
// A reading room for members. Books from Mitype authors sit on a 3D ring in
// the middle of a wooden atrium: swipe or drag to spin it, one book at a
// time. The author of the book in front appears as a small hologram above
// one of the ottomans, and moves to the other ottoman when the author
// changes. Tap a cover, title, summary or author name for the full story.
// Buy opens the seller's own store in a small window, so Mitype never
// handles payment.
//
// Access: active or trialing members only (enforced here and by RLS).
// While BOOK_CLUB_LIVE is false only admins can open this page.

import './book-club.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import { hasActiveAccess } from '../lib/access';
import { BOOK_CLUB_LIVE } from '../lib/momentsFlags';
import { toast } from '../lib/toast';
import { checkRateLimit, LIMITS, rateLimitMessage } from '../lib/rateLimit';
import {
  bookShareUrl, buildAuthorView, filterBooks, GENRES, hologramSides, orderBooks, BOOK_ID_RE,
} from '../lib/bookClub';
import type { AuthorRow, AuthorView, BookRow, Member, ShelfKind } from '../lib/bookClub';
import { ATRIUM_PLACEHOLDER, ATRIUM_PHONE_PLACEHOLDER } from './atriumPlaceholder';
import { ATRIUM_PLACEHOLDER_DAY, ATRIUM_PHONE_PLACEHOLDER_DAY } from './atriumPlaceholderDay';
import { BookCardBody } from './BookCard';
import { BookSheet } from './BookSheet';
import { AuthorSheet } from './AuthorSheet';
import { BookForm } from './BookForm';
import { Sheet } from './Sheet';

type SheetState =
  | null
  | { kind: 'book'; id: string; recommend?: boolean }
  | { kind: 'author'; userId: string; edit?: boolean }
  | { kind: 'menu' }
  | { kind: 'form'; mode: 'new' | 'edit'; id?: string };

const STEP = 60;            // degrees between cards on the ring
const DRAG_PER_BOOK = 150;  // pixels of drag that move one book
const EDGE_GUARD = 24;      // px at the screen edge left to the phone's back gesture
const MIN_CARDS = 6;        // blank cards pad the ring so it is always a full circle
const PAGE = 1000;
const RATIO = 1920 / 1080;        // width over height of the desktop room photo
const PHONE_RATIO = 1080 / 1350;  // width over height of the phone room photo

const mod = (n: number, m: number) => ((n % m) + m) % m;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

async function fire(p: PromiseLike<unknown>): Promise<void> {
  try { await p; } catch { /* best effort only */ }
}

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === '42P01' || err.code === 'PGRST205' || /does not exist|schema cache/i.test(err.message ?? '');
}

export default function BookClubPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<'' | 'missing' | 'failed'>('');
  const [meId, setMeId] = useState('');
  const [meAvatar, setMeAvatar] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [books, setBooks] = useState<BookRow[]>([]);
  const [members, setMembers] = useState<Record<string, Member>>({});
  const [authorRows, setAuthorRows] = useState<Record<string, AuthorRow>>({});
  const [myRecs, setMyRecs] = useState<Set<string>>(new Set());
  const [friendPicks, setFriendPicks] = useState<Set<string>>(new Set());
  const [shelves, setShelves] = useState<Record<string, ShelfKind>>({});
  const [genre, setGenre] = useState('all');
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [formRun, setFormRun] = useState(0);
  const [vw, setVw] = useState(390);
  const [vh, setVh] = useState(800);
  const [ringH, setRingH] = useState(0);
  const [bgLoaded, setBgLoaded] = useState(false);
  const [day, setDay] = useState(false);
  const [shown, setShown] = useState<[string | null, string | null]>([null, null]);

  const ringRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, pos: 0, moved: 0, t: 0, active: false, pointerId: -1 });
  const lastWheel = useRef(0);
  const viewed = useRef<Set<string>>(new Set());

  // ---- load -------------------------------------------------------------------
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
      const admin = !!me?.is_admin;
      if (!hasActiveAccess(sub?.status)) { router.replace('/subscription'); return; }
      if (!BOOK_CLUB_LIVE && !admin) { router.replace('/dashboard'); return; }
      setMeId(user.id);
      setIsAdmin(admin);

      const list: BookRow[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data: rows, error } = await supabase
          .from('books')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, from + PAGE - 1);
        if (cancelled) return;
        if (error) { setLoadError(isMissingTable(error) ? 'missing' : 'failed'); setReady(true); return; }
        list.push(...((rows ?? []) as BookRow[]));
        if (!rows || rows.length < PAGE) break;
      }

      const ids = [...new Set([user.id, ...list.map((b) => b.user_id)])];
      const memberMap: Record<string, Member> = {};
      const authorMap: Record<string, AuthorRow> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const [{ data: profs }, { data: auths }] = await Promise.all([
          supabase.from('profiles_directory').select('user_id, username, avatar_url').in('user_id', chunk),
          supabase.from('author_profiles').select('*').in('user_id', chunk),
        ]);
        (profs ?? []).forEach((p: Member) => { memberMap[p.user_id] = { user_id: p.user_id, username: p.username, avatar_url: p.avatar_url ?? null }; });
        (auths ?? []).forEach((a: AuthorRow) => { authorMap[a.user_id] = a; });
      }

      const [{ data: recs }, { data: shelfRows }] = await Promise.all([
        supabase.from('book_recommendations').select('book_id').eq('user_id', user.id),
        supabase.from('book_shelves').select('book_id, shelf').eq('user_id', user.id),
      ]);
      if (cancelled) return;

      // Books that one of my Top Friends recommends get a small highlight.
      const picks = new Set<string>();
      try {
        const { data: tf } = await supabase.from('top_friends').select('friend_id')
          .eq('owner_id', user.id).eq('status', 'approved').limit(6);
        const friendIds = (tf ?? []).map((r: { friend_id: string }) => r.friend_id);
        if (friendIds.length > 0) {
          const { data: fr } = await supabase.from('book_recommendations').select('book_id').in('user_id', friendIds).limit(500);
          (fr ?? []).forEach((r: { book_id: string }) => picks.add(r.book_id));
        }
      } catch { /* the highlight is optional */ }
      if (cancelled) return;

      const shelfMap: Record<string, ShelfKind> = {};
      (shelfRows ?? []).forEach((r: { book_id: string; shelf: ShelfKind }) => { shelfMap[r.book_id] = r.shelf; });
      setBooks(list);
      setMembers(memberMap);
      setAuthorRows(authorMap);
      setMyRecs(new Set((recs ?? []).map((r: { book_id: string }) => r.book_id)));
      setShelves(shelfMap);
      setFriendPicks(picks);
      setMeAvatar(memberMap[user.id]?.avatar_url ?? null);
      // Links like /book-club?book=ID or ?author=name open that page directly.
      const qs = new URLSearchParams(window.location.search);
      const bookId = qs.get('book');
      const authorName = qs.get('author');
      if (bookId && BOOK_ID_RE.test(bookId)) {
        const idx = orderBooks(list.filter((b) => b.status === 'published')).findIndex((b) => b.id === bookId.toLowerCase());
        if (idx >= 0) {
          setPos(idx);
          setSheet({ kind: 'book', id: bookId.toLowerCase() });
        } else toast.info('That book is not on the shelf anymore.');
      } else if (authorName) {
        const m = Object.values(memberMap).find((x) => x.username.toLowerCase() === authorName.toLowerCase());
        if (m) setSheet({ kind: 'author', userId: m.user_id });
      }
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [router]);

  // While the room is open, any page colour outside it matches the floor, so
  // nothing contrasting can show under the toolbar or home bar.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const before = [html.style.backgroundColor, body.style.backgroundColor];
    const floor = day ? '#aa6c43' : '#632e15';
    html.style.backgroundColor = floor;
    body.style.backgroundColor = floor;
    body.style.backgroundImage = 'none';
    return () => {
      html.style.backgroundColor = before[0];
      body.style.backgroundColor = before[1];
      body.style.backgroundImage = '';
    };
  }, [day]);

  // Remember the day or night choice on this device.
  useEffect(() => {
    try {
      if (window.localStorage.getItem('mitype-book-club-room') === 'day') {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setDay(true);
        setBgLoaded(false);
      }
    } catch { /* storage can be blocked, the room just opens at night */ }
  }, []);

  function chooseRoom(next: boolean) {
    setDay(next);
    setBgLoaded(false);
    try { window.localStorage.setItem('mitype-book-club-room', next ? 'day' : 'night'); } catch { /* ignore */ }
  }

  // ---- size -------------------------------------------------------------------
  useEffect(() => {
    const onResize = () => {
      setVw(window.innerWidth);
      setVh(Math.max(window.innerHeight, window.visualViewport?.height ?? 0));
    };
    onResize();
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    const el = ringRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setRingH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  // ---- people -----------------------------------------------------------------
  const authorOf = useCallback((userId: string): AuthorView => (
    buildAuthorView(members[userId], authorRows[userId], userId)
  ), [members, authorRows]);

  // ---- the deck ---------------------------------------------------------------
  const ordered = useMemo(() => orderBooks(books.filter((b) => b.status === 'published')), [books]);
  const list = useMemo(
    () => filterBooks(ordered, genre, query, (id) => authorOf(id).name),
    [ordered, genre, query, authorOf],
  );
  const items = useMemo<Array<BookRow | null>>(() => {
    const blanks = Math.max(1, MIN_CARDS - list.length);
    return [...list, ...Array.from({ length: blanks }, () => null)];
  }, [list]);
  const len = items.length;
  const current = mod(Math.round(pos), len);
  const sides = useMemo(() => hologramSides(list.map((b) => b.user_id)), [list]);
  const focusIdx = list.length === 0 ? -1 : Math.min(current, list.length - 1);
  const activeBook = focusIdx >= 0 ? list[focusIdx] : null;
  const activeAuthorId = activeBook?.user_id ?? null;
  const activeSide = focusIdx >= 0 ? sides[focusIdx] : 0;
  const filtersOn = genre !== 'all' || query.trim() !== '';

  // The hologram on each ottoman keeps showing its author while it fades out.
  if (activeAuthorId && shown[activeSide] !== activeAuthorId) {
    const next: [string | null, string | null] = [shown[0], shown[1]];
    next[activeSide] = activeAuthorId;
    setShown(next);
  }

  // ---- geometry ---------------------------------------------------------------
  const narrow = vw / Math.max(vh, 1) < 1.2;
  // On a phone the cards stay small (half the screen at most) so the library
  // shows around and behind them.
  const cardH = narrow
    ? clamp(Math.min((ringH > 0 ? ringH : vh * 0.6) - 12, vh * 0.42), 340, 430)
    : clamp(Math.round(vh * 0.72), 430, 540);
  const cardW = Math.min(Math.round(cardH * 0.66), narrow ? vw - 56 : 9999);
  const radius = Math.round(cardW / 2 / Math.tan((STEP / 2) * (Math.PI / 180)));
  // Each screen shape has its own room photo that covers the whole screen:
  // a wide one for desktop and a tall one for phones, so nothing is cut off
  // and the floor always reaches the bottom edge.
  const ratio = narrow ? PHONE_RATIO : RATIO;
  const stageW = Math.max(vw, (vh + 48) * ratio); // a little extra so no edge ever shows
  const stageH = stageW / ratio;
  // On a phone the photo simply fills its container with CSS (object-fit),
  // so it can never stop short of the screen edge, whatever the browser reports.
  const stageStyle: React.CSSProperties = narrow
    ? {}
    : { width: stageW, height: stageH, left: (vw - stageW) / 2, top: (vh - stageH) * 0.6 };

  // ---- moving the ring ----------------------------------------------------------
  const go = useCallback((target: number) => setPos(target), []);

  function onDown(e: React.PointerEvent) {
    if (sheet) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.clientX < EDGE_GUARD || e.clientX > window.innerWidth - EDGE_GUARD) return;
    drag.current = { x: e.clientX, pos: Math.round(pos), moved: 0, t: Date.now(), active: true, pointerId: e.pointerId };
    setDragging(false);

    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d.active || ev.pointerId !== d.pointerId) return;
      const dx = ev.clientX - d.x;
      d.moved = Math.max(d.moved, Math.abs(dx));
      if (d.moved > 8) setDragging(true);
      setPos(d.pos + clamp(-dx / DRAG_PER_BOOK, -1, 1));
    };
    const end = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d.active || ev.pointerId !== d.pointerId) return;
      d.active = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setDragging(false);
      if (ev.type === 'pointercancel') { go(d.pos); return; }
      const dx = ev.clientX - d.x;
      if (d.moved < 8) {
        // A tap on the books beside the middle one brings that book forward.
        const mid = window.innerWidth / 2;
        if (ev.clientX < mid - cardW / 2) go(d.pos - 1);
        else if (ev.clientX > mid + cardW / 2) go(d.pos + 1);
        else go(d.pos);
        return;
      }
      // One swipe moves exactly one book: a drag past a third of a book,
      // or a quick flick, goes to the next one; a short slow drag snaps back.
      const elapsed = Math.max(1, Date.now() - d.t);
      const flick = Math.abs(dx) > 24 && Math.abs(dx) / elapsed > 0.35;
      const far = Math.abs(dx) > DRAG_PER_BOOK / 3;
      go(d.pos + (flick || far ? (dx < 0 ? 1 : -1) : 0));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  // After a drag, the click that follows must not open a book.
  function onClickCapture(e: React.MouseEvent) {
    if (drag.current.moved > 8) {
      e.preventDefault();
      e.stopPropagation();
      drag.current.moved = 0;
    }
  }

  function onWheel(e: React.WheelEvent) {
    if (sheet) return;
    if (Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    const now = Date.now();
    if (now - lastWheel.current < 450) return;
    lastWheel.current = now;
    go(Math.round(pos) + (e.deltaX > 0 ? 1 : -1));
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (sheet) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(input|textarea|select)$/i.test(t.tagName)) return;
      if (e.key === 'ArrowRight') setPos((p) => Math.round(p) + 1);
      if (e.key === 'ArrowLeft') setPos((p) => Math.round(p) - 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  // ---- views for the author's stats ---------------------------------------------
  useEffect(() => {
    if (!activeBook || !meId || activeBook.user_id === meId || viewed.current.has(activeBook.id)) return;
    const id = activeBook.id;
    const timer = window.setTimeout(() => {
      viewed.current.add(id);
      void fire(supabase.from('book_events').insert({ book_id: id, user_id: meId, kind: 'view' }));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [activeBook, meId]);

  // ---- actions -----------------------------------------------------------------
  function closeSheet() { setSheet(null); }

  // Every time the form opens it starts fresh, so a second book never inherits the first one's text.
  function openForm(mode: 'new' | 'edit', id?: string) {
    setFormRun((n) => n + 1);
    setSheet({ kind: 'form', mode, id });
  }

  function openBook(id: string, recommend = false) { setSheet({ kind: 'book', id, recommend }); }
  function openAuthor(userId: string) { setSheet({ kind: 'author', userId }); }

  function buy(b: BookRow) {
    if (b.user_id !== meId) {
      void fire(supabase.from('book_events').insert({ book_id: b.id, user_id: meId, kind: 'click' }));
    }
    // A small window to the seller's own store, so members stay on Mitype.
    const w = window.open(b.store_url, 'mitype-store', 'popup=yes,width=520,height=780');
    if (w) {
      try { w.opener = null; } catch { /* some browsers block this, harmless */ }
      w.focus();
    } else {
      window.open(b.store_url, '_blank', 'noopener,noreferrer');
    }
  }

  async function recommend(book: BookRow, reason: string) {
    if (!(await checkRateLimit(LIMITS.BOOK_RECOMMEND))) { toast.error(rateLimitMessage(LIMITS.BOOK_RECOMMEND)); return; }
    const text = reason.trim();
    const { error } = await supabase
      .from('book_recommendations')
      .insert({ book_id: book.id, user_id: meId, reason: text ? text.slice(0, 140) : null });
    if (error && error.code !== '23505') { toast.error('Could not save your recommendation. Try again.'); return; }
    if (!error) {
      setBooks((bs) => bs.map((b) => (b.id === book.id ? { ...b, recommend_count: b.recommend_count + 1 } : b)));
    }
    setMyRecs((s) => new Set(s).add(book.id));
    toast.success('Thanks. Your recommendation is in.');
  }

  async function unrecommend(book: BookRow) {
    const { error } = await supabase.from('book_recommendations').delete().eq('book_id', book.id).eq('user_id', meId);
    if (error) { toast.error('Could not undo that. Try again.'); return; }
    setBooks((bs) => bs.map((b) => (b.id === book.id ? { ...b, recommend_count: Math.max(0, b.recommend_count - 1) } : b)));
    setMyRecs((s) => { const n = new Set(s); n.delete(book.id); return n; });
  }

  async function setShelf(book: BookRow, kind: ShelfKind | null) {
    const before = shelves[book.id] ?? null;
    if (before === kind) return;
    const { error } = kind
      ? await supabase.from('book_shelves').upsert(
        { book_id: book.id, user_id: meId, shelf: kind, updated_at: new Date().toISOString() },
        { onConflict: 'book_id,user_id' },
      )
      : await supabase.from('book_shelves').delete().eq('book_id', book.id).eq('user_id', meId);
    if (error) { toast.error('Could not update your shelf. Try again.'); return; }
    setShelves((s) => {
      const n = { ...s };
      if (kind) n[book.id] = kind; else delete n[book.id];
      return n;
    });
    const delta = (kind === 'reading' ? 1 : 0) - (before === 'reading' ? 1 : 0);
    if (delta !== 0) {
      setBooks((bs) => bs.map((b) => (b.id === book.id ? { ...b, reading_count: Math.max(0, b.reading_count + delta) } : b)));
    }
    toast.success(kind ? 'Added to your shelf.' : 'Removed from your shelf.');
  }

  async function share(book: BookRow) {
    const url = bookShareUrl(book.id, window.location.origin);
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: book.title, text: `${book.title} on the Mitype Book Club`, url });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied. Paste it in a message or The Current.');
    } catch {
      toast.error('Could not copy the link. Try again.');
    }
  }

  async function report(book: BookRow) {
    if (!window.confirm('Report this book for review?')) return;
    if (!(await checkRateLimit(LIMITS.BOOK_REPORT))) { toast.error(rateLimitMessage(LIMITS.BOOK_REPORT)); return; }
    const { error } = await supabase.from('book_reports').insert({ book_id: book.id, reporter_user_id: meId });
    if (error && error.code !== '23505') toast.error('Could not send the report. Try again.');
    else toast.success('Thanks. We will take a look.');
  }

  async function toggleHidden(book: BookRow) {
    const next = book.status === 'hidden' ? 'published' : 'hidden';
    const { error } = await supabase.from('books').update({ status: next }).eq('id', book.id);
    if (error) { toast.error('Could not update the book. Try again.'); return; }
    setBooks((bs) => bs.map((b) => (b.id === book.id ? { ...b, status: next } : b)));
    toast.success(next === 'hidden' ? 'Your book is hidden from the room.' : 'Your book is back in the room.');
    if (next === 'hidden') setSheet(null);
  }

  async function removeBook(book: BookRow) {
    if (!window.confirm('Delete this book? This cannot be undone.')) return;
    const { error } = await supabase.from('books').delete().eq('id', book.id);
    if (error) { toast.error('Could not delete the book. Try again.'); return; }
    await supabase.storage.from('books').remove([book.cover_path]);
    setBooks((bs) => bs.filter((b) => b.id !== book.id));
    setSheet(null);
    toast.success('Book deleted.');
  }

  function onBookSaved(saved: BookRow) {
    setBooks((bs) => (bs.some((b) => b.id === saved.id) ? bs.map((b) => (b.id === saved.id ? saved : b)) : [saved, ...bs]));
    setGenre('all');
    setQuery('');
    const nextOrdered = orderBooks([saved, ...books.filter((b) => b.id !== saved.id)].filter((b) => b.status === 'published'));
    const idx = nextOrdered.findIndex((b) => b.id === saved.id);
    if (idx >= 0) setPos(idx);
    setMembers((m) => (m[meId] ? m : { ...m, [meId]: { user_id: meId, username: 'you', avatar_url: meAvatar } }));
    setSheet(null);
  }

  function onAuthorSaved(row: AuthorRow) {
    setAuthorRows((a) => ({ ...a, [row.user_id]: row }));
  }

  // ---- render -------------------------------------------------------------------
  const holoAuthor = (k: 0 | 1): AuthorView | null => (shown[k] ? authorOf(shown[k] as string) : null);
  const dockAuthor = activeAuthorId ? authorOf(activeAuthorId) : null;

  const cards = useMemo(() => {
    const r = Math.round(pos);
    const half = Math.min(2, Math.floor((len - 1) / 2));
    const out: Array<{ m: number; book: BookRow | null }> = [];
    for (let m = r - half; m <= r + half; m++) out.push({ m, book: items[mod(m, len)] });
    return out;
  }, [items, pos, len]);

  const sheetBook = sheet && sheet.kind === 'book' ? books.find((b) => b.id === sheet.id) ?? null : null;
  const sheetForm = sheet && sheet.kind === 'form' ? sheet : null;
  const editBook = sheetForm?.mode === 'edit' ? books.find((b) => b.id === sheetForm.id) ?? null : null;
  const authorSheetId = sheet && sheet.kind === 'author' ? sheet.userId : null;
  const announce = activeBook
    ? `Book ${focusIdx + 1} of ${list.length}: ${activeBook.title} by ${authorOf(activeBook.user_id).name}`
    : 'No books yet';

  const holoCard = (a: AuthorView, k: number) => {
    return (
      <div className="bc-hc" data-side={k}>
        <div className="bc-ah">
          {a.photoUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img className="bc-ph" src={a.photoUrl} alt={`Profile photo of ${a.name}`} />
            : <div className="bc-ph" role="img" aria-label={`Profile photo of ${a.name}`}>{a.name.replace(/^@/, '').charAt(0).toUpperCase()}</div>}
          <div style={{ minWidth: 0 }}>
            <div className="bc-an">{a.name}</div>
            <div className="bc-at">{a.title}</div>
          </div>
        </div>
        <a className="bc-un" href={`/profile/${a.username}`}>@{a.username} on Mitype</a>
        <button type="button" className="bc-btn bc-about" onClick={() => openAuthor(a.userId)}>About the author</button>
      </div>
    );
  }

  const sheetOpen = sheet !== null;
  const labelFor = sheet?.kind === 'book' ? 'Book details'
    : sheet?.kind === 'author' ? 'Author page'
    : sheet?.kind === 'form' ? (sheet.mode === 'edit' ? 'Edit your book' : 'Add your book')
    : 'Book Club menu';

  return (
    <div className={`bc-root ${narrow ? 'bc-narrow' : 'bc-wide'}${day ? ' bc-day' : ''}`} data-no-swipe-back="true">
      {/* Backdrop: a tiny blurred copy shows at once, the full photo fades in. */}
      <div className="bc-stage" style={stageStyle} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="bc-bg-ph" src={narrow ? (day ? ATRIUM_PHONE_PLACEHOLDER_DAY : ATRIUM_PHONE_PLACEHOLDER) : (day ? ATRIUM_PLACEHOLDER_DAY : ATRIUM_PLACEHOLDER)} alt="" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={`${narrow ? 'phone' : 'desk'}-${day ? 'day' : 'night'}`}
          className={`bc-bg${bgLoaded ? ' loaded' : ''}`}
          src={`/book-club/atrium-${narrow ? 'phone-' : ''}${day ? 'day' : 'night'}-v3.jpg`}
          alt=""
          decoding="async"
          onLoad={() => setBgLoaded(true)}
          ref={(el) => { if (el && el.complete && el.naturalWidth > 0 && !bgLoaded) setBgLoaded(true); }}
        />
        <div className="bc-shade" />
        {!narrow && ([0, 1] as const).map((k) => {
          const a = holoAuthor(k);
          const style = k === 0 ? { left: '25.4%', top: '78%' } : { left: '76.1%', top: '79%' };
          return (
            <div key={k} className={`bc-holo${activeAuthorId && activeSide === k && a ? ' on' : ''}`} style={style} aria-hidden={!(activeAuthorId && activeSide === k)}>
              {a && holoCard(a, k)}
            </div>
          );
        })}
      </div>

      <header className="bc-top">
        <div className="bc-top-l">
          <button type="button" className="bc-iconbtn" onClick={() => router.push('/dashboard')} aria-label="Leave the Book Club">
            <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>×</span>
          </button>
          <h1 className="bc-title">The Book Club</h1>
        </div>
        <div className="bc-top-r">
          <button type="button" className={`bc-chipbtn${filtersOn ? ' on' : ''}`} onClick={() => setSheet({ kind: 'menu' })} aria-haspopup="dialog">
            {filtersOn ? 'Filtered' : 'Browse'}
          </button>
          {!narrow && (
            <button type="button" className="bc-chipbtn" onClick={() => chooseRoom(!day)} aria-pressed={day}>
              {day ? 'Night room' : 'Day room'}
            </button>
          )}
          {narrow ? (
            <button type="button" className="bc-iconbtn" onClick={() => openForm('new')} aria-label="Add your book">
              <span aria-hidden="true" style={{ fontSize: 24, lineHeight: 1 }}>+</span>
            </button>
          ) : (
            <button type="button" className="bc-chipbtn p" onClick={() => openForm('new')}>Add your book</button>
          )}
        </div>
      </header>

      {narrow && (
        <div className="bc-dock" aria-live="polite">
          {dockAuthor && holoCard(dockAuthor, 0)}
        </div>
      )}

      {!ready ? (
        <div className="bc-empty" role="status">Opening the Book Club...</div>
      ) : loadError ? (
        <div className="bc-empty" role="alert">
          {loadError === 'missing'
            ? (isAdmin ? 'The Book Club tables are missing. Run supabase-book-club.sql in Supabase, then reload.' : 'The Book Club is almost ready. Please check back soon.')
            : 'The Book Club could not load. Check your connection and try again.'}
        </div>
      ) : (
        <>
          <div
            ref={ringRef}
            className={`bc-ring${dragging ? ' drag' : ''}`}
            style={!narrow ? { height: cardH } : undefined}
            role="region"
            aria-roledescription="carousel"
            aria-label="Books"
            onPointerDown={onDown}
            onClickCapture={onClickCapture}
            onWheel={onWheel}
          >
            <div className="bc-spin" style={{ width: cardW, height: cardH, transform: `translateZ(${-radius}px)` }}>
              {cards.map(({ m, book }) => {
                const rel = m - pos;
                const isFront = Math.abs(rel) < 0.5;
                return (
                  <div
                    key={m}
                    className={`bc-card${book ? '' : ' bc-add'}`}
                    style={{ transform: `rotateY(${rel * STEP}deg) translateZ(${radius}px)` }}
                    inert={!isFront}
                    aria-hidden={!isFront}
                  >
                    {book ? (
                      <BookCardBody
                        book={book}
                        authorName={authorOf(book.user_id).name}
                        isOwn={book.user_id === meId}
                        recommended={myRecs.has(book.id)}
                        eager={Math.abs(rel) <= 2}
                        friendPick={friendPicks.has(book.id) && book.user_id !== meId}
                        onOpenBook={() => openBook(book.id)}
                        onOpenAuthor={() => openAuthor(book.user_id)}
                        onBuy={() => buy(book)}
                        onSecondary={() => {
                          if (book.user_id === meId) openBook(book.id);
                          else if (myRecs.has(book.id)) void unrecommend(book);
                          else openBook(book.id, true);
                        }}
                      />
                    ) : (
                      <>
                        <div className="bc-plus" aria-hidden="true">+</div>
                        <p style={{ fontSize: 17, fontWeight: 700 }}>Add your book</p>
                        <p style={{ fontSize: 13, color: 'var(--bc-mut)', lineHeight: 1.4 }}>
                          {list.length === 0 && !filtersOn ? 'Be the first author on the shelf.' : 'Share the book you wrote with every member.'}
                        </p>
                        <button type="button" className="bc-btn p" style={{ flex: 'none', width: '100%' }} onClick={() => openForm('new')}>
                          Add your book
                        </button>
                      </>
                    )}
                    <div className="bc-dim" style={{ opacity: Math.min(Math.abs(rel), 1) * 0.3 }} />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bc-nav" role="navigation" aria-label="Browse books">
            <button type="button" className="bc-arr" onClick={() => go(Math.round(pos) - 1)} aria-label="Previous book">&larr;</button>
            <div className="bc-count" aria-hidden="true">
              {activeBook && current < list.length ? `${current + 1} of ${list.length}` : 'Add yours'}
            </div>
            <button type="button" className="bc-arr" onClick={() => go(Math.round(pos) + 1)} aria-label="Next book">&rarr;</button>
          </div>

          {ordered.length > 0 && list.length === 0 && (
            <div className="bc-empty">
              No books match that search.
              <div style={{ marginTop: 10 }}>
                <button type="button" className="bc-btn" style={{ minWidth: 160 }} onClick={() => { setGenre('all'); setQuery(''); setPos(0); }}>Show all books</button>
              </div>
            </div>
          )}
        </>
      )}

      <div role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{ready ? announce : ''}</div>

      <Sheet open={sheetOpen} onClose={closeSheet} label={labelFor}>
        {sheet && sheet.kind === 'book' && sheetBook && (
          <BookSheet
            key={`book-${sheetBook.id}`}
            book={sheetBook}
            author={authorOf(sheetBook.user_id)}
            meId={meId}
            isAdmin={isAdmin}
            recommended={myRecs.has(sheetBook.id)}
            shelf={shelves[sheetBook.id] ?? null}
            startRecommend={!!sheet.recommend}
            onClose={closeSheet}
            onBuy={() => buy(sheetBook)}
            onRecommend={(reason) => recommend(sheetBook, reason)}
            onUnrecommend={() => unrecommend(sheetBook)}
            onShelf={(k) => void setShelf(sheetBook, k)}
            onShare={() => void share(sheetBook)}
            onReport={() => void report(sheetBook)}
            onAuthor={() => openAuthor(sheetBook.user_id)}
            onEdit={() => openForm('edit', sheetBook.id)}
            onToggleHidden={() => void toggleHidden(sheetBook)}
            onDelete={() => void removeBook(sheetBook)}
          />
        )}
        {sheet && authorSheetId && (
          <AuthorSheet
            key={`author-${authorSheetId}-${sheet.kind === 'author' && sheet.edit ? 'e' : 'v'}`}
            author={authorOf(authorSheetId)}
            row={authorRows[authorSheetId]}
            isMe={authorSheetId === meId}
            meId={meId}
            meAvatar={meAvatar}
            books={books.filter((b) => b.user_id === authorSheetId && (b.status === 'published' || b.user_id === meId))}
            startEditing={sheet.kind === 'author' && !!sheet.edit}
            onClose={closeSheet}
            onOpenBook={(id) => openBook(id)}
            onSaved={onAuthorSaved}
          />
        )}
        {sheetForm && (sheetForm.mode === 'new' || editBook) && (
          <BookForm
            key={`form-${sheetForm.mode}-${sheetForm.id ?? 'new'}-${formRun}`}
            mode={sheetForm.mode}
            book={editBook ?? undefined}
            meId={meId}
            authorName={authorOf(meId).name}
            firstBook={!books.some((b) => b.user_id === meId)}
            onClose={closeSheet}
            onSaved={onBookSaved}
          />
        )}
        {sheet && sheet.kind === 'menu' && (
          <div>
            <div className="bc-sheet-top">
              <h2>Browse the Book Club</h2>
              <button type="button" className="bc-iconbtn" onClick={closeSheet} aria-label="Close">
                <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>×</span>
              </button>
            </div>
            <label className="bc-label" htmlFor="bc-search" style={{ marginTop: 0 }}>Search titles and authors</label>
            <input
              id="bc-search"
              className="bc-input"
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPos(0); }}
              placeholder="Try a title or a name"
              autoComplete="off"
            />
            <div className="bc-lab">Genre</div>
            <div className="bc-chips">
              <button type="button" className={`bc-chipbtn${genre === 'all' ? ' on' : ''}`} aria-pressed={genre === 'all'} onClick={() => { setGenre('all'); setPos(0); }}>All</button>
              {GENRES.map((g) => (
                <button key={g.key} type="button" className={`bc-chipbtn${genre === g.key ? ' on' : ''}`} aria-pressed={genre === g.key} onClick={() => { setGenre(g.key); setPos(0); }}>
                  {g.label}
                </button>
              ))}
            </div>
            <div className="bc-wrap" style={{ marginTop: 16 }}>
              <button type="button" className="bc-btn p" onClick={closeSheet}>
                Show {list.length} {list.length === 1 ? 'book' : 'books'}
              </button>
              {filtersOn && (
                <button type="button" className="bc-btn" onClick={() => { setGenre('all'); setQuery(''); setPos(0); }}>Clear filters</button>
              )}
            </div>
            <div className="bc-lab">Room</div>
            <div className="bc-chips">
              <button type="button" className={`bc-chipbtn${!day ? ' on' : ''}`} aria-pressed={!day} onClick={() => chooseRoom(false)}>Night</button>
              <button type="button" className={`bc-chipbtn${day ? ' on' : ''}`} aria-pressed={day} onClick={() => chooseRoom(true)}>Day</button>
            </div>
            <div className="bc-lab">Yours</div>
            <div className="bc-wrap">
              <button type="button" className="bc-btn" onClick={() => openForm('new')}>Add your book</button>
              <button type="button" className="bc-btn" onClick={() => setSheet({ kind: 'author', userId: meId, edit: true })}>My author page</button>
              <a className="bc-btn" href="/book-club/mine">My books and stats</a>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
