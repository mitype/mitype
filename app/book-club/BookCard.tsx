'use client';
// The inside of one book card: cover, title, author, summary, details and
// the two actions. The room wraps it in a 3D card and the add-a-book form
// wraps it in a flat card for the preview.

import { genreLabel } from '../lib/bookClub';
import type { BookRow } from '../lib/bookClub';

export type CardBook = Pick<
  BookRow,
  'id' | 'title' | 'summary' | 'cover_url' | 'genre' | 'price_text' | 'store_name' | 'is_affiliate' | 'recommend_count' | 'reading_count'
>;

export function BookCardBody({ book, authorName, isOwn, recommended, eager, friendPick, onOpenBook, onOpenAuthor, onBuy, onSecondary }: {
  book: CardBook;
  authorName: string;
  isOwn: boolean;
  recommended: boolean;
  eager?: boolean;
  friendPick?: boolean;
  onOpenBook?: () => void;
  onOpenAuthor?: () => void;
  onBuy?: () => void;
  onSecondary?: () => void;
}) {
  const social = [
    friendPick ? 'Top Friend pick' : '',
    `Sold at ${book.store_name}`,
    book.recommend_count > 0 ? `${book.recommend_count} recommend` : '',
    book.reading_count > 0 ? `${book.reading_count} reading now` : '',
  ].filter(Boolean).join(' · ');
  const category = [genreLabel(book.genre), book.is_affiliate ? 'Affiliate link' : ''].filter(Boolean).join(' · ');
  const price = book.price_text ?? '';
  const secondary = isOwn ? 'Manage' : recommended ? 'Recommended' : 'Recommend';

  return (
    <>
      <div className="bc-cv">
        <button type="button" onClick={onOpenBook} aria-label={`Open details for ${book.title}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={book.cover_url} alt={`Cover of ${book.title}`} draggable={false} loading={eager ? 'eager' : 'lazy'} decoding="async" />
        </button>
      </div>
      <div className="bc-body">
        <button type="button" className="bc-link bc-ttl" onClick={onOpenBook}>{book.title}</button>
        <button type="button" className="bc-link bc-by" onClick={onOpenAuthor}>by {authorName}</button>
        <button type="button" className="bc-link bc-sum" onClick={onOpenBook}>
          <span className="bc-clamp">{book.summary}</span>
          <span className="bc-more">More</span>
        </button>
        <div className="bc-meta" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{category}</div>
        {price ? <div className="bc-price">{price}</div> : null}
        <div className="bc-social" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{social}</div>
        <div className="bc-acts">
          <button type="button" className="bc-btn p" onClick={onBuy} aria-label={`Buy ${book.title} at ${book.store_name}`}>Buy</button>
          <button
            type="button"
            className={`bc-btn${recommended ? ' on' : ''}`}
            onClick={onSecondary}
            aria-pressed={isOwn ? undefined : recommended}
          >
            {secondary}
          </button>
        </div>
      </div>
    </>
  );
}
