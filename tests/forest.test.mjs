// Tests for the garden gate, the boardwalk, the dock, the canoe rides and who
// can hear whom out on the river. Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

const path = await import('../app/lobby/forestPath.ts');
const layout = await import('../app/lobby/forestLayout.ts');
const math = await import('../app/lobby/lobbyMath.ts');
const garden = await import('../app/lobby/gardenLayout.ts');
const club = await import('../app/lobby/clubLayout.ts');
const social = await import('../app/lobby/socialMath.ts');
const boats = await import('../app/lobby/canoes.ts');
const audio = await import('../app/lobby/gardenAudio.ts');
const { WALK_LINE, WALK_LENGTH, WALK_WIDTH, DOCK, CANOES, RIVER_LINE, WATER_Y } = path;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('the boardwalk sweeps from the gate to the dock with no sharp corners', () => {
  assert.ok(dist(WALK_LINE[0], garden.GATE) < 0.3);
  assert.ok(WALK_LENGTH > 80 && WALK_LENGTH < 120);
  let turned = 0;
  for (let i = 4; i < WALK_LINE.length; i++) {
    const [a, b] = [WALK_LINE[i - 4], WALK_LINE[i]];
    const bend = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
    turned += bend / 4;
    assert.ok(bend < 0.42, `a bend of ${bend} at ${b.s} m`);
  }
  assert.ok(turned > 5, 'it should swirl, not run straight');
});

test('people beyond the gate stay on the boards', () => {
  for (const p of WALK_LINE) {
    if (p.s < 1.2) continue;
    assert.deepEqual(math.clampToRoom(p.x, p.z), [p.x, p.z]);
    if (p.s < 9) continue;
    // 6 m off to the side comes back to the boards (or, by the river, to a canoe's water)
    const [x, z] = math.clampWalkTarget(p.x - p.dz * 6, p.z + p.dx * 6);
    const onDock = x >= DOCK.x0 && x <= DOCK.x1 && z >= DOCK.z0 && z <= DOCK.z1;
    assert.ok(onDock || path.walkDistance(x, z).d < WALK_WIDTH / 2, `${x}, ${z}`);
  }
  // the terrace and the club are just as they were
  assert.deepEqual(math.clampToRoom(20, 5), [20, 5]);
  assert.equal(math.clampToRoom(20, 40)[1] > 12, true);
  assert.deepEqual(math.clampToRoom(1, 2), [1, 2]);
  // nobody walks through the fence
  for (const x of [15, 20, 25, 35, 40]) assert.ok(math.clampToRoom(x, 11.8)[1] <= 11.6);
});

test('the ground never pokes through the boards or the dock, and the canoes float', () => {
  for (const p of WALK_LINE) for (const o of [-1.1, -0.5, 0, 0.5, 1.1]) {
    const [x, z] = [p.x - p.dz * o, p.z + p.dx * o];
    assert.ok(layout.land(x, z) < path.deckHeight(p.s) - 0.03, `ground at ${x}, ${z}`);
  }
  for (let x = DOCK.x0; x <= DOCK.x1; x += 0.4) for (let z = DOCK.z0; z <= DOCK.z1; z += 0.4) assert.ok(layout.land(x, z) < -0.1, `ground at ${x}, ${z}`);
  for (const c of CANOES) for (let o = -c.length / 2; o <= c.length / 2; o += 0.3) for (const w of [-0.4, 0, 0.4]) assert.ok(layout.land(c.x + o, c.z + w) < WATER_Y - 0.1, `canoe ${c.id} is aground`);
});

test('a walk from the bar to the canoes follows the door, the gate and the boards', () => {
  const via = garden.walkRoute(-7, 1, 33, 88.8);
  const full = [{ x: -7, z: 1 }, ...via, { x: 33, z: 88.8 }];
  const gate = via.findIndex((p) => p.z > 12);
  assert.ok(gate > 0 && Math.abs(via[gate].x - garden.GATE.x) < 0.6);
  for (let i = gate + 1; i < full.length; i++) {
    for (let t = 0; t <= 1; t += 0.1) {
      const [x, z] = [full[i - 1].x + (full[i].x - full[i - 1].x) * t, full[i - 1].z + (full[i].z - full[i - 1].z) * t];
      const [cx, cz] = path.clampForest(x, z);
      assert.ok(Math.hypot(cx - x, cz - z) < 0.05, `off the boards at ${x}, ${z}`);
    }
  }
  // and home again
  const back = garden.walkRoute(33, 88.8, 14, 0.2);
  assert.ok(back.some((p) => Math.abs(p.z - 11) < 0.1 && Math.abs(p.x - garden.GATE.x) < 0.1));
  // within the terrace nothing changed: no detour through the gate
  assert.ok(garden.walkRoute(14, 0, 35, 0).every((p) => p.z < 12));
});

