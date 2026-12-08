'use client';
// An author's page: photo, official title, bio, links and their books.
// Authors edit their own page here. Amazon does not let apps connect to
// Author Central, so authors copy their bio over or write it fresh.

import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { safeUpload } from '../lib/safeUpload';
import { toast } from '../lib/toast';
import { resizeSquarePhoto } from '../lib/bookImage';
import { checkOptionalLink, cleanText, LIMITS_TEXT, shortHost } from '../lib/bookClub';
import type { AuthorRow, AuthorView, BookRow } from '../lib/bookClub';

type PhotoMode = 'keep' | 'mitype' | 'upload';

function initials(name: string): string {
  const parts = name.replace(/^@/, '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export function AuthorSheet({ author, row, isMe, meId, meAvatar, books, startEditing, onClose, onOpenBook, onSaved }: {
  author: AuthorView;
  row: AuthorRow | undefined;
  isMe: boolean;
  meId: string;
  meAvatar: string | null;
  books: BookRow[];
  startEditing: boolean;
  onClose: () => void;
  onOpenBook: (id: string) => void;
  onSaved: (row: AuthorRow) => void;
}) {
  const [editing, setEditing] = useState(startEditing && isMe);

  return (
    <div>
      <div className="bc-sheet-top">
        <div />
        <button type="button" className="bc-iconbtn" onClick={onClose} aria-label="Close author page">
          <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>×</span>
        </button>
      </div>
      {editing ? (
        <AuthorEditor
          row={row}
          author={author}
          meId={meId}
          meAvatar={meAvatar}
          onCancel={() => setEditing(false)}
          onSaved={(r) => { onSaved(r); setEditing(false); }}
        />
      ) : (
        <AuthorProfileView author={author} isMe={isMe} books={books} onEdit={() => setEditing(true)} onOpenBook={onOpenBook} />
      )}
    </div>
  );
}

