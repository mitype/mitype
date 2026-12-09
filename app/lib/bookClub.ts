// Shared types and pure helpers for The Book Club.
//
// Kept free of imports so the unit tests can run it directly. Anything that
// touches the browser (image resizing, Supabase) lives elsewhere.

export type Genre =
  | 'money' | 'business' | 'fiction' | 'nonfiction' | 'selfhelp'
  | 'cooking' | 'coloring' | 'kids' | 'poetry' | 'faith' | 'other';

export const GENRES: Array<{ key: Genre; label: string }> = [
  { key: 'money',      label: 'Financial' },
  { key: 'business',   label: 'Business' },
  { key: 'fiction',    label: 'Fiction' },
  { key: 'nonfiction', label: 'Nonfiction' },
  { key: 'selfhelp',   label: 'Self help' },
  { key: 'cooking',    label: 'Cooking' },
  { key: 'coloring',   label: 'Coloring' },
  { key: 'kids',       label: 'Kids' },
  { key: 'poetry',     label: 'Poetry' },
  { key: 'faith',      label: 'Faith' },
  { key: 'other',      label: 'Other' },
];

export function genreLabel(key: string): string {
  return GENRES.find((g) => g.key === key)?.label ?? 'Other';
}

export type ShelfKind = 'reading' | 'want' | 'finished';

export const SHELVES: Array<{ key: ShelfKind; label: string }> = [
  { key: 'reading',  label: 'Reading now' },
  { key: 'want',     label: 'Want to read' },
  { key: 'finished', label: 'Finished' },
];

export const LIMITS_TEXT = {
  title: 120,
  summary: 600,
  price: 30,
  reason: 140,
  name: 80,
  authorTitle: 80,
  bio: 800,
  url: 500,
  profileUrl: 300,
  reportReason: 200,
} as const;

export interface BookRow {
  id: string;
  user_id: string;
  title: string;
  summary: string;
  genre: string;
  cover_url: string;
  cover_path: string;
  store_url: string;
  store_name: string;
  price_text: string | null;
  is_affiliate: boolean;
  status: string;
  recommend_count: number;
  reading_count: number;
  created_at: string;
  /** True when the new-book alert went to every member, false when only to approved contacts. */
  announce_all?: boolean;
}

/** Ready-to-paste captions for an author promoting their book. */
export interface PromoCaption { key: string; label: string; where: string; text: string }

export function promoCaptions(book: { title: string; summary: string; price_text: string | null }, url: string, authorName: string): PromoCaption[] {
  const short = book.summary.length > 160 ? `${book.summary.slice(0, 157).trimEnd()}...` : book.summary;
  const price = book.price_text ? ` ${book.price_text}.` : '';
  return [
    {
      key: 'current',
      label: 'The Current post',
      where: 'Paste it in a new drop on The Current. The link turns into a rich book card.',
      text: `My book ${book.title} is now in the Mitype Book Club. ${short}${price} Take a look and tell me what you think: ${url}`,
    },
    {
      key: 'social',
      label: 'Instagram, Facebook or X',
      where: 'Paste it as your caption or post.',
      text: `New on my shelf: ${book.title} by ${authorName}. ${short}${price}\n\nFind it in the Mitype Book Club: ${url}`,
    },
    {
      key: 'message',
      label: 'Message to a friend',
      where: 'Paste it in a chat or a text.',
      text: `Hey! I put my book ${book.title} in the Mitype Book Club. Would you check it out? ${url}`,
    },
  ];
}

export interface AuthorRow {
  user_id: string;
  display_name: string | null;
  title: string | null;
  bio: string | null;
  photo_url: string | null;
  photo_path: string | null;
  website_url: string | null;
  amazon_author_url: string | null;
}

export interface Member {
  user_id: string;
  username: string;
  avatar_url: string | null;
}

/** What the room needs to draw an author: the author page first, then the
 *  member's current Mitype profile photo and username as fallbacks. */