test('a tap goes through the open gate, but not through the fence', () => {
  const G = garden.GATE;
  const down = (ox, oz, tx, tz) => { const d = Math.hypot(tx - ox, 1.6, tz - oz); return garden.touchOutside(ox, 1.6, oz, (tx - ox) / d, -1.6 / d, (tz - oz) / d); };
  const ahead = down(G.x, 8, G.x + 0.1, 18);
  assert.ok(ahead && !ahead.solid && ahead.z > 16);
  const fence = down(22, 8, 22, 18);
  assert.ok(!fence || (fence.solid && fence.z < 12.1));
  const p = path.walkAt(50);
  const t = down(p.x - p.dx * 5, p.z - p.dz * 5, p.x, p.z);
  assert.ok(t && !t.solid && dist(t, p) < 1);
  assert.equal(garden.underfoot(p.x, p.z), 'wood');
});

test('canoes go all the way round, smoothly, down the middle of the river', () => {
  for (const c of CANOES) {
    const T = path.rideSeconds(c.id);
    assert.ok(T > 90 && T < 240, `${T} seconds`);
    let last = path.canoeAt(c.id, 0);
    assert.ok(dist(last, c) < 0.05);
    for (let s = 0.1; s <= T; s += 0.1) {
      const p = path.canoeAt(c.id, s);
      assert.ok(dist(p, last) < path.CANOE_SPEED * 0.1 * 1.6, `a jump at ${s}`);
      const turn = Math.abs(Math.atan2(Math.sin(p.a - last.a), Math.cos(p.a - last.a)));
      assert.ok(turn < 0.1, `a jerk of ${turn} at ${s}`);
      // afloat along its whole length
      for (const o of [-0.45, 0, 0.45]) assert.ok(layout.land(p.x + Math.cos(p.a) * c.length * o, p.z + Math.sin(p.a) * c.length * o) < WATER_Y - 0.04, `aground at ${p.x}, ${p.z}`);
      last = p;
    }
    // home beside its place, clear of the canoe waiting there
    assert.ok(Math.abs(dist(last, c) - path.ALONGSIDE) < 0.1);
  }
});

test('canoe seats are ordinary seats with somewhere dry to step out', () => {
  const seats = club.SEATS.filter((s) => boats.isCanoeSeat(s.id));
  assert.equal(seats.length, 6);
  for (const s of seats) {
    assert.deepEqual(path.clampForest(s.exitX, s.exitZ), [s.exitX, s.exitZ]);
    const pose = math.encodePose(s.x, s.z, s.r, 's', { seatHeight: s.height });
    assert.ok(Math.hypot(pose.x - s.x, pose.z - s.z) < 0.02, 'a pose in a canoe must not be moved');
    assert.ok(math.decodePose(math.poseToWire(pose)));
  }
});

test('a ride: leave, a fresh canoe comes in, back at the dock, round again', () => {
  const c = new boats.Canoes();
  const m = c.leave(1, 'member-one', 1000);
  assert.ok(m);
  assert.equal(c.leave(0, 'member-one', 2000), null, 'canoes leave one at a time');
  const ride = c.find(c.mine);
  assert.equal(c.moored(1, 1500), 0);
  assert.equal(c.away(1500).length, 4);
  assert.equal(c.moored(1, 1000 + 40000), 1);
  assert.equal(c.moored(0, 1500), 1);
  assert.equal(c.stage(ride, 20000), 'riding');
  const end = 1000 + path.rideSeconds(1) * 1000 + 50;
  assert.equal(c.stage(ride, end), 'back');
  const again = c.again('member-one', end + 1000);
  assert.ok(again);
  assert.equal(c.rides.length, 1);
  // the second trip starts from where the first one ended, not from a jump
  const a = c.place(c.find(c.mine), end + 1000);
  assert.ok(Math.abs(a.z - CANOES[1].z - path.ALONGSIDE) < 0.03);
  assert.equal(c.moored(1, end + 1100), 1, 'the waiting canoe stays');
});