function Photo({ url, name, alt }: { url: string | null; name: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (url && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="bc-ph" src={url} alt={alt} onError={() => setFailed(true)} />;
  }
  return <div className="bc-ph" role="img" aria-label={alt}>{initials(name)}</div>;
}

function AuthorProfileView({ author, isMe, books, onEdit, onOpenBook }: {
  author: AuthorView;
  isMe: boolean;
  books: BookRow[];
  onEdit: () => void;
  onOpenBook: (id: string) => void;
}) {
  return (
    <div>
      <div className="bc-sh">
        <Photo url={author.photoUrl} name={author.name} alt={`Photo of ${author.name}`} />
        <div style={{ minWidth: 0 }}>
          <h2>{author.name}</h2>
          <div className="bc-at" style={{ fontSize: 13 }}>{author.title}</div>
          <Link className="bc-un" href={`/profile/${author.username}`}>@{author.username} on Mitype</Link>
        </div>
      </div>

      {author.bio ? (
        <p className="bc-bio">{author.bio}</p>
      ) : (
        <p className="bc-bio" style={{ color: '#a8dce8' }}>
          {isMe ? 'Add a short bio so readers can get to know you.' : 'This author has not added a bio yet.'}
        </p>
      )}

      {(author.website || author.amazonAuthorUrl) && (
        <div className="bc-wrap" style={{ marginBottom: 14 }}>
          {author.website && (
            <a className="bc-btn" href={author.website} target="_blank" rel="noopener noreferrer">{shortHost(author.website)}</a>
          )}
          {author.amazonAuthorUrl && (
            <a className="bc-btn" href={author.amazonAuthorUrl} target="_blank" rel="noopener noreferrer">Amazon author page</a>
          )}
        </div>
      )}

      {books.length > 0 && (
        <>
          <div className="bc-lab">Books by {author.name}</div>
          <div className="bc-row">
            {books.map((b) => (
              <button key={b.id} type="button" onClick={() => onOpenBook(b.id)} aria-label={`Open ${b.title}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.cover_url} alt={`Cover of ${b.title}`} loading="lazy" />
              </button>
            ))}
          </div>
        </>
      )}

      {isMe && (
        <button type="button" className="bc-btn" style={{ width: '100%', marginTop: 16 }} onClick={onEdit}>
          Edit my author page
        </button>
      )}
    </div>
  );
}

function AuthorEditor({ row, author, meId, meAvatar, onCancel, onSaved }: {
  row: AuthorRow | undefined;
  author: AuthorView;
  meId: string;
  meAvatar: string | null;
  onCancel: () => void;
  onSaved: (row: AuthorRow) => void;
}) {
  const [name, setName] = useState(row?.display_name ?? '');
  const [title, setTitle] = useState(row?.title ?? '');
  const [bio, setBio] = useState(row?.bio ?? '');
  const [website, setWebsite] = useState(row?.website_url ?? '');
  const [amazon, setAmazon] = useState(row?.amazon_author_url ?? '');
  const [mode, setMode] = useState<PhotoMode>('keep');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const hasCustomPhoto = !!row?.photo_url;
  const usingMitypePhoto = mode === 'mitype' || (mode === 'keep' && !hasCustomPhoto);
  const shownPhoto = mode === 'upload' ? preview : mode === 'mitype' ? meAvatar : (row?.photo_url || meAvatar);

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const b = await resizeSquarePhoto(file);
      if (preview) URL.revokeObjectURL(preview);
      setBlob(b);
      setPreview(URL.createObjectURL(b));
      setMode('upload');
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That photo could not be opened.');
    }
  }

  async function save() {
    if (busy) return;
    setError('');
    const site = checkOptionalLink(website);
    if (!site.ok) { setError(`Website: ${site.error}`); return; }
    const amz = checkOptionalLink(amazon);
    if (!amz.ok) { setError(`Amazon author page: ${amz.error}`); return; }
    setBusy(true);
    let uploadedPath: string | null = null;
    try {
      let photoUrl = row?.photo_url ?? null;
      let photoPath = row?.photo_path ?? null;
      const oldPath = row?.photo_path ?? null;
      if (mode === 'upload' && blob) {
        const path = `${meId}/author-${crypto.randomUUID()}.jpg`;
        const up = await safeUpload(blob, { bucket: 'books', path, kind: 'image', filename: 'author.jpg' });
        uploadedPath = path;
        photoUrl = up.publicUrl;
        photoPath = path;
      } else if (mode === 'mitype') {
        photoUrl = null;
        photoPath = null;
      }
      const { data, error: err } = await supabase
        .from('author_profiles')
        .upsert({
          user_id: meId,
          display_name: cleanText(name, LIMITS_TEXT.name) || null,
          title: cleanText(title, LIMITS_TEXT.authorTitle) || null,
          bio: cleanText(bio, LIMITS_TEXT.bio) || null,
          photo_url: photoUrl,
          photo_path: photoPath,
          website_url: site.url,
          amazon_author_url: amz.url,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (err || !data) {
        if (uploadedPath) await supabase.storage.from('books').remove([uploadedPath]);
        throw new Error('Could not save your author page. Try again.');
      }
      if (oldPath && oldPath !== photoPath) await supabase.storage.from('books').remove([oldPath]);
      toast.success('Your author page is saved.');
      onSaved(data as AuthorRow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your author page. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2>Your author page</h2>
      <p className="bc-help" style={{ marginTop: 4 }}>This is what members see when they tap About the author.</p>

      <div className="bc-label">Photo</div>
      <div className="bc-pick">
        <Photo url={shownPhoto} name={name || author.name} alt="Your author photo" />
        <div className="bc-wrap" style={{ flex: 1 }}>
          <button type="button" className={`bc-btn${usingMitypePhoto ? ' on' : ''}`} aria-pressed={usingMitypePhoto} onClick={() => setMode('mitype')}>
            Use my Mitype photo
          </button>
          <label className={`bc-btn${mode === 'upload' ? ' on' : ''}`} style={{ cursor: 'pointer' }}>
            Upload a photo
            <input type="file" accept="image/*" onChange={pickPhoto} style={{ display: 'none' }} />
          </label>
        </div>
      </div>

      <label className="bc-label" htmlFor="bc-a-name">Name on your books</label>
      <input id="bc-a-name" className="bc-input" value={name} maxLength={LIMITS_TEXT.name} onChange={(e) => setName(e.target.value)} placeholder={author.name} />

      <label className="bc-label" htmlFor="bc-a-title">Official title</label>
      <input id="bc-a-title" className="bc-input" value={title} maxLength={LIMITS_TEXT.authorTitle} onChange={(e) => setTitle(e.target.value)} placeholder="Author and founder" />

      <label className="bc-label" htmlFor="bc-a-bio">About you</label>
      <textarea id="bc-a-bio" className="bc-textarea" value={bio} maxLength={LIMITS_TEXT.bio} onChange={(e) => setBio(e.target.value)} placeholder="A short bio for readers" />
      <div className="bc-help">{bio.length} of {LIMITS_TEXT.bio}</div>

      <label className="bc-label" htmlFor="bc-a-web">Website (optional)</label>
      <input id="bc-a-web" className="bc-input" inputMode="url" autoCapitalize="none" autoCorrect="off" value={website} maxLength={LIMITS_TEXT.profileUrl} onChange={(e) => setWebsite(e.target.value)} placeholder="yourname.com" />

      <label className="bc-label" htmlFor="bc-a-amz">Amazon author page link (optional)</label>
      <input id="bc-a-amz" className="bc-input" inputMode="url" autoCapitalize="none" autoCorrect="off" value={amazon} maxLength={LIMITS_TEXT.profileUrl} onChange={(e) => setAmazon(e.target.value)} placeholder="amazon.com/author/yourname" />

      <div className="bc-note">
        Amazon does not let apps connect to Author Central. Copy your bio from Author Central into the box above, or write it fresh here. You choose what the public sees.
      </div>

      {error && <div className="bc-error" role="alert">{error}</div>}

      <div className="bc-wrap" style={{ marginTop: 16 }}>
        <button type="button" className="bc-btn p" onClick={save} disabled={busy}>{busy ? 'Saving...' : 'Save author page'}</button>
        <button type="button" className="bc-btn" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}
