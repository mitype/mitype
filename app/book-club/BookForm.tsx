'use client';
// Add a book or edit one. Two steps: fill in the details, then preview the
// exact card members will see before it goes on the shelf.

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { safeUpload } from '../lib/safeUpload';
import { toast } from '../lib/toast';
import { checkRateLimit, LIMITS, rateLimitMessage } from '../lib/rateLimit';
import { resizeCover } from '../lib/bookImage';
import { checkStoreLink, cleanPrice, cleanText, GENRES, LIMITS_TEXT } from '../lib/bookClub';
import type { BookRow, Genre } from '../lib/bookClub';
import { BookCardBody } from './BookCard';

export function BookForm({ mode, book, meId, authorName, firstBook, onClose, onSaved }: {
  mode: 'new' | 'edit';
  book?: BookRow;
  meId: string;
  authorName: string;
  /** True when this is the author's very first book. */
  firstBook?: boolean;
  onClose: () => void;
  onSaved: (book: BookRow) => void;
}) {
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [title, setTitle] = useState(book?.title ?? '');
  const [genre, setGenre] = useState<Genre>((book?.genre as Genre) ?? 'other');
  const [summary, setSummary] = useState(book?.summary ?? '');
  const [link, setLink] = useState(book?.store_url ?? '');
  const [price, setPrice] = useState(book?.price_text ?? '');
  const [affiliate, setAffiliate] = useState(book?.is_affiliate ?? false);
  const [rights, setRights] = useState(mode === 'edit');
  const [announceAll, setAnnounceAll] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => () => { if (coverPreview) URL.revokeObjectURL(coverPreview); }, [coverPreview]);

  const shownCover = coverPreview ?? book?.cover_url ?? null;
  const store = link.trim() ? checkStoreLink(link) : null;

  async function pickCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const b = await resizeCover(file);
      setCoverBlob(b);
      setCoverPreview(URL.createObjectURL(b));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That cover could not be opened.');
    }
  }

  function validate(): string {
    if (!shownCover) return 'Add the cover of your book.';
    if (!cleanText(title, LIMITS_TEXT.title)) return 'Add the title.';
    if (!cleanText(summary, LIMITS_TEXT.summary)) return 'Add a short summary.';
    const s = checkStoreLink(link);
    if (!s.ok) return `Store link: ${s.error}`;
    if (!rights) return 'Please confirm you wrote this book or have the right to share it.';
    return '';
  }

  function toPreview() {
    const msg = validate();
    if (msg) { setError(msg); return; }
    setError('');
    setStep('preview');
  }

  async function publish() {
    if (busy) return;
    const msg = validate();
    if (msg) { setError(msg); setStep('form'); return; }
    const s = checkStoreLink(link);
    if (!s.ok) return;
    setBusy(true);
    setError('');
    let uploaded: string | null = null;
    try {
      if (mode === 'new' && !(await checkRateLimit(LIMITS.BOOK_POST))) {
        throw new Error(rateLimitMessage(LIMITS.BOOK_POST));
      }
      let coverUrl = book?.cover_url ?? '';
      let coverPath = book?.cover_path ?? '';
      const oldPath = book?.cover_path ?? null;
      if (coverBlob) {
        const path = `${meId}/cover-${crypto.randomUUID()}.jpg`;
        const up = await safeUpload(coverBlob, { bucket: 'books', path, kind: 'image', filename: 'cover.jpg' });
        uploaded = path;
        coverUrl = up.publicUrl;
        coverPath = path;
      }
      const fields = {
        title: cleanText(title, LIMITS_TEXT.title),
        summary: cleanText(summary, LIMITS_TEXT.summary),
        genre,
        cover_url: coverUrl,
        cover_path: coverPath,
        store_url: s.url,
        store_name: s.storeName,
        price_text: cleanPrice(price),
        is_affiliate: affiliate,
      };
      const q = mode === 'edit' && book
        ? supabase.from('books').update(fields).eq('id', book.id).select('*').single()
        : supabase.from('books').insert({ ...fields, user_id: meId, announce_all: !!firstBook || announceAll }).select('*').single();
      const { data, error: err } = await q;
      if (err || !data) {
        if (uploaded) await supabase.storage.from('books').remove([uploaded]);
        if (err?.message?.includes('book_limit_reached')) throw new Error('You have reached the limit of 25 books.');
        throw new Error('Could not save your book. Try again.');
      }
      if (mode === 'edit' && oldPath && uploaded && oldPath !== uploaded) {
        await supabase.storage.from('books').remove([oldPath]);
      }
      toast.success(mode === 'edit' ? 'Your book is updated.' : 'Your book is on the shelf. Open it and tap Promote this book for ready-made posts.');
      onSaved(data as BookRow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your book. Try again.');
      setStep('form');
    } finally {
      setBusy(false);
    }
  }

  const previewBook = {
    id: 'preview',
    title: cleanText(title, LIMITS_TEXT.title) || 'Your title',
    summary: cleanText(summary, LIMITS_TEXT.summary) || 'Your summary',
    cover_url: shownCover ?? '',
    genre,
    price_text: cleanPrice(price),
    store_name: store && store.ok ? store.storeName : 'the store',
    is_affiliate: affiliate,
    recommend_count: book?.recommend_count ?? 0,
    reading_count: book?.reading_count ?? 0,
  };

  return (
    <div>
      <div className="bc-sheet-top">
        <h2>{step === 'preview' ? 'Preview your book' : mode === 'edit' ? 'Edit your book' : 'Add your book'}</h2>
        <button type="button" className="bc-iconbtn" onClick={onClose} aria-label="Close">
          <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>×</span>
        </button>
      </div>

      {step === 'preview' ? (
        <div>
          <p className="bc-help" style={{ marginTop: 0 }}>This is how members will see your book in the room.</p>
          <div className="bc-prev">
            <div className="bc-card bc-flat">
              <BookCardBody book={previewBook} authorName={authorName} isOwn={false} recommended={false} eager />
            </div>
          </div>
          {error && <div className="bc-error" role="alert">{error}</div>}
          <div className="bc-wrap" style={{ marginTop: 14 }}>
            <button type="button" className="bc-btn p" onClick={publish} disabled={busy}>
              {busy ? 'Saving...' : mode === 'edit' ? 'Save changes' : 'Put it on the shelf'}
            </button>
            <button type="button" className="bc-btn" onClick={() => setStep('form')} disabled={busy}>Back to edit</button>
          </div>
        </div>
      ) : (
        <div>
          <div className="bc-label" style={{ marginTop: 0 }}>Cover</div>
          <div className="bc-pick">
            {shownCover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="bc-cover-lg" src={shownCover} alt="Your book cover" />
            ) : (
              <div className="bc-cover-lg" style={{ width: 80, border: '1px dashed rgba(127,214,232,.6)' }} aria-hidden="true" />
            )}
            <div style={{ flex: 1 }}>
              <label className="bc-btn" style={{ cursor: 'pointer' }}>
                {shownCover ? 'Change cover' : 'Choose cover'}
                <input type="file" accept="image/*" onChange={pickCover} style={{ display: 'none' }} />
              </label>
              <div className="bc-help">Use the same front cover that sellers show, so members know it is your book.</div>
            </div>
          </div>

          <label className="bc-label" htmlFor="bc-b-title">Title</label>
          <input id="bc-b-title" className="bc-input" value={title} maxLength={LIMITS_TEXT.title} onChange={(e) => setTitle(e.target.value)} />

          <label className="bc-label" htmlFor="bc-b-genre">Genre</label>
          <select id="bc-b-genre" className="bc-select" value={genre} onChange={(e) => setGenre(e.target.value as Genre)}>
            {GENRES.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>

          <label className="bc-label" htmlFor="bc-b-sum">Short summary</label>
          <textarea id="bc-b-sum" className="bc-textarea" value={summary} maxLength={LIMITS_TEXT.summary} onChange={(e) => setSummary(e.target.value)} placeholder="What is the book about, and who is it for?" />
          <div className="bc-help">{summary.length} of {LIMITS_TEXT.summary}</div>

          <label className="bc-label" htmlFor="bc-b-link">Where it is sold</label>
          <input id="bc-b-link" className="bc-input" inputMode="url" autoCapitalize="none" autoCorrect="off" value={link} maxLength={LIMITS_TEXT.url} onChange={(e) => setLink(e.target.value)} placeholder="amazon.com/dp/your-book" />
          <div className="bc-help">
            {store && store.ok ? `Buy will open ${store.storeName}. Readers pay the seller directly.` : 'Paste the link to your book on Amazon or your own store. It must start with https.'}
          </div>
          {store && !store.ok && <div className="bc-error">{store.error}</div>}

          <label className="bc-label" htmlFor="bc-b-price">Price (optional)</label>
          <input id="bc-b-price" className="bc-input" value={price} maxLength={LIMITS_TEXT.price} onChange={(e) => setPrice(e.target.value)} placeholder="$14.99" />

          <label className="bc-check">
            <input type="checkbox" checked={affiliate} onChange={(e) => setAffiliate(e.target.checked)} />
            <span>This link earns me a commission (an affiliate link). Members will see a label.</span>
          </label>
          {mode === 'new' && (
            <label className="bc-check">
              <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
              <span>I wrote this book or I have the right to share it here.</span>
            </label>
          )}

          {mode === 'new' && (
            firstBook ? (
              <div className="bc-note">
                Because this is your first book, every member gets a notification that you added it to the Book Club. For your next books, you choose who is told.
              </div>
            ) : (
              <>
                <label className="bc-check">
                  <input type="checkbox" checked={announceAll} onChange={(e) => setAnnounceAll(e.target.checked)} />
                  <span>Tell every member about this book.</span>
                </label>
                <div className="bc-help">
                  {announceAll
                    ? 'Every member gets a notification. This can be used once every 24 hours.'
                    : 'Off: only the members you are in approved messaging with get a notification. Everyone can still find your book on the ring.'}
                </div>
              </>
            )
          )}

          {error && <div className="bc-error" role="alert">{error}</div>}

          <div className="bc-wrap" style={{ marginTop: 16 }}>
            <button type="button" className="bc-btn p" onClick={toPreview}>Preview</button>
            <button type="button" className="bc-btn" onClick={onClose}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