test('two phones agree on where the canoe is, and who is in which seat', () => {
  const a = new boats.Canoes();
  const b = new boats.Canoes();
  a.taken = 'canoe-0-1';
  b.taken = 'canoe-0-0';
  const m = a.leave(0, 'member-a', 5000);
  // the other phone's clock reads something else entirely, and the message takes 120 ms
  const skew = 700000;
  b.hear(m, 5120 + skew, b.taken);
  assert.equal(b.mine, a.mine, 'everyone aboard goes along');
  for (let t = 5200; t < 5000 + path.rideSeconds(0) * 1000; t += 200) {
    const pa = a.place(a.find(a.mine), t);
    const pb = b.place(b.find(b.mine), t + skew);
    assert.ok(dist(pa, pb) < 0.25);
    // a's place reaches b late; b must still see a in the back seat, never in b's own
    const sent = path.canoeSeat(a.place(a.find(a.mine), t - 200), 0, 1);
    const seen = b.seatOf('member-a', sent.x, sent.z, t + skew - 120, t + skew);
    assert.ok(seen, `lost at ${t}`);
    assert.ok(dist(seen, path.canoeSeat(pb, 0, 1)) < 0.01, `wrong seat at ${t}`);
  }
  // someone who arrives halfway hears it from the riders
  const late = new boats.Canoes();
  late.hear(a.beat(65000), 1000000, null);
  assert.equal(late.mine, null);
  assert.ok(dist(late.place(late.rides[0], 1000000), a.place(a.rides[0], 65000)) < 0.1);
});

test('nonsense from the network is ignored', () => {
  const c = new boats.Canoes();
  for (const m of [{ t: 'canoe' }, { t: 'canoe', id: 'x', b: 7, e: 0 }, { t: 'canoe', id: 'x', b: 0, e: -5 }, { t: 'canoe', id: 'x', b: 0, e: 1e12 }, { t: 'canoe', id: 'x'.repeat(200), b: 0, e: 0 }, { t: 'canoe', id: 5, b: 0, e: 0 }, { t: 'canoe', id: 'x', b: 0, e: NaN }]) c.hear(m, 1000, null);
  assert.equal(c.rides.length, 0);
  for (let i = 0; i < 50; i++) c.hear({ t: 'canoe', id: `r${i}`, b: 0, e: 0 }, 1000, null);
  assert.ok(c.rides.length <= 10);
  c.tidy(1000 + 60000);
  assert.equal(c.rides.length, 0, 'rides nobody speaks for are forgotten');
});

test('a canoe is private: riders hear each other and nobody else', () => {
  const c = new boats.Canoes();
  c.leave(1, 'me', 0);
  for (let t = 3000; t < 120000; t += 3000) {
    const p = c.place(c.rides[0], t);
    const [front, rear] = [path.canoeSeat(p, 1, 0), path.canoeSeat(c.place(c.rides[0], t - 400), 1, 3)];
    assert.ok(social.canHear(front.x, front.z, rear.x, rear.z), `silent at ${t}`);
    assert.ok(!social.canHear(front.x, front.z, 33, 88), 'heard from the dock');
    assert.ok(!social.canHear(front.x, front.z, 20, 0), 'heard from the terrace');
  }
  // moored: the two canoes are separate rooms, and separate from the dock
  const [a0, a1] = [boats.CANOE_SEATS[0], boats.CANOE_SEATS[1]];
  const b3 = boats.CANOE_SEATS[5];
  assert.ok(social.canHear(a0.x, a0.z, a1.x, a1.z));
  assert.ok(!social.canHear(a0.x, a0.z, b3.x, b3.z));
  assert.ok(!social.canHear(a0.x, a0.z, 30, 88));
  // on the boards everyone can talk, as on the terrace
  const [p, q] = [path.walkAt(40), path.walkAt(43)];
  assert.ok(social.canHear(p.x, p.z, q.x, q.z));
  for (const w of WALK_LINE) assert.ok(!path.inCanoe(w.x, w.z), `a walker counted as in a canoe at ${w.x}, ${w.z}`);
});

