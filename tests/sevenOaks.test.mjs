// Tests for the Seven Oaks club features. Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

const events = await import('../app/lobby/clubEvents.ts');
const perks = await import('../app/lobby/clubPerks.ts');
const social = await import('../app/lobby/socialMath.ts');
const trivia = await import('../app/lobby/trivia.ts');
const results = await import('../app/lobby/games/results.ts');
const look = await import('../app/lobby/avatarLook.ts');

const at = (iso) => Date.parse(iso);

test('Friday night runs at 7 PM Pacific, winter and summer', () => {
  // Friday 11 December 2026, 7:10 PM PST
  const s = events.eventStatus(at('2026-12-12T03:10:00Z'));
  assert.equal(s.live, true);
  assert.equal(Math.round(s.minutesIn), 10);
  assert.deepEqual(s.parts.map((p) => p.key), ['trivia']);
  // 7:45 PM: bowling and DJ night
  assert.deepEqual(events.eventStatus(at('2026-12-12T03:45:00Z')).parts.map((p) => p.key), ['bowling', 'dj']);
  // Thursday 8 PM: 23 hours to go
  const before = events.eventStatus(at('2026-12-11T04:00:00Z'));
  assert.equal(before.live, false);
  assert.equal(Math.round(before.startsIn), 23 * 60);
  // Friday 10 July 2026, 7:00 PM PDT
  assert.equal(events.eventStatus(at('2026-07-11T02:00:30Z')).live, true);
  // over at 10 PM
  assert.equal(events.eventStatus(at('2026-12-12T06:00:00Z')).live, false);
});

test('reminders go out in the hour before the night starts', () => {
  assert.equal(events.reminderWindow(at('2026-12-12T02:50:00Z')), true); // 6:50 PM
  assert.equal(events.reminderWindow(at('2026-12-12T01:50:00Z')), false); // 5:50 PM
  assert.equal(events.reminderWindow(at('2026-12-12T03:05:00Z')), false); // already on
  assert.equal(events.partLive(at('2026-12-12T03:05:00Z'), 'trivia'), true);
});

test('start times read naturally', () => {
  assert.equal(events.startsInText(0), 'now');
  assert.equal(events.startsInText(1), 'in 1 minute');
  assert.equal(events.startsInText(12), 'in 12 minutes');
  assert.equal(events.startsInText(130), 'in 2 hours');
  assert.equal(events.startsInText(3 * 1440), 'in 3 days');
});

test('perks unlock at their goals', () => {
  const s = perks.cleanStats({ visit_days: 3, games: 5, wins: 2.9, extra: 'x' });
  assert.deepEqual(s, { visit_days: 3, games: 5, wins: 2 });
  assert.deepEqual([...perks.earned(s)].sort(), ['gold-tag', 'neon']);
  assert.deepEqual(perks.cleanStats(null), perks.NO_STATS);
  assert.deepEqual(perks.newlyEarned({ visit_days: 9, games: 0, wins: 2 }, { visit_days: 10, games: 0, wins: 3 }).map((p) => p.id), ['green-tag', 'drink']);
  assert.deepEqual(perks.progressOf(perks.PERKS[0], { visit_days: 7, games: 0, wins: 0 }), [3, 3]);
});

test('private booths keep voices and chat inside', () => {
  assert.equal(social.boothAt(11.0, 3), 'lounge-1');
  assert.equal(social.boothAt(7.75, -3.6), 'lounge-0');
  assert.equal(social.boothAt(9.4, 19.5), 'corner-0');
  assert.equal(social.boothAt(-4.9, 19.5), 'corner-1');
  assert.equal(social.boothAt(0, 0), null);
  // the doorway and spawn points stay outside every booth
  for (let x = -1.3; x <= 1.3; x += 0.1) assert.equal(social.boothAt(x, 19.5), null);
  assert.equal(social.canHear(0, 0, 2, 2), true);
  assert.equal(social.canHear(11, 3, 8, 3), true);
  assert.equal(social.canHear(11, 3, 6, 3), false);
  assert.equal(social.canHear(9.4, 19.5, -4.9, 19.5), false);
});