export interface AuthorView {
  userId: string;
  username: string;
  name: string;
  title: string;
  bio: string;
  photoUrl: string | null;
  website: string | null;
  amazonAuthorUrl: string | null;
  hasAuthorPage: boolean;
}

export function buildAuthorView(member: Member | undefined, row: AuthorRow | undefined, userId: string): AuthorView {
  const username = member?.username ?? 'member';
  const name = (row?.display_name ?? '').trim() || `@${username}`;
  return {
    userId,
    username,
    name,
    title: (row?.title ?? '').trim() || 'Author',
    bio: (row?.bio ?? '').trim(),
    photoUrl: row?.photo_url || member?.avatar_url || null,
    website: row?.website_url || null,
    amazonAuthorUrl: row?.amazon_author_url || null,
    hasAuthorPage: !!row,
  };
}

// ---------------------------------------------------------------------------
// Links

const KNOWN_STORES: Array<[RegExp, string]> = [
  [/(^|\.)amazon\.[a-z.]+$/i, 'Amazon'],
  [/(^|\.)amzn\.[a-z.]+$/i, 'Amazon'],
  [/(^|\.)a\.co$/i, 'Amazon'],
  [/(^|\.)barnesandnoble\.com$/i, 'Barnes and Noble'],
  [/(^|\.)bookshop\.org$/i, 'Bookshop.org'],
  [/(^|\.)books\.apple\.com$/i, 'Apple Books'],
  [/(^|\.)kobo\.com$/i, 'Kobo'],
  [/(^|\.)gumroad\.com$/i, 'Gumroad'],
  [/(^|\.)payhip\.com$/i, 'Payhip'],
  [/(^|\.)etsy\.com$/i, 'Etsy'],
  [/(^|\.)lulu\.com$/i, 'Lulu'],
  [/(^|\.)books2read\.com$/i, 'Books2Read'],
  [/(^|\.)smashwords\.com$/i, 'Smashwords'],
  [/(^|\.)ebay\.com$/i, 'eBay'],
  [/(^|\.)walmart\.com$/i, 'Walmart'],
  [/(^|\.)target\.com$/i, 'Target'],
];

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export type UrlResult = { ok: true; url: string; host: string } | { ok: false; error: string };

/** Checks a link a member typed. Adds https:// when it is missing, rejects
 *  plain http, local addresses, IP addresses, and Mitype itself. */
export function checkHttpsUrl(input: string, maxLength: number): UrlResult {
  const raw = (input ?? '').trim();
  if (!raw) return { ok: false, error: 'Add a link.' };
  if (/^http:\/\//i.test(raw)) return { ok: false, error: 'Use a link that starts with https.' };
  const candidate = /^https:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
  if (/\s/.test(candidate)) return { ok: false, error: 'That link has a space in it.' };
  let u: URL;
  try { u = new URL(candidate); } catch { return { ok: false, error: 'That link does not look right.' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'Use a link that starts with https.' };
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.') || host === 'localhost' || host.endsWith('.local') || IPV4.test(host)) {
    return { ok: false, error: 'That link does not look right.' };
  }
  if (host === 'mitypeapp.com' || host.endsWith('.mitypeapp.com')) {
    return { ok: false, error: 'Add the link to where your book is sold.' };
  }
  if (u.username || u.password) return { ok: false, error: 'That link does not look right.' };
  const url = u.toString();
  if (url.length > maxLength) return { ok: false, error: 'That link is too long.' };
  return { ok: true, url, host };
}

/** A readable store name for a host: known stores get their proper name,
 *  anything else shows the site name without www. */
export function storeNameFromHost(host: string): string {
  const h = (host ?? '').toLowerCase().replace(/^www\./, '');
  for (const [re, name] of KNOWN_STORES) if (re.test(h)) return name;
  return h.slice(0, 60);
}

export function checkStoreLink(input: string): { ok: true; url: string; storeName: string } | { ok: false; error: string } {
  const r = checkHttpsUrl(input, LIMITS_TEXT.url);
  if (!r.ok) return r;
  return { ok: true, url: r.url, storeName: storeNameFromHost(r.host) };
}

/** Optional links (author website, Amazon author page). Empty is fine. */
export function checkOptionalLink(input: string): { ok: true; url: string | null } | { ok: false; error: string } {
  const raw = (input ?? '').trim();
  if (!raw) return { ok: true, url: null };
  const r = checkHttpsUrl(raw, LIMITS_TEXT.profileUrl);
  if (!r.ok) return r;
  return { ok: true, url: r.url };
}

/** Link text shown on a button: the host without www. */
export function shortHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./i, ''); } catch { return url; }
}

