// Tests for the terrace games: trashcan pong, cornhole and horseshoes. Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

const P = await import('../app/lobby/games/yardPhysics.ts');
const R = await import('../app/lobby/games/yardRules.ts');
const S = await import('../app/lobby/games/gameStore.ts');
const T = await import('../app/lobby/throwPose.ts');
const L = await import('../app/lobby/gardenLayout.ts');
const { hitSound } = await import('../app/lobby/games/yardSound.ts');
const { resultFor } = await import('../app/lobby/games/results.ts');
const { STATIONS, stationNear } = await import('../app/lobby/games/stations.ts');

const all = [true, true, true, true, true, true];
/** Luck that is the same every time the tests run. */
const dice = (seed) => {
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  return () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r());
};
const board = (seat, on = 'board') => ({ seat, x: 25.3, z: -19.2, yaw: 0, on, up: 0 });
const ring = (seat) => ({ seat, x: P.STAKE.x, z: P.STAKE.z, yaw: 0, up: 0 });
const shoe = (seat, gap) => ({ seat, x: P.STAKE.x + 0.085 + 0.0265 + gap, z: P.STAKE.z, yaw: 0, up: 0 });

test('every throw starts at the hand, ends at rest, and is the same for everyone', () => {
  for (const seat of [0, 1]) {
    const plays = [
      ['pong', () => P.throwBall(seat, { ...P.firstAim('pong', seat), spin: 0 }, all, true)],
      ['cornhole', () => P.throwBag(seat, { ...P.firstAim('cornhole', seat), spin: 0.2 }, [])],
      ['horseshoes', () => P.throwShoe(seat, { ...P.firstAim('horseshoes', seat), spin: 0.1 }, [])],
    ];
    for (const [kind, play] of plays) {
      const a = play(); const b = play();
      assert.deepEqual(a, b, kind);
      const { data, count, objs } = a.sim;
      assert.equal(data.length, count * objs * P.STRIDE);
      assert.ok(data.every(Number.isFinite));
      const from = P.letGo(kind, seat);
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(data[i] - from[i]) < 1e-3);
      // no jumps from one picture to the next, and at rest at the end
      let last = 0;
      for (let i = 1; i < count; i++) {
        last = Math.hypot(...[0, 1, 2].map((k) => data[i * P.STRIDE + k] - data[(i - 1) * P.STRIDE + k]));
        assert.ok(last < 0.3, `${kind} jumps ${last} at ${i}`);
      }
      assert.ok(last < 0.02, `${kind} ends still`);
      assert.ok(count > 60 && count < 480);
    }
  }
});

test('a throw timed in the gold usually does well, and a bad one does not', () => {
  const luck = dice(7);
  const rate = (bar) => {
    const n = { can: 0, hole: 0, ringer: 0 };
    for (let i = 0; i < 160; i++) {
      // (at a can in the back row: a long throw at the front one may find another behind it)
      const c = P.cansFor(i % 2)[i % 3];
      if (P.throwBall(i % 2, P.wander('pong', i % 2, c, bar, luck), all, true).can !== null) n.can++;
      const bags = P.throwBag(i % 2, P.wander('cornhole', i % 2, P.firstAim('cornhole', i % 2), bar, luck), []).bags;
      if (bags[0].on === 'hole') n.hole++;
      if (P.throwShoe(i % 2, P.wander('horseshoes', i % 2, P.firstAim('horseshoes', i % 2), bar, luck), []).ringer) n.ringer++;
    }
    return { can: n.can / 160, hole: n.hole / 160, ringer: n.ringer / 160 };
  };
  const good = rate(0); const bad = rate(0.95); const weak = rate(-0.95);
  assert.ok(good.can > 0.85 && good.hole > 0.45 && good.hole < 0.9 && good.ringer > 0.35 && good.ringer < 0.85, JSON.stringify(good));
  for (const b of [bad, weak]) assert.ok((b === weak || b.can < 0.2) && b.hole < 0.2 && b.ringer < 0.25, JSON.stringify(b));
});

test('a ball only goes in a can that is there, and never through the other player', () => {
  const aim = { ...P.firstAim('pong', 0), spin: 0 };
  assert.equal(P.throwBall(0, aim, all, false).can, 5);
  assert.notEqual(P.throwBall(0, aim, [true, true, true, true, true, false], false).can, 5);
  const them = P.THROW_SPOTS.pong[1];
  const { sim } = P.throwBall(0, { x: them.x, z: them.z + 0.6, spin: 0 }, all.map(() => false), true);
  for (let i = 0; i < sim.count; i++) {
    const [x, y, z] = sim.data.slice(i * P.STRIDE, i * P.STRIDE + 3);
    if (y < 1.6) assert.ok(Math.hypot(x - them.x, z - them.z) > 0.3);
  }
});