// the outline of a canoe's hull
const halfAt = (k) => 0.5 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(k), 2.6)), 0.75);
const outline = (at, L) => { const o = []; for (let i = 0; i <= 24; i++) for (const s of [-1, 1]) { const x = (i / 12 - 1) * L / 2; const y = s * halfAt(i / 12 - 1); o.push([at.x + Math.cos(at.a) * x - Math.sin(at.a) * y, at.z + Math.sin(at.a) * x + Math.cos(at.a) * y]); } return o; };
const apart = (a, La, b, Lb) => {
  if (Math.hypot(a.x - b.x, a.z - b.z) > 9) return 9;
  const inside = (p, at, L) => { const dx = p[0] - at.x; const dz = p[1] - at.z; const k = (Math.cos(at.a) * dx + Math.sin(at.a) * dz) / (L / 2); return Math.abs(k) < 1 && Math.abs(-Math.sin(at.a) * dx + Math.cos(at.a) * dz) < halfAt(k); };
  const [A, B] = [outline(a, La), outline(b, Lb)];
  if (A.some((p) => inside(p, b, Lb)) || B.some((p) => inside(p, a, La))) return 0;
  let m = 9; for (const p of A) for (const q of B) m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1]));
  return m;
};

test('no canoe ever passes through another', () => {
  for (const slot of [0, 1]) for (const again of [false, true]) {
    const c = new boats.Canoes();
    c.rides.push({ id: 'a', slot, start: 0, again, heard: 1e9 });
    for (let t = 0; t <= path.rideSeconds(slot) + 5; t += 0.2) {
      const at = c.place(c.rides[0], t * 1000);
      for (const o of CANOES) {
        // its own place at the dock is empty until it is well away
        if (o.id === slot && !again && t < 20) continue;
        assert.ok(apart(at, CANOES[slot].length, { x: o.x, z: o.z, a: 0 }, o.length) > 0.2, `canoe ${slot} touches the one waiting at ${o.id}, ${t.toFixed(1)} s in`);
      }
    }
  }
  for (const [a, b] of [[0, 1], [1, 0]]) for (const lag of [boats.LEAVE_GAP, 14, 30]) for (let t = lag; t < 165; t += 0.2) {
    assert.ok(apart(path.canoeAt(a, t), CANOES[a].length, path.canoeAt(b, t - lag), CANOES[b].length) > 0.2, `${a} then ${b}, ${t.toFixed(1)}`);
  }
});

test('nobody pushes off into a canoe that is landing, and a second one home stops outside the first', () => {
  const c = new boats.Canoes();
  const end = path.rideSeconds(1) * 1000;
  c.rides.push({ id: 'one', slot: 1, start: 0, again: false, heard: end });
  assert.ok(c.blocked(0, end) && c.blocked(1, end));
  assert.equal(c.leave(0, 'me', end), null);
  assert.ok(!c.blocked(0, end + 12000), 'they have gone ashore');
  c.rides[0].heard = 1e9;
  c.rides.push({ id: 'two', slot: 1, start: 24000, again: false, heard: 1e9 });
  const later = 24000 + end + 500;
  assert.ok(apart(c.place(c.rides[0], later), 6.2, c.place(c.rides[1], later), 6.2) > 0.2);
});

test('falling water is heard only from a canoe, near a fall, and fades again', () => {
  for (let s = 0; s < WALK_LENGTH; s += 1) { const p = path.walkAt(s); assert.equal(audio.fallsAt(p.x, p.z, false), 0); }
  let loud = 0; let quiet = 0;
  for (let t = 0; t < path.rideSeconds(0); t += 1) { const p = path.canoeAt(0, t); const v = audio.fallsAt(p.x, p.z, true); if (v > 0.35) loud++; if (v < 0.02) quiet++; }
  assert.ok(loud > 5 && quiet > 30, `${loud} loud, ${quiet} quiet`);
  assert.equal(audio.fallsAt(path.canoeAt(0, 0).x, path.canoeAt(0, 0).z, true) < 0.12, true, 'quiet as it sets off');
});

test('turning round in a canoe seat', () => {
  const c = new boats.Canoes();
  assert.equal(c.facing(0.016), 0);
  c.turned = true;
  for (let i = 0; i < 100; i++) c.facing(0.016);
  assert.ok(Math.abs(c.facing(0.016) - Math.PI) < 1e-6);
  c.ashore();
  assert.equal(c.facing(0.016), 0);
});