test('conversation tables show different topics, changing weekly', () => {
  const week = 7 * 86400000;
  const a = social.topicsFor(at('2026-12-10T12:00:00Z'));
  assert.equal(a.length, social.TOPIC_TABLES.length);
  assert.equal(new Set(a.map((t) => t.title)).size, a.length);
  const b = social.topicsFor(at('2026-12-10T12:00:00Z') + week);
  assert.notDeepEqual(a.map((t) => t.title), b.map((t) => t.title));
  assert.ok(a[0].starters.includes(social.starterFor(a[0], Date.now())));
});

test('guide trails point at the destination', () => {
  const trail = social.guideTrail(0, 19, 0, 10);
  assert.ok(trail.length > 3);
  assert.ok(trail.every((p) => Math.abs(p.x) < 1e-9 && p.z < 19 && p.z > 10));
  assert.ok(Math.abs(Math.abs(trail[0].r) - Math.PI) < 1e-9);
  assert.deepEqual(social.guideTrail(0, 0, 0.2, 0), []);
});

test('a tap finds the nearest person under it', () => {
  const people = [
    { id: 'far', footX: 200, footY: 300, headX: 200, headY: 250, depth: 12, pxPerMetre: 30 },
    { id: 'near', footX: 210, footY: 420, headX: 210, headY: 180, depth: 4, pxPerMetre: 130 },
  ];
  assert.equal(social.personAt(people, 205, 280), 'near');
  assert.equal(social.personAt(people.slice(0, 1), 205, 280), 'far');
  assert.equal(social.personAt(people, 600, 280), null);
  assert.equal(social.personAt(people, 210, 40), null);
});

test('trivia rounds keep the same clock on every screen', () => {
  const round = { start: 1000000, seed: 42 };
  assert.equal(trivia.phaseAt(round, 1000000).kind, 'intro');
  const q0 = trivia.phaseAt(round, 1000000 + trivia.INTRO_MS + 10);
  assert.equal(q0.kind, 'question');
  assert.equal(q0.q, 0);
  const r0 = trivia.phaseAt(round, 1000000 + trivia.INTRO_MS + trivia.ANSWER_MS + 10);
  assert.equal(r0.kind, 'reveal');
  const last = trivia.phaseAt(round, 1000000 + trivia.INTRO_MS + trivia.QUESTIONS_PER_ROUND * trivia.QUESTION_MS - 1);
  assert.equal(last.kind, 'reveal');
  assert.equal(last.q, trivia.QUESTIONS_PER_ROUND - 1);
  assert.equal(trivia.phaseAt(round, 1000000 + trivia.ROUND_MS - 1).kind, 'results');
  assert.equal(trivia.phaseAt(round, 1000000 + trivia.ROUND_MS).kind, 'over');
  assert.equal(trivia.questionOpens(round, 2), 1000000 + trivia.INTRO_MS + 2 * trivia.QUESTION_MS);
});

test('trivia questions are the same for the same seed, all different', () => {
  const a = trivia.questionsFor(7);
  const b = trivia.questionsFor(7);
  assert.equal(a.length, trivia.QUESTIONS_PER_ROUND);
  assert.deepEqual(a, b);
  assert.equal(new Set(a.map((q) => q.q)).size, a.length);
  assert.notDeepEqual(trivia.questionsFor(8).map((q) => q.q), a.map((q) => q.q));
});

test('trivia scoring rewards right and fast, and hides answers until revealed', () => {
  assert.equal(trivia.pointsFor(false, 100), 0);
  assert.equal(trivia.pointsFor(true, 0), 150);
  assert.equal(trivia.pointsFor(true, trivia.ANSWER_MS), 100);
  const qs = trivia.questionsFor(3);
  const answers = new Map([
    ['ana', [{ q: 0, choice: qs[0].correctIndex, ms: 0 }, { q: 1, choice: qs[1].correctIndex, ms: 0 }]],
    ['ben', [{ q: 0, choice: (qs[0].correctIndex + 1) % 4, ms: 0 }, { q: 0, choice: qs[0].correctIndex, ms: 0 }]],
  ]);
  const board = trivia.scoreboard(answers, qs, 0);
  assert.deepEqual(board, [{ id: 'ana', points: 150, right: 1 }, { id: 'ben', points: 0, right: 0 }]);
  assert.equal(trivia.scoreboard(answers, qs, 1)[0].points, 300);
  assert.equal(trivia.revealedThrough({ kind: 'question', q: 3, msLeft: 1 }), 2);
  assert.equal(trivia.revealedThrough({ kind: 'reveal', q: 3, msLeft: 1 }), 3);
});