test('bags can be pushed, stack, and slide into the hole', () => {
  const block = { seat: 1, x: 25.3, z: -19.5, yaw: 0, on: 'board', up: 0 };
  const { bags } = P.throwBag(0, { x: 25.3, z: -19.3, spin: 0 }, [block]);
  assert.equal(bags.length, 2);
  assert.ok(bags[0].z < block.z || bags[0].on === 'hole', 'the one in the way moved up the board');
  for (const b of bags) if (b.on === 'board') assert.ok(P.bagPlace(b).y > 0.1);
  assert.equal(P.throwBag(0, { x: 27, z: -17, spin: 0 }, []).bags[0].on, 'ground');
});

test('ringers and near shoes are told apart', () => {
  assert.ok(P.isRinger(ring(0)));
  assert.ok(!P.isRinger(shoe(0, 0.05)));
  assert.ok(Math.abs(P.shoeGap(shoe(0, 0.05)) - 0.05) < 0.01);
  // the stake just outside the two tips is not a ringer
  assert.ok(!P.isRinger({ x: P.STAKE.x, z: P.STAKE.z - 0.12, yaw: 0 }));
});

test('cornhole: only the difference counts, and the winner of a round goes first', () => {
  assert.deepEqual(R.bagPoints([board(0), board(0, 'hole'), board(1), board(1, 'ground')], 2), [4, 1]);
  let s = R.newCornhole(2);
  const order = [];
  const lies = [];
  for (let i = 0; i < 8; i++) {
    order.push(s.turn);
    lies.push(board(s.turn, s.turn === 1 ? 'hole' : 'board'));
    s = R.afterBag(s, [...lies]);
  }
  assert.deepEqual(order, [0, 1, 0, 1, 0, 1, 0, 1]);
  assert.deepEqual(s.score, [0, 8]);
  assert.equal(s.turn, 1); assert.equal(s.round, 2); assert.ok(s.clear);
  assert.deepEqual(R.lying(s.clear, s.bags), []);
  // on to the end
  for (let guard = 0; guard < 60 && s.winner === null; guard++) s = R.afterBag({ ...s, bags: R.lying(s.clear, s.bags) }, [...R.lying(s.clear, s.bags), board(s.turn, s.turn === 1 ? 'hole' : 'ground')]);
  assert.equal(s.winner, 1);
  assert.ok(s.score[1] >= R.CORNHOLE_TO);
  assert.equal(R.afterBag(s, [board(0)]), s);
});

test('horseshoes: ringers cancel, the closest counts one, both closest count two', () => {
  assert.deepEqual(R.shoePoints([ring(0), ring(1), shoe(0, 0.02), shoe(1, 0.06)], 2), [1, 0]);
  assert.deepEqual(R.shoePoints([ring(0), shoe(1, 0.02), ring(0), shoe(1, 0.4)], 2), [6, 1]);
  assert.deepEqual(R.shoePoints([shoe(0, 0.02), shoe(1, 0.1), shoe(0, 0.05), shoe(1, 0.12)], 2), [2, 0]);
  assert.deepEqual(R.shoePoints([shoe(0, 0.4), shoe(1, 0.5)], 2), [0, 0]);
  assert.deepEqual(R.shoePoints([ring(0), shoe(0, 0.02)], 1), [4]);
});

test('pong: cans come out, turns alternate, first to clear them wins, alone it counts throws', () => {
  let s = R.newPong(2);
  s = R.afterBall(s, 5);
  assert.equal(R.canLeft(s, 0), 5); assert.equal(s.turn, 1);
  s = R.afterBall(s, null);
  assert.equal(R.canLeft(s, 1), 6); assert.equal(s.turn, 0);
  for (const c of [0, 1, 2, 3, 4]) { s = R.afterBall(s, c); if (s.winner === null) s = R.afterBall(s, null); }
  assert.equal(s.winner, 0);
  let one = R.newPong(1);
  for (const c of [0, null, 1, 2, 3, 4, 5]) one = R.afterBall(one, c);
  assert.equal(one.winner, 0);
  assert.match(one.message, /7 throws/);
});

test('someone leaving never stops a game', () => {
  assert.equal(R.skipPong(R.newPong(2)).turn, 1);
  assert.equal(R.skipPong(R.newPong(1)), null);
  let s = R.newCornhole(2);
  for (let i = 0; i < 8; i++) s = R.skipRounds(s);
  assert.equal(s.round, 2);
  let g = S.newGameFor('horseshoes', 2);
  g = S.skipTurn(g);
  assert.equal(g.s.turn, 1);
});