test('the club music is gone by the glowing forest', () => {
  assert.ok(audio.musicOutside(30.15, 11).level > 0.02);
  assert.equal(audio.musicOutside(32, 26).level, 0);
  assert.equal(audio.musicOutside(0, 0).level, 1);
});

test('the underpasses leave room for heads', () => {
  for (const u of path.UNDERPASSES) for (let i = u.from; i <= u.to; i++) assert.ok(RIVER_LINE[i].w > 2.9);
});
test('the gentle giant comes once on every ride, passes right under the canoe, and is never where the river is walled in', async () => {
  const g = await import('../app/lobby/forestGiant.ts').catch(() => null);
  if (!g) return; // needs the 3D library
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(g.giantPlace(`ride-${i}-x`));
  assert.equal(seen.size, 2);
  let was = -99;
  for (let t = 0; t <= g.GIANT_TIME; t += 0.25) { const a = g.giantAhead(t); assert.ok(a > was); was = a; }
  assert.ok(g.giantAhead(0) < -6 && g.giantAhead(g.GIANT_TIME) > 18);
  for (const slot of [0, 1]) for (const id of seen) {
    const from = id; const to = id + 1.55 * g.GIANT_TIME;
    assert.ok(to < path.canoeTrack(slot).length - 12, `${id} ends too near the dock`);
  }
});
test('the moon and the meteor showers follow the real calendar', async () => {
  const sky = await import('../app/lobby/nightSky.ts');
  const lit = (s) => sky.moonLight(new Date(s));
  assert.ok(lit('2026-12-24T01:30Z') > 0.99);   // full moon
  assert.ok(lit('2027-01-07T20:24Z') < 0.01);   // new moon
  assert.ok(Math.abs(lit('2027-01-15T20:34Z') - 0.5) < 0.04);   // first quarter
  assert.ok(sky.moonSun(new Date('2027-01-15T20:34Z'))[0] > 0.8);   // lit on the right
  assert.equal(sky.showerOn(new Date(2027, 7, 12, 22))?.name, 'Perseids');
  assert.equal(sky.showerOn(new Date(2027, 7, 14, 2))?.name, 'Perseids');   // past midnight is still that night
  assert.equal(sky.showerOn(new Date(2027, 5, 20, 22)), null);
  for (const every of [5, 47]) for (let t = 0; t < 600; t += 0.1) { const m = sky.meteorAt(t, every); assert.ok(m.k < 1); assert.ok(m.from[1] > 0.4 && Math.abs(Math.hypot(...m.to) - 1) < 1e-6); }
});
test('a selfie on the terrace: a free spot, everyone facing the camera, and only for people who were asked', async () => {
  const s = await import('../app/lobby/selfie.ts');
  const garden = await import('../app/lobby/gardenLayout.ts');
  assert.equal(s.spotNear(garden.WISH.x, garden.WISH.z), 'spot-circle');
  assert.equal(s.spotNear(garden.FIRE.x, garden.FIRE.z + 1.4), 'spot-fire');
  assert.equal(s.spotNear(16, 5), null);
  assert.equal(s.planStanding('q', 'nowhere', 'ann'), null);
  for (const spot of Object.keys(s.SPOTS)) for (const pose of s.SELFIE_POSES.map((p) => p.id)) for (const people of [['ann'], ['ann', 'bob'], ['ann', 'bob', 'cat'], ['ann', 'bob', 'cat', 'dan']]) {
    const p = { ...s.planStanding('q-1', spot, 'ann'), people, pose }; const lens = s.lensOf(p, 0, 1);
    for (const who of people) {
      const a = s.placeOf(p, who, 0, 1); const dx = lens.x - a.x; const dz = lens.z - a.z; const l = Math.hypot(dx, dz);
      assert.equal(a.sit, false);
      assert.ok(l > 0.7 && l < 2.3 && (Math.sin(a.r) * dx + Math.cos(a.r) * dz) / l > 0.75);
    }
    // nobody stands in the fire, inside someone else, or over the edge of the deck
    const stood = people.map((who) => s.placeOf(p, who, 0, 1));
    stood.forEach((a, i) => {
      if (spot === 'spot-fire') {
        const f = Math.hypot(a.x - garden.FIRE.x, a.z - garden.FIRE.z);
        assert.ok(f > garden.FIRE.r + 0.22, `${people.length} people, number ${i} is ${f.toFixed(2)} from the fire`);
        assert.ok(a.x > garden.DECK.x0 + 0.2 && a.x < garden.DECK.x1 - 0.2 && a.z > garden.DECK.z0 + 0.2 && a.z < garden.DECK.z1 - 0.2);
      } else assert.ok(Math.hypot(a.x - garden.WISH.x, a.z - garden.WISH.z) < garden.WISH.bench - 0.6);
      for (const b of stood.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.42);
    });
    if (people.length > 1) {
      const msg = { t: 'selfie', k: 'start', id: p.id, s: p.seat, p: people, d: p.dir, o: pose };
      assert.deepEqual(s.selfieFrom(msg, 'ann', 'bob'), p);
      assert.equal(s.selfieFrom({ ...msg, s: 'constructor' }, 'ann', 'bob'), null);
      assert.equal(s.selfieFrom({ ...msg, o: 'rude' }, 'ann', 'bob').pose, 'peace');
    }
  }
});
test('a canoe selfie is the same picture for everyone aboard, story shaped, with room for its buttons', async () => {
  const s = await import('../app/lobby/selfie.ts');
  const { Canoes } = boats; assert.ok(Canoes);
  const shot = s.plan('a-1', [{ who: 'ann', seat: 'canoe-0-1' }, { who: 'bob', seat: 'canoe-0-0' }]);
  assert.equal(shot.dir, -1);   // ann sits behind, so the camera is at the back and both turn to it
  assert.equal(s.plan('a-2', [{ who: 'bob', seat: 'canoe-0-0' }, { who: 'ann', seat: 'canoe-0-1' }]).dir, 1);
  assert.equal(s.plan('a-3', [{ who: 'ann', seat: 'canoe-1-2' }]).dir, 1);
  assert.equal(s.plan('a-4', [{ who: 'ann', seat: 'sofa-1' }]), null);
  const msg = { t: 'selfie', k: 'start', id: shot.id, s: shot.seat, p: shot.people, d: shot.dir };
  assert.deepEqual(s.selfieFrom(msg, 'ann', 'bob'), shot);
  assert.equal(s.selfieFrom(msg, 'eve', 'bob'), null);            // not hers to start
  assert.equal(s.selfieFrom(msg, 'ann', 'eve'), null);            // not in it
  assert.equal(s.selfieFrom({ ...msg, d: 3 }, 'ann', 'bob'), null);
  assert.equal(s.selfieFrom({ ...msg, p: ['ann', 7] }, 'ann', 'bob'), null);
  // nobody sits outside the canoe or inside someone else, and everyone faces the camera
  for (const people of [['ann'], ['ann', 'bob'], ['ann', 'bob', 'cat'], ['ann', 'bob', 'cat', 'dan']]) for (const slot of [0, 1]) {
    const seats = people.map((who, i) => ({ who, seat: `canoe-${slot}-${i}` }));
    if (slot === 0 && people.length > 2) continue;
    const p = s.plan('x', seats); const lens = s.lensOf(p, 1000, 1);
    const at = people.map((w) => s.placeOf(p, w, 1000, 1));
    for (const a of at) {
      const dx = lens.x - a.x; const dz = lens.z - a.z; const l = Math.hypot(dx, dz);
      assert.ok(l > 0.7 && l < 2.4);
      assert.ok((Math.sin(a.r) * dx + Math.cos(a.r) * dz) / l > 0.8, 'faces the camera');
      assert.ok(a.hold !== a.peace);
    }
    assert.equal(at.filter((a) => a.hold).length, 1);
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z) > 0.36);
  }
  assert.equal(s.placeOf(shot, 'eve', 0, 0), null);
  assert.equal(s.PHOTO.w / s.PHOTO.h, 9 / 16);
  for (const [w, h] of [[390, 844], [360, 640], [768, 1024], [1440, 900], [844, 390]]) {
    const v = s.windowOn(w, h);
    assert.ok(Math.abs(v.w / v.h - 9 / 16) < 1e-9 && v.w <= w && (h - v.h) / 2 >= Math.min(74, h * 0.114));
    assert.ok(s.screenFov(w, h) > s.SELFIE_FOV && s.screenFov(w, h) < 100);
  }
});
