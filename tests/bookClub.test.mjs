// Tests for the Book Club helpers. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  checkStoreLink, checkOptionalLink, storeNameFromHost, shortHost, cleanText, cleanPrice,
  orderBooks, hologramSides, filterBooks, bookPath, bookShareUrl, bookIdFromUrl,
  recommendedByText, buildAuthorView, genreLabel, promoCaptions,
} from '../app/lib/bookClub.ts';

test('store links: https required, tidy host, known store names', () => {
  const a = checkStoreLink('amazon.com/dp/B0HSL96J76');
  assert.equal(a.ok, true);
  assert.equal(a.url, 'https://amazon.com/dp/B0HSL96J76');
  assert.equal(a.storeName, 'Amazon');
  assert.equal(checkStoreLink('https://www.barnesandnoble.com/w/x').storeName, 'Barnes and Noble');
  assert.equal(checkStoreLink('https://myshop.example.com/book').storeName, 'myshop.example.com');
});

test('store links: bad links are rejected with a plain message', () => {
  for (const bad of ['', '   ', 'http://amazon.com/x', 'javascript:alert(1)', 'localhost/x', '127.0.0.1/x', 'not a link', 'https://mitypeapp.com/book-club', 'https://user:pw@amazon.com/x']) {
    const r = checkStoreLink(bad);
    assert.equal(r.ok, false, bad);
    assert.ok(r.error.length > 0, bad);
  }
  assert.equal(checkStoreLink('https://amazon.com/' + 'a'.repeat(600)).ok, false);
});

test('optional links: empty is fine, otherwise they must be valid', () => {
  assert.deepEqual(checkOptionalLink(''), { ok: true, url: null });
  assert.equal(checkOptionalLink('yourname.com').ok, true);
  assert.equal(checkOptionalLink('http://yourname.com').ok, false);
});

test('store names and short hosts', () => {
  assert.equal(storeNameFromHost('www.amazon.co.uk'), 'Amazon');
  assert.equal(storeNameFromHost('books.apple.com'), 'Apple Books');
  assert.equal(shortHost('https://www.amazon.com/dp/x'), 'amazon.com');
});

test('text cleanup strips tags and trims to length', () => {
  assert.equal(cleanText('<b>Hello</b>   world', 50), 'Hello world');
  assert.equal(cleanText('x'.repeat(10), 4), 'xxxx');
  assert.equal(cleanPrice('  $9.99 '), '$9.99');
  assert.equal(cleanPrice('   '), null);
});

test('deck order keeps an author together, newest author first', () => {
  const books = [
    { id: 'a1', user_id: 'A', created_at: '2026-01-01' },
    { id: 'b1', user_id: 'B', created_at: '2026-03-01' },
    { id: 'a2', user_id: 'A', created_at: '2026-02-01' },
    { id: 'c1', user_id: 'C', created_at: '2026-02-15' },
  ];
  assert.deepEqual(orderBooks(books).map((b) => b.id), ['b1', 'c1', 'a1', 'a2']);
});

test('hologram side flips with the author and stays for the same author', () => {
  assert.deepEqual(hologramSides(['A', 'A', 'A', 'B', 'B', 'C', 'A']), [0, 0, 0, 1, 1, 0, 1]);
  assert.deepEqual(hologramSides([]), []);
});

test('filter by genre and by title or author name', () => {
  const books = [
    { title: 'Society', genre: 'money', user_id: 'A' },
    { title: 'The Timeline 90s', genre: 'coloring', user_id: 'A' },
    { title: 'Soup', genre: 'cooking', user_id: 'B' },
  ];
  const name = (id) => (id === 'A' ? 'Yasom Williams' : 'Sam Cook');
  assert.equal(filterBooks(books, 'all', '', name).length, 3);
  assert.equal(filterBooks(books, 'coloring', '', name).length, 1);
  assert.equal(filterBooks(books, 'all', 'yasom', name).length, 2);
  assert.equal(filterBooks(books, 'all', 'SOUP', name).length, 1);
  assert.equal(filterBooks(books, 'money', 'soup', name).length, 0);
});

test('share links round trip', () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(bookPath(id), `/book-club?book=${id}`);
  const url = bookShareUrl(id, 'https://mitypeapp.com/');
  assert.equal(url, `https://mitypeapp.com/book-club?book=${id}`);
  assert.equal(bookIdFromUrl(url), id);
  assert.equal(bookIdFromUrl('https://www.mitypeapp.com/book-club/?book=' + id), id);
  assert.equal(bookIdFromUrl('https://evil.example.com/book-club?book=' + id), null);
  assert.equal(bookIdFromUrl('https://mitypeapp.com/book-club?book=nope'), null);
  assert.equal(bookIdFromUrl('https://mitypeapp.com/dashboard?book=' + id), null);
});

test('recommended by wording', () => {
  assert.equal(recommendedByText([], 0), '');
  assert.equal(recommendedByText([], 3), 'Recommended by 3 members');
  assert.equal(recommendedByText([], 1), 'Recommended by 1 member');
  assert.equal(recommendedByText(['sam'], 1), 'Recommended by @sam');
  assert.equal(recommendedByText(['sam', 'lee'], 2), 'Recommended by @sam and @lee');
  assert.equal(recommendedByText(['sam', 'lee'], 14), 'Recommended by @sam, @lee and 12 more');
});

test('author view falls back to the Mitype profile', () => {
  const member = { user_id: 'u1', username: 'yasom', avatar_url: 'https://x/a.jpg' };
  const bare = buildAuthorView(member, undefined, 'u1');
  assert.equal(bare.name, '@yasom');
  assert.equal(bare.title, 'Author');
  assert.equal(bare.photoUrl, 'https://x/a.jpg');
  assert.equal(bare.hasAuthorPage, false);
  const full = buildAuthorView(member, {
    user_id: 'u1', display_name: 'Yasom Williams', title: 'Author and founder of Mitype', bio: 'Hi',
    photo_url: 'https://x/p.jpg', photo_path: 'u1/p.jpg', website_url: 'https://y.com', amazon_author_url: null,
  }, 'u1');
  assert.equal(full.name, 'Yasom Williams');
  assert.equal(full.photoUrl, 'https://x/p.jpg');
  assert.equal(full.hasAuthorPage, true);
  assert.equal(genreLabel('selfhelp'), 'Self help');
  assert.equal(genreLabel('nope'), 'Other');
});

test('promo captions carry the title, link and author and stay short enough for The Current', () => {
  const long = 'x'.repeat(400);
  const caps = promoCaptions({ title: 'Society', summary: long, price_text: '$19.99' }, 'https://www.mitypeapp.com/book-club?book=abc', 'Yasom Williams');
  assert.equal(caps.length, 3);
  for (const c of caps) assert.ok(c.text.includes('https://www.mitypeapp.com/book-club?book=abc'));
  assert.ok(caps[0].text.length <= 500);
  assert.ok(caps[1].text.includes('Yasom Williams'));
  assert.ok(!caps[0].text.includes('x'.repeat(200)));
  assert.ok(!/[–—]/.test(caps.map((c) => c.text).join(' ')));
});