test('games are shared whole, and nonsense from the network is ignored', () => {
  const out = [];
  const a = new S.GameStore('a'); const b = new S.GameStore('b');
  a.setSender((m) => { out.push(m); b.receive(JSON.parse(JSON.stringify(m)), 'a'); });
  b.setSender((m) => a.receive(JSON.parse(JSON.stringify(m)), 'b'));
  a.setPresent(['b']); b.setPresent(['a']);
  for (const kind of ['pong', 'cornhole', 'horseshoes']) {
    const id = `${kind}-1`;
    assert.equal(a.join(id), 0); assert.equal(b.join(id), 1);
    a.restart(id);
    a.change(id, (t) => {
      const aim = { ...P.firstAim(kind, 0), spin: 0 }; const g = t.game;
      const s = kind === 'pong' ? R.afterBall(g.s, P.throwBall(0, aim, all, true).can) : kind === 'cornhole' ? R.afterBag(g.s, P.throwBag(0, aim, []).bags) : R.afterShoe(g.s, P.throwShoe(0, aim, []).shoes);
      return { ...t, game: { ...g, s, toss: { n: 1, seat: 0, aim, before: kind === 'pong' ? all : [], was: [0, 0], someone: true } } };
    });
    assert.deepEqual(b.getSnapshot()[id], a.getSnapshot()[id]);
    assert.equal(S.turnSeat(b.getSnapshot()[id]), 1);
    const good = b.getSnapshot()[id];
    for (const spoil of [
      (t) => { t.game.toss.aim.x = 'far'; }, (t) => { t.game.toss.aim.x = 1e9; }, (t) => { t.game.s.players = 9; }, (t) => { t.game.s.turn = 5; },
      (t) => { t.game.toss.before = 'x'; }, (t) => { t.game.toss.seat = 4; }, (t) => { t.game.s.message = null; },
    ]) {
      const t = JSON.parse(JSON.stringify(good)); t.seq += 1; spoil(t);
      b.receive({ t: 'state', table: t }, 'a');
      assert.equal(b.getSnapshot()[id], good);
    }
  }
});

test('a win counts for the winner, practice alone does not', () => {
  const t = (s, players) => ({ id: 'pong-1', kind: 'pong', players, game: { kind: 'pong', s: { ...s, winner: 0 }, toss: null }, seq: 1, by: 'a' });
  assert.equal(resultFor(t(R.newPong(2), ['a', 'b']), 'a').won, true);
  assert.equal(resultFor(t(R.newPong(2), ['a', 'b']), 'b').won, false);
  assert.equal(resultFor(t(R.newPong(1), ['a', '']), 'a').won, false);
});

test('players stand clear of everything, and can start a game from anywhere on its court', () => {
  for (const [kind, spots] of Object.entries(P.THROW_SPOTS)) {
    for (const s of spots) {
      assert.ok(L.clearance(s.x, s.z) > 0.3, `${kind} ${L.clearance(s.x, s.z)}`);
      assert.equal(stationNear(s.x, s.z)?.kind, kind);
    }
    const a = L.GAME_AREAS[kind];
    assert.equal(stationNear((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2)?.kind, kind);
  }
  // none can be reached from inside the club or from the main path
  for (const x of [0, 6, 11, 14, 20, 26, 32]) assert.ok(!P.isYard(stationNear(x, 0)?.kind ?? ''));
  assert.equal(new Set(STATIONS.map((s) => s.id)).size, STATIONS.length);
});

test('the throw is one smooth movement and lets go at the right moment', () => {
  for (const kind of ['pong', 'cornhole', 'horseshoes']) {
    let was = T.throwPose(kind, -T.FETCH, true);
    let back = Infinity; let front = -Infinity; let top = -Infinity; let backAt = 0; let topAt = 0;
    for (let t = -T.FETCH; t < T.REST[kind] + 0.1; t += 1 / 60) {
      const p = T.throwPose(kind, t, true);
      const moved = Math.hypot(...p.hand.map((v, i) => v - was.hand[i]));
      assert.ok(moved < 0.36, `${kind} hand jumps ${moved.toFixed(2)} at ${t.toFixed(2)}`);
      for (const k of ['lean', 'twist', 'up', 'fwd', 'step', 'lift', 'heelR']) assert.ok(Math.abs(p[k] - was[k]) < 0.09, `${kind} ${k} at ${t.toFixed(2)}`);
      if (t > 0) { if (p.hand[2] < back) { back = p.hand[2]; backAt = t; } if (p.hand[1] > top) { top = p.hand[1]; topAt = t; } front = Math.max(front, p.step); }
      was = p;
    }
    // the hand finishes high, after letting go
    assert.ok(topAt > T.RELEASE[kind], kind);
    if (kind !== 'pong') {
      // back past the hip first, then a step with the other foot, down before it lets go
      assert.ok(back < -0.5 && backAt < T.RELEASE[kind] - 0.2, kind);
      assert.ok(front > 0.35);
      assert.ok(T.throwPose(kind, T.RELEASE[kind], true).lift < 0.01);
    }
  }
});

test('the knocks are never harsh', () => {
  for (const kind of ['rim', 'can', 'in', 'grass', 'board', 'slide', 'hole', 'ground', 'stake', 'sand', 'shoe']) for (const take of [0, 1, 2]) {
    const d = hitSound(kind, 44100, take);
    assert.ok(d.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.85), kind);
    assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d[d.length - 1]) < 0.01, kind);
  }
});

test('crickets are heard now and then outside, never all the time', async () => {
  const { bugs } = await import('../app/lobby/gardenAudio.ts');
  for (const roll of [0, 0.5, 1]) {
    const b = bugs(roll);
    assert.ok(b.wait >= 45 && b.sings < 4, 'long quiet, short song');
    assert.ok(bugs(roll, true).wait >= 10);
  }
});