// ---------------------------------------------------------------------------
// Text

/** Removes tags and collapses spacing, same rules as the rest of the app. */
export function cleanText(input: unknown, max: number): string {
  if (input == null) return '';
  return String(input)
    .replace(/<[^>]*>/g, '')
    .replace(/(javascript|data|vbscript):/gi, '')
    .replace(/[ \t\f\v]+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Price as the author typed it. Keeps it short and plain. */
export function cleanPrice(input: unknown): string | null {
  const t = cleanText(input, LIMITS_TEXT.price);
  return t ? t : null;
}

// ---------------------------------------------------------------------------
// Deck ordering and filtering

/** Books grouped by author so one author's books sit side by side. Groups
 *  are ordered by their newest book, and books inside a group keep the
 *  order they were added. */
export function orderBooks<T extends { user_id: string; created_at: string }>(books: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const b of books) {
    const g = groups.get(b.user_id);
    if (g) g.push(b); else groups.set(b.user_id, [b]);
  }
  const arr = [...groups.values()].map((g) => [...g].sort((a, b) => a.created_at.localeCompare(b.created_at)));
  const newest = (g: T[]) => g.reduce((m, b) => (b.created_at > m ? b.created_at : m), '');
  arr.sort((a, b) => newest(b).localeCompare(newest(a)));
  return arr.flat();
}

/** Which ottoman (0 left, 1 right) shows each book's author. The side flips
 *  whenever the author changes and stays put while the author stays the same. */
export function hologramSides(userIds: string[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < userIds.length; i++) {
    if (i === 0) out.push(0);
    else out.push(userIds[i] === userIds[i - 1] ? out[i - 1] : 1 - out[i - 1]);
  }
  return out;
}

export function filterBooks<T extends { title: string; genre: string; user_id: string }>(
  books: T[],
  genre: string,
  query: string,
  authorName: (userId: string) => string,
): T[] {
  const q = (query ?? '').trim().toLowerCase();
  return books.filter((b) => {
    if (genre && genre !== 'all' && b.genre !== genre) return false;
    if (!q) return true;
    return b.title.toLowerCase().includes(q) || authorName(b.user_id).toLowerCase().includes(q);
  });
}

// ---------------------------------------------------------------------------
// Share links

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const BOOK_ID_RE = UUID_RE;

export function bookPath(bookId: string): string {
  return `/book-club?book=${bookId}`;
}

export function bookShareUrl(bookId: string, origin: string): string {
  return `${origin.replace(/\/$/, '')}${bookPath(bookId)}`;
}

/** Finds the book id in a Mitype Book Club link, or null. */
export function bookIdFromUrl(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (host !== 'mitypeapp.com' && host !== 'www.mitypeapp.com') return null;
  if (u.pathname.replace(/\/$/, '') !== '/book-club') return null;
  const id = u.searchParams.get('book');
  return id && UUID_RE.test(id) ? id.toLowerCase() : null;
}

/** "Recommended by @a, @b and 3 more" */
export function recommendedByText(names: string[], total: number): string {
  if (total <= 0) return '';
  const shown = names.slice(0, 2).map((n) => `@${n}`);
  const more = total - shown.length;
  if (shown.length === 0) return `Recommended by ${total} ${total === 1 ? 'member' : 'members'}`;
  if (more <= 0) return `Recommended by ${shown.join(' and ')}`;
  return `Recommended by ${shown.join(', ')} and ${more} more`;
}
