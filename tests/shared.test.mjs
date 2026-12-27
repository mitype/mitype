// Shared helpers used across the site: chats, feeds, dates, games, links.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

process.env.TZ = 'America/New_York';
register('./ts-resolve.mjs', import.meta.url);
const lib = (n) => import(`../app/lib/${n}.ts`);
const { pickDm, isDirect } = await lib('dmPick');
const { readWaveWindow, WAVE_BATCH } = await lib('waveWindow');
const { dayToDate, dateToDay } = await lib('dates');
const { calculateAge, isAtLeast18, maxDobIso } = await lib('age');
const { mergeGameState } = await lib('gameMerge');
const { socialUrl } = await lib('socialUrl');
const { containsAny } = await lib('searchFilter');
const { parseCurrent, segmentBody } = await lib('currentsParser');

test('a chat with someone is never a group, a room, or somebody else', () => {
  const rows = [
    { id: 'group', kind: 'group', participant_ids: ['me', 'them'], status: 'approved' },
    { id: 'room', kind: 'room', participant_ids: ['me', 'them', 'x'], status: 'approved' },
    { id: 'other', kind: 'dm', participant_ids: ['me', 'x'], status: 'approved' },
    { id: 'new', kind: 'dm', participant_ids: ['them', 'me'], status: 'pending', created_at: '2026-02' },
    { id: 'old', kind: null, participant_ids: ['me', 'them'], status: 'pending', created_at: '2026-01' },
  ];
  assert.equal(pickDm(rows, 'me', 'them').id, 'old');
  assert.equal(pickDm([...rows, { id: 'yes', kind: 'dm', participant_ids: ['me', 'them'], status: 'approved', created_at: '2026-09' }], 'me', 'them').id, 'yes');
  assert.equal(pickDm(rows, 'me', 'nobody'), null);
  assert.equal(isDirect({ id: 'a', participant_ids: null }), false);
});

test('scrolling the Wave shows every video exactly once', async () => {
  const all = Array.from({ length: 97 }, (_, i) => ({ id: i, created_at: new Date(1e12 - i * 1000).toISOString() }));
  for (const hidden of [() => false, (v) => v.id % 2 === 0, (v) => v.id < 70, (v) => v.id > 10 && v.id < 90]) {
    const read = async (before, limit) => all.filter((v) => !before || v.created_at < before).slice(0, limit);
    const seen = []; let cursor = null; let guard = 0;
    do {
      const r = await readWaveWindow(read, (v) => !hidden(v), cursor);
      seen.push(...r.rows.map((v) => v.id)); cursor = r.nextCursor;
      assert.ok(guard++ < 50);
    } while (cursor);
    assert.deepEqual(seen, all.filter((v) => !hidden(v)).map((v) => v.id));
  }
  assert.ok(WAVE_BATCH >= 10);
});

test('a picked day stays that day, however often it is saved', () => {
  let day = '2026-12-31';
  for (let i = 0; i < 5; i++) day = dateToDay(new Date(dayToDate(day, true).toISOString()));
  assert.equal(day, '2026-12-31');
  assert.equal(dayToDate('2026-02-30'), null);
  assert.equal(dayToDate(''), null);
});

test('someone turns 18 on their birthday, not the day before', () => {
  const now = new Date();
  const at = (years, days) => dateToDay(new Date(now.getFullYear() - years, now.getMonth(), now.getDate() + days));
  assert.equal(isAtLeast18(at(18, 0)), true);
  assert.equal(isAtLeast18(at(18, 1)), false);
  assert.equal(isAtLeast18(maxDobIso()), true);
  assert.equal(calculateAge('nonsense'), null);
});

test('two players answering at the same moment both count', () => {
  const start = { currentRound: 0, rounds: [{ answers: {} }, { answers: {} }], scores: {} };
  const a = { ...start, rounds: [{ answers: { A: 1 } }, { answers: {} }], scores: { A: 1 } };
  const b = { ...start, rounds: [{ answers: { B: 2 } }, { answers: {} }], scores: { B: 1 } };
  const both = mergeGameState('trivia', a, b, 'B');
  assert.deepEqual(both.rounds[0].answers, { A: 1, B: 2 });
  assert.deepEqual(both.scores, { A: 1, B: 1 });
  // A late answer never pulls the game back a round.
  assert.equal(mergeGameState('wyr', { ...a, currentRound: 1 }, b, 'B').currentRound, 1);
  // Turn based games are saved as they are.
  assert.equal(mergeGameState('chess', a, b, 'B'), b);
});

test('both fleets survive when both captains lock in together', () => {
  const empty = { phase: 'placing', fleets: {}, shots: {}, currentTurn: 'A' };
  const a = { ...empty, fleets: { A: { locked: true } }, shots: { A: [] } };
  const b = { ...empty, fleets: { B: { locked: true } }, shots: { B: [] } };
  const m = mergeGameState('battleship', a, b, 'B');
  assert.equal(m.phase, 'playing');
  assert.deepEqual(Object.keys(m.fleets).sort(), ['A', 'B']);
});

test('hangman keeps both letters and notices a finished word', () => {
  const s = { round: 1, entry: { word: 'hi' }, guessedLetters: [], wrongCount: 0, maxWrong: 6, roundResult: null, scores: {} };
  const m = mergeGameState('hangman', { ...s, guessedLetters: ['h'], lastCorrectBy: 'A' }, { ...s, guessedLetters: ['i'], lastCorrectBy: 'B' }, 'B');
  assert.equal(m.roundResult, 'won');
  assert.deepEqual(m.scores, { B: 1 });
  const lost = mergeGameState('hangman', { ...s, guessedLetters: ['q', 'w', 'e'] , wrongCount: 3 }, { ...s, guessedLetters: ['r', 't', 'y'], wrongCount: 3 }, 'B');
  assert.equal(lost.roundResult, 'lost');
});

test('a handle becomes a working link', () => {
  assert.equal(socialUrl('Instagram', '@my.brand'), 'https://www.instagram.com/my.brand');
  assert.equal(socialUrl('TikTok', '@brand'), 'https://www.tiktok.com/@brand');
  assert.equal(socialUrl('Facebook', 'facebook.com/brand'), 'https://facebook.com/brand');
  assert.equal(socialUrl('Facebook', 'https://fb.com/x'), 'https://fb.com/x');
});

test('a comma or quote in a search stays inside the search', () => {
  assert.equal(containsAny(['city'], 'Austin, TX'), 'city.ilike."%Austin, TX%"');
  assert.equal(containsAny(['a', 'b'], '5"'), 'a.ilike."%5\\"%",b.ilike."%5\\"%"');
  assert.equal(containsAny(['a'], '50%'), 'a.ilike."%50\\\\%%"');
});

test('a full stop after a link is not part of the link', () => {
  assert.deepEqual(parseCurrent('See https://mitypeapp.com/wave. Nice (https://a.co/b)!').links, ['https://mitypeapp.com/wave', 'https://a.co/b']);
  const s = segmentBody('Go https://a.co/b, now');
  assert.deepEqual(s.map((x) => x.url ?? x.text), ['Go ', 'https://a.co/b', ', now']);
});
