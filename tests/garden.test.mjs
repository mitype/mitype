// Tests for the terrace: where people can walk, the way through the door and
// round the furniture, the seats, the wish lanterns and the sound outside.
// Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

const math = await import('../app/lobby/lobbyMath.ts');
const garden = await import('../app/lobby/gardenLayout.ts');
const club = await import('../app/lobby/clubLayout.ts');
const wishes = await import('../app/lobby/wishes.ts');
const path = await import('../app/lobby/forestPath.ts');
const { ROOM, OUTSIDE, clampToRoom, decodePose, isOutside } = math;

const BODY = 0.3;
const wall = (x, z, pad) => x > 12 - pad && x < 12.5 + pad && (z < garden.GARDEN_DOOR.z0 + pad || z > garden.GARDEN_DOOR.z1 - pad);
const hits = (x, z, pad) => garden.clearance(x, z) < pad || wall(x, z, pad);

test('people can walk in the club, through the door and outside, but not through the wall', () => {
  assert.deepEqual(clampToRoom(12, 0, 0), [12, 0]);          // in the doorway
  assert.deepEqual(clampToRoom(18, 0, 0), [18, 0]);          // out on the path
  assert.deepEqual(clampToRoom(23.5, -4, 0), [23.5, -4]);    // on the deck
  const [wx, wz] = clampToRoom(12, 5, 0);                    // inside the wall: pushed to one side
  assert.ok(Math.abs(wx - 12) >= 0.59 && wz === 5);
  const [fx] = clampToRoom(100, 3, 0);
  assert.equal(fx, OUTSIDE.x1);
  // the terrace runs beside the first part of the game room, then ends at its fence
  assert.deepEqual(clampToRoom(11.3, 18, 0), [11.3, 18]);
  assert.equal(clampToRoom(12.0, 18, 0)[0], ROOM.walkHalfWidth);
  assert.deepEqual(clampToRoom(36, -19, 0), [36, -19]);
});

test('someone out on the terrace stays there for everyone else', () => {
  const p = decodePose({ x: 22.4, z: -5, r: 1, a: 'i' });
  assert.equal(p.x, 22.4);
  assert.equal(p.z, -5);
  assert.ok(isOutside(22.4) && !isOutside(11.4) && !isOutside(-11));
});

test('the walking limits match the terrace and its door', () => {
  assert.ok(OUTSIDE.x0 > garden.GARDEN_DOOR.x && OUTSIDE.x1 < garden.TERRACE.x1);
  assert.ok(OUTSIDE.z0 > garden.TERRACE.z0 && OUTSIDE.z1 < garden.TERRACE.z1);
  assert.ok(OUTSIDE.doorHalf + BODY <= garden.GARDEN_DOOR.z1 + 1e-9);
  assert.equal(garden.GARDEN_DOOR.x, ROOM.halfWidth);
});

test('the door is clear of the lounge sofas and private booths', async () => {
  const { BOOTH_ZONES } = await import('../app/lobby/socialMath.ts');
  for (const l of club.LOUNGES) assert.ok(Math.abs(l.sofa.z) - club.SOFA_SIZE.w / 2 > garden.GARDEN_DOOR.z1);
  for (const b of BOOTH_ZONES) if (b.id.startsWith('lounge')) assert.ok(b.z0 >= garden.GARDEN_DOOR.z1 || b.z1 <= garden.GARDEN_DOOR.z0);
});

test('every seat outside can be reached and stood up from', () => {
  const ids = new Set();
  for (const s of garden.TERRACE_SEATS) {
    assert.ok(!ids.has(s.id)); ids.add(s.id);
    assert.ok(!hits(s.exitX, s.exitZ, BODY - 0.06), `${s.id} stands up into something`);
    assert.deepEqual(clampToRoom(s.exitX, s.exitZ, 0), [s.exitX, s.exitZ]);
    assert.ok(club.SEATS.some((c) => c.id === s.id));
    // clear of the neighbours
    for (const o of garden.TERRACE_SEATS) if (o !== s) assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > 0.7, `${s.id} and ${o.id}`);
  }
});

test('the deck is raised, and its steps climb smoothly', () => {
  const { DECK, DECK_STEPS } = garden;
  assert.equal(club.floorHeightAt(23.5, -4), DECK.height);
  assert.equal(club.floorHeightAt(16, 4), 0);
  let last = 0;
  for (let z = DECK.z1 + DECK_STEPS.depth * 2; z >= DECK.z1; z -= 0.05) {
    const h = club.floorHeightAt(23.4, z);
    assert.ok(h >= last - 1e-9 && h - last < 0.02); last = h;
  }
});