test('trivia messages from other devices are checked', () => {
  assert.deepEqual(trivia.cleanAnswer({ q: 2, a: 1, ms: 3000.4 }), { q: 2, choice: 1, ms: 3000 });
  assert.equal(trivia.cleanAnswer({ q: 9, a: 1, ms: 0 }), null);
  assert.equal(trivia.cleanAnswer({ q: 1, a: 4, ms: 0 }), null);
  assert.equal(trivia.cleanAnswer({ q: 1, a: 1, ms: -5 }), null);
  const now = 5_000_000;
  assert.deepEqual(trivia.cleanRound({ start: now + 5000, seed: 9 }, now), { start: now + 5000, seed: 9 });
  assert.equal(trivia.cleanRound({ start: now + 60000, seed: 9 }, now), null);
  assert.equal(trivia.cleanRound({ start: now - trivia.ROUND_MS - 1, seed: 9 }, now), null);
  const night = 10_000_000;
  const r = trivia.eventRound(night, night + trivia.ROUND_MS * 2 + 5);
  assert.equal(r.start, night + trivia.ROUND_MS * 2);
  assert.deepEqual(trivia.eventRound(night, night + trivia.ROUND_MS * 2 + 900), r);
});

const table = (kind, players, game) => ({ id: 't', kind, players, game, seq: 3, by: '' });

test('finished games count for perks and the bowling board', () => {
  const rolls = [new Array(20).fill(4), new Array(20).fill(3)];
  const bowl = table('bowling', ['me', 'you', '', ''], { kind: 'bowling', s: { rolls, turn: 0, standing: new Array(10).fill(true), message: '', finished: true }, ball: null });
  assert.deepEqual(results.resultFor(bowl, 'me'), { won: true, bowling: 80, versus: true });
  assert.deepEqual(results.resultFor(bowl, 'you'), { won: false, bowling: 60, versus: true });
  assert.equal(results.resultFor(bowl, 'someone else'), null);
  const solo = table('bowling', ['me', '', '', ''], { kind: 'bowling', s: { rolls: [new Array(20).fill(4)], turn: 0, standing: [], message: '', finished: true }, ball: null });
  assert.deepEqual(results.resultFor(solo, 'me'), { won: false, bowling: 80, versus: false });
  const playing = table('bowling', ['me', 'you', '', ''], { kind: 'bowling', s: { rolls: [[4], []], turn: 0, standing: [], message: '', finished: false }, ball: null });
  assert.equal(results.resultFor(playing, 'me'), null);
  const darts = table('darts', ['you', 'me'], { kind: 'darts', s: { scores: [40, 0], turn: 1, dart: 1, turnStart: 0, hits: [], winner: 1, message: '' }, dart: null });
  assert.equal(results.resultFor(darts, 'me').won, true);
  const house = table('darts', ['house', 'me'], { kind: 'darts', s: { scores: [40, 0], turn: 1, dart: 1, turnStart: 0, hits: [], winner: 1, message: '' }, dart: null });
  assert.equal(results.resultFor(house, 'me').won, false);
});

test('looks carry earned name tags, neon colours and the house drink', () => {
  const l = look.cleanLook({ c: 'megan', top: '#FF2E8F', tag: 'gold', drink: 'oaks' });
  assert.deepEqual(l, { c: 'megan', top: '#ff2e8f', tag: 'gold', drink: 'oaks' });
  assert.deepEqual(look.cleanLook({ c: 'megan', tag: 'rainbow', drink: 'soda' }), { c: 'megan' });
  assert.notEqual(look.lookKey({ c: 'megan' }), look.lookKey({ c: 'megan', tag: 'green' }));
  assert.ok(look.swatchesFor('top', true).length > look.swatchesFor('top', false).length);
});