test('walks between areas go through the door and round the furniture', () => {
  const inside = [[8, 0], [3, 2], [0, 18], [-7, 0.6]];
  const outside = [[14.6, 0.2], [17, -6], [23, 5], [23, 1.5], [22, -3], [30.1, 11], [34.2, 0], [16.4, -15], [25.3, -15], [36.5, -14], [23, -9.8], [30, -19], [32.5, 4], ...garden.TERRACE_SEATS.map((s) => [s.exitX, s.exitZ])];
  const check = (a, b) => {
    const path = [{ x: a[0], z: a[1] }, ...garden.walkRoute(a[0], a[1], b[0], b[1]), { x: b[0], z: b[1] }];
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1]; const q = path[i];
      const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.08);
      for (let k = 0; k <= n; k++) {
        const x = p.x + ((q.x - p.x) * k) / n; const z = p.z + ((q.z - p.z) * k) / n;
        if (x > 11.9) assert.ok(!hits(x, z, 0.2), `${a} to ${b} bumps into something at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      }
    }
  };
  for (const a of inside) for (const b of outside) { check(a, b); check(b, a); }
  for (const a of outside) for (const b of outside) check(a, b);
  assert.deepEqual(garden.walkRoute(0, 0, 3, 3), []);
});

test('a wish lantern fills, lifts off, clears the trees and drifts away', () => {
  const l = { x: 36, y: 1.12, z: 1, seed: 0.4 };
  const start = wishes.lanternAt(l, 0);
  assert.ok(start.glow === 0 && start.full === 0);
  assert.ok(Math.abs(wishes.lanternAt(l, 2).y - l.y) < 0.05);
  let last = 0;
  for (let t = 3; t < wishes.RISE_TIME; t += 0.5) {
    const p = wishes.lanternAt(l, t);
    assert.ok(p.y > last - 0.03, `drops at ${t}`); last = p.y;
  }
  assert.ok(last > 20);
  assert.ok(wishes.lanternAt(l, wishes.LANTERN_LIFE).glow < 0.01);
  // nothing hangs over the wish circle
  for (const st of garden.STRINGS) for (let t = 0; t <= 1; t += 0.05) {
    const x = st.a[0] + (st.b[0] - st.a[0]) * t; const z = st.a[2] + (st.b[2] - st.a[2]) * t;
    assert.ok(Math.hypot(x - garden.WISH.x, z - garden.WISH.z) > garden.WISH.r + 1);
  }
});

test('a wish lantern crosses the treetops and follows the river, never jumping or touching the water', () => {
  for (const seed of [0, 0.21, 0.4, 0.77, 1]) {
    const l = { x: 36, y: 1.12, z: 1, seed };
    let was = wishes.lanternAt(l, 0);
    for (let t = 0.25; t <= wishes.LANTERN_LIFE; t += 0.25) {
      const p = wishes.lanternAt(l, t);
      assert.ok(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) < 0.8, `jumps at ${t}`);
      if (t > 8) assert.ok(p.y > 2, `too low at ${t}`);
      // above the trees until it is over open water
      const over = Math.min(...path.RIVER_LINE.map((q) => Math.hypot(q.x - p.x, q.z - p.z) - q.w));
      if (p.z > 14 && over > 0.6) assert.ok(p.y > 6, `${p.y} among the trees at ${t}`);
      was = p;
    }
    assert.ok(Math.hypot(was.x - 103, was.z - 94) < 8);
  }
  for (let i = 0; i < wishes.HOUSE_LANTERNS; i++) for (let k = 0; k < 400; k++) { const p = wishes.houseLantern(i, 1.79e12 + k * 1000); assert.ok(p.y > 1.8 && p.glow >= 0 && p.glow <= 1); }
});
test('lanterns from other people are checked', () => {
  const ok = { x: 36, y: 1.2, z: 1, s: 0.5 };
  const first = wishes.lanternFrom(ok, 'ann', 1000, []);
  assert.ok(first && !first.mine);
  assert.equal(wishes.lanternFrom({ ...ok, x: 16 }, 'ann', 1000, []), null);
  assert.equal(wishes.lanternFrom({ ...ok, y: 40 }, 'ann', 1000, []), null);
  assert.equal(wishes.lanternFrom({ ...ok, z: NaN }, 'ann', 1000, []), null);
  assert.equal(wishes.lanternFrom({ ...ok, s: 'x' }, 'ann', 1000, []), null);
  assert.equal(wishes.lanternFrom(ok, 'ann', 3000, [first]), null);      // too soon
  assert.ok(wishes.lanternFrom(ok, 'bob', 3000, [first]));
  let sky = [];
  for (let i = 0; i < 40; i++) sky = wishes.withLantern(sky, { ...first, id: `${i}`, at: 1000 + i });
  assert.equal(sky.length, wishes.MAX_LANTERNS);
  assert.equal(sky.at(-1).id, '39');
  assert.equal(wishes.withLantern(sky, { ...first, id: 'late', at: 1e6 }).length, 1);
});

test('wishes are tidied and wrapped to fit the paper', () => {
  assert.equal(wishes.cleanWish('  see \n the   world '), 'see the world');
  assert.equal([...wishes.cleanWish('a'.repeat(200))].length, wishes.WISH_LENGTH);
  assert.deepEqual(wishes.wishLines('see the whole wide world'), ['see the whole', 'wide world']);
  assert.deepEqual(wishes.wishLines(''), []);
});

test('at any volume setting the music outside is quieter than inside, but never lost on the terrace', async () => {
  const { musicOutside } = await import('../app/lobby/gardenAudio.ts');
  const { outdoorGain } = await import('../app/lobby/lobbyAudio.ts');
  for (const v of [0.1, 0.22, 0.5, 0.8, 1]) {
    const inside = outdoorGain(v, false, 1);
    assert.ok(Math.abs(inside - v * v) < 1e-9);
    let last = inside;
    for (let x = 13; x < 42; x += 1) { const g = outdoorGain(v, false, musicOutside(x, 0).level); assert.ok(g <= last + 1e-9, `${v} at ${x}`); last = g; }
    assert.ok(last > inside * 0.2 && last < inside * 0.75);
  }
  assert.equal(outdoorGain(0.5, true, 1), 0);
  assert.equal(outdoorGain(0.5, false, 0), 0);
});
test('the music is full inside and fades across the terrace', async () => {
  const { musicOutside } = await import('../app/lobby/gardenAudio.ts');
  assert.deepEqual(musicOutside(0, 0), { level: 1, cutoff: 20000 });
  const door = musicOutside(13, 0); const mid = musicOutside(18, 0); const gate = musicOutside(30, 10);
  assert.ok(door.level > mid.level && mid.level > gate.level && gate.level > 0.02 && gate.level < 0.3);
  // faint, never silent, right across the terrace
  for (let x = 13; x < 42; x += 2) for (let z = -21; z < 12; z += 3) assert.ok(musicOutside(x, z).level > 0.15);
  assert.ok(door.cutoff > mid.cutoff && mid.cutoff >= gate.cutoff);
});

test('a cup put down outside lands on the table, the deck or the ground', async () => {
  const { placeCup, cleanCups } = await import('../app/lobby/clubCups.ts');
  assert.equal(placeCup(16.5, 6.4, 0).y, garden.LOUNGE_TABLE.h);
  assert.equal(placeCup(22.5, -4, 0).y, garden.DECK.height);
  const c = placeCup(23, 5, 0);
  assert.equal(c.y, 0);
  assert.equal(placeCup(36.6, 8.9, 0).y, garden.QUIET.table.h);
  assert.equal(cleanCups([{ id: 'a', k: 'coffee', ...c }]).length, 1);
  assert.equal(cleanCups([{ id: 'a', k: 'coffee', x: 60, y: 0, z: 0 }]).length, 0);
});

test('the games have room to play and are well apart', () => {
  const areas = Object.values(garden.GAME_AREAS);
  for (const a of areas) {
    assert.ok(a.x1 - a.x0 >= 4 && a.z1 - a.z0 >= 10);
    assert.ok(a.x0 > garden.TERRACE.x0 && a.x1 < garden.TERRACE.x1 && a.z0 > garden.TERRACE.z0);
    for (const b of areas) if (a !== b) assert.ok(Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1) >= 4);
  }
});

test('wishes are made at the wish circle', () => {
  assert.ok(garden.inWishCircle(34.2, 0) && garden.inWishCircle(36, 2));
  assert.ok(!garden.inWishCircle(16, 0) && !garden.inWishCircle(30, 0));
});

test('a lantern lit anywhere in the circle, facing any way, is accepted by everyone else', () => {
  for (let r = 0; r <= garden.WISH.r + 0.1; r += 0.6) for (let a = 0; a < 6.3; a += 0.4) for (let b = 0; b < 6.3; b += 0.4) {
    const x = garden.WISH.x + Math.cos(a) * r + Math.cos(b) * 2;
    const z = garden.WISH.z + Math.sin(a) * r + Math.sin(b) * 2;
    assert.ok(wishes.lanternFrom({ x, y: 1.2, z, s: 0.5 }, 'someone', 1000, []));
  }
});

test('a tap outside stops at the first thing it touches', () => {
  const aim = (from, to) => {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const l = Math.hypot(...d);
    return garden.touchOutside(...from, d[0] / l, d[1] / l, d[2] / l);
  };
  // each seat, tapped from two steps in front of it, seats you there or right beside it
  for (const s of garden.TERRACE_SEATS) {
    const eye = [s.x + Math.sin(s.r) * 2.2, 1.62 + garden.terraceHeightAt(s.x, s.z), s.z + Math.cos(s.r) * 2.2];
    const t = aim(eye, [s.x, s.height, s.z]);
    assert.ok(t, s.id);
    const best = garden.TERRACE_SEATS.map((q) => Math.hypot(q.x - t.x, q.z - t.z)).sort((a, b) => a - b)[0];
    assert.ok(best < 1.1, `${s.id} ${best}`);
  }
  // a wall is not walked through, and open lawn is just the ground
  const wall = aim([23.6, 1.62, -12], [23.6, 1, -5]);
  assert.ok(wall.solid && wall.z < -8.7);
  assert.equal(aim([30, 1.62, 0], [33, 0, 3.4]).solid, false);
});