const cups = await import('../app/lobby/clubCups.ts');
const voice = await import('../app/lobby/clubVoice.ts');
const layout = await import('../app/lobby/clubLayout.ts');

test('a drink put down lands on the nearest table, the counter, or the floor', () => {
  const bar = cups.placeCup(-8.6, 0.5, 0);
  assert.equal(bar.y, layout.BAR.height);
  assert.ok(bar.x <= layout.BAR.x1 && bar.x >= layout.BAR.x0);
  const high = cups.placeCup(-4.6, 1.9, 0);
  assert.equal(high.y, 1.06);
  assert.ok(Math.hypot(high.x + 4.6, high.z - 1.0) < 0.42);
  // open floor, facing the stage (yaw 0 looks toward -z): just in front of your feet
  const floor = cups.placeCup(0, 10, 0);
  assert.equal(floor.y, 0);
  assert.ok(Math.abs(floor.z - 9.55) < 1e-9 && Math.abs(floor.x) < 1e-9);
  // a second cup does not land on top of the first
  const first = { id: 'a', k: 'coffee', ...floor };
  const second = cups.placeCup(0, 10, 0, [first]);
  assert.ok(Math.hypot(second.x - first.x, second.z - first.z) >= 0.11);
});

test('Bunny serves on the customer side of the counter, level with you', () => {
  const s = cups.servedSpot(1.2);
  assert.equal(s.y, layout.BAR.height);
  assert.ok(s.x > layout.BAR.x0 && s.x < layout.BAR.x1);
  assert.ok(Math.abs(s.z - 1.2) < 1e-9);
  assert.equal(cups.servedSpot(40).z, layout.BAR.z1 - 0.3);
  assert.ok(cups.SERVE_FROM_X < s.x);
});

test('cups: reach, the limit of three, and checks on shared cups', () => {
  const list = [{ id: 'a', k: 'water', x: 0, y: 0, z: 0 }, { id: 'b', k: 'oaks', x: 3, y: 0, z: 0 }];
  assert.equal(cups.cupNear(list, 0.5, 0.5).id, 'a');
  assert.equal(cups.cupNear(list, 1.5, 1.5), null);
  let mine = [];
  for (let i = 0; i < 5; i++) mine = cups.withCup(mine, { id: `c${i}`, k: 'coffee', x: i, y: 0, z: 0 });
  assert.deepEqual(mine.map((c) => c.id), ['c2', 'c3', 'c4']);
  assert.deepEqual(cups.cleanCups([{ id: 'x', k: 'lemonade', x: 1.234, y: 0.4, z: 2, s: true }, { id: 'y', k: 'soda', x: 0, y: 0, z: 0 }, { id: 'z', k: 'coffee', x: 99, y: 0, z: 0 }]),
    [{ id: 'x', k: 'lemonade', x: 1.234, y: 0.4, z: 2, s: true }]);
  assert.deepEqual(cups.cleanCups('nope'), []);
  assert.deepEqual(cups.wireCup({ id: 'q', k: 'oaks', x: 1.23456, y: 1.08, z: -2.0001 }), { id: 'q', k: 'oaks', x: 1.23, y: 1.08, z: -2 });
});

test('the staff pick the most natural voices: a British host, a warm American Bunny', () => {
  assert.ok(voice.rankVoice('Microsoft Ryan Online (Natural) - English (United Kingdom)', 'en-GB', 'host') > voice.rankVoice('Daniel', 'en-GB', 'host'));
  assert.ok(voice.rankVoice('Daniel (Enhanced)', 'en-GB', 'host') > voice.rankVoice('Daniel', 'en-GB', 'host'));
  assert.ok(voice.rankVoice('Daniel', 'en-GB', 'host') > voice.rankVoice('Samantha', 'en-US', 'host'));
  assert.ok(voice.rankVoice('Samantha', 'en-US', 'bunny') > voice.rankVoice('Fred', 'en-US', 'bunny'));
  assert.ok(voice.rankVoice('Ava (Premium)', 'en-US', 'bunny') > voice.rankVoice('Samantha', 'en-US', 'bunny'));
  assert.equal(voice.rankVoice('Thomas', 'fr-FR', 'host'), 0);
  assert.equal(voice.spoken('@ana_maria.r'), 'ana maria r');
});
