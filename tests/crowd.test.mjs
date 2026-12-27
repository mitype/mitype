// A full room, played out: many devices, slow and lossy messages, boats going
// round, people arriving late and dropping out. Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

const boats = await import('../app/lobby/canoes.ts');
const path = await import('../app/lobby/forestPath.ts');
const crowd = await import('../app/lobby/crowd.ts');

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function dice(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

/** One evening at the dock. Returns what went wrong, and how busy it was. */
function evening({ people, seed, minutes, loss = 0.03 }) {
  const rnd = dice(seed);
  const wires = []; const order = new Map(); const bad = []; const since = new Map(); let blips = 0; let most = 0; let sent = 0; let rides = 0; const kinds = new Set();
  const all = Array.from({ length: people }, (_, i) => ({ id: `${String.fromCharCode(97 + i)}member-${i}`, skew: rnd() * 1e6, c: new boats.Canoes(), seen: new Map(), here: i < people - 3, seat: null, rest: rnd() * 60, beatAt: rnd() * 5, posed: -9, aboardAt: 0, plan: 0 }));
  const say = (from, msg, t) => { for (const d of all) if (d !== from && d.here) { sent++; if (rnd() > loss) { const k = `${from.id}>${d.id}`; const at = Math.max((order.get(k) ?? 0) + 0.01, t + 50 + rnd() * 250); order.set(k, at); wires.push({ to: d, from, msg, at }); }; } };
  // a message takes a moment, and one in thirty is lost: only what stays wrong is a fault
  const wrong = (d, t, what) => {
    const key = `${d.id} ${what.replace(/[\d.]+ m off/, 'off')}`; const w = since.get(key);
    if (!w || t - w.last > 1000) { since.set(key, { first: t, last: t }); blips++; return; }
    w.last = t;
    if (t - w.first >= 7000) bad.push(`${t}: ${key}`);
  };
  const spot = (d, t) => { const p = d.c.seatNow(d.seat, t + d.skew); return p; };
  for (let t = 0; t < minutes * 60000; t += 100) {
    // someone new now and then, and one who loses the connection
    if (t === 60000 * 2) for (const d of all) if (!d.here) { d.here = true; d.came = t; d.rest = t / 1000 + 25; }
    if (t === 60000 * 3) { const d = all.find((x) => x.seat && x.c.mine); if (d) { d.here = false; d.seat = null; d.c.reset(); for (const o of all) { o.seen.delete(d.id); o.c.release(d.id); } } }
    const due = wires.filter((w) => w.at <= t).sort((a, b) => a.at - b.at);
    if (due.length) wires.splice(0, wires.length, ...wires.filter((w) => w.at > t));
    for (const { to, from, msg } of due) {
      if (!to.here) continue;
      if (msg.pose) to.seen.set(from.id, { pose: { ...msg.pose }, at: t + to.skew }); else to.c.hear(msg, t + to.skew, to.seat);
    }
    for (const d of all) {
      if (!d.here) continue;
      const now = t + d.skew;
      d.c.taken = d.seat;
      const taken = new Set();
      for (const [who, s] of d.seen) { const a = d.c.seatHeld(who); if (s.pose.a === 's' && a) taken.add(a); if (s.pose.a !== 's') d.c.release(who); }
      if (d.seat && t % 300 === 0) {
        for (const [who, s] of d.seen) if (s.pose.a === 's') d.c.seatOf(who, s.pose.x, s.pose.z, s.at, now, s.pose.c);
        const c = d.c.clash(d.id);
        if (c.move) { d.seat = c.to; if (!d.seat) { d.c.ashore(); d.rest = t / 1000 + 5; } d.c.taken = d.seat; }
      }
      for (const [w, at] of d.again ?? []) if (t >= at) { d.again = null; const m = d.c.tell(now); if (m) say(d, m, t); }
      if (!d.seat) {
        if (t / 1000 > d.rest && rnd() < 0.04) {
          const free = boats.CANOE_SEATS.filter((s) => d.c.moored(Number(s.id[6]), now) > 0.98 && !taken.has(s.id));
          if (free.length) { d.seat = free[Math.floor(rnd() * free.length)].id; d.aboardAt = t; d.plan = 4000 + rnd() * 12000; }
        }
      } else if (!d.c.mine) {
        // two in one seat: the higher id moves over (LocalPlayer does this)
        
        if (t - d.aboardAt > d.plan) { const m = d.c.leave(Number(d.seat[6]), d.id, now); if (m) { say(d, m, t); d.again = [[0, t + 900]]; rides++; } }
      } else {
        const r = d.c.find(d.c.mine);
        if (d.c.stage(r, now) === 'back') { if (rnd() < 0.01) { const m = d.c.again(d.id, now); if (m) { say(d, m, t); d.again = [[0, t + 900]]; rides++; } } else if (rnd() < 0.012) { d.c.ashore(); d.seat = null; d.rest = t / 1000 + 10 + rnd() * 40; } }
      }
      if (t / 1000 - d.beatAt > 5) { d.beatAt = t / 1000; d.c.tidy(now); const m = d.c.beat(now); if (m) say(d, m, t); }
      const every = d.seat && !d.c.mine ? 1000 : crowd.heartbeatEvery(people);
      d.c.taken = d.seat;
      const news = (d.said ?? '') !== d.c.aboardAs();
      if (t - d.posed * 1000 > every || news || (d.twice?.length && t > d.twice[0])) { if (news) d.twice = [t + 1000, t + 3000]; else if (d.twice?.length && t > d.twice[0]) d.twice.shift(); d.posed = t / 1000; d.said = d.c.aboardAs(); const p = d.seat ? { ...spot(d, t), a: 's', c: d.said } : { x: 30, z: 60, a: 'i' }; say(d, { pose: { x: p.x, z: p.z, a: p.a, c: p.c ?? '' } }, t); }
    }
    // everyone looks at everyone
    if (t % 1000 === 0) {
      for (const d of all) if (d.here && !(t - d.came < 12000)) {
        const now = t + d.skew; d.c.taken = d.seat;
        for (const slot of [0, 1]) { const n = d.c.shown(slot).length; if (n > boats.MOST_OUT) wrong(d, t, `${n} canoes of one size, more than can be drawn`); }
        most = Math.max(most, d.c.rides.filter((r) => d.c.stage(r, now) === 'riding').length);
        for (const r of d.c.rides) kinds.add(r.slot);
        const spots = [];
        for (const [who, s] of d.seen) {
          const o = all.find((x) => x.id === who);
          if (s.pose.a !== 's') { d.c.release(who); continue; }
          s.sent ??= { x: s.pose.x, z: s.pose.z };
          const seat = d.c.seatOf(who, s.sent.x, s.sent.z, s.at - 120, now, s.pose.c);
          if (!seat) { if (o.c.mine && t - o.aboardAt > 20000) wrong(d, t, `${d.id} cannot place ${who}`); continue; }
          spots.push({ who, seat, held: d.c.seatHeld(who) });
          if (!o.seat || !o.c.mine || !o.here) continue;
          const truth = spot(o, t); const sec = o.c.seconds(o.c.find(o.c.mine), t + o.skew);
          if (sec > 6 && sec < path.rideSeconds(o.c.find(o.c.mine).slot) - 13 && dist(seat, truth) > 0.9) wrong(d, t, `${d.id} sees ${who} ${dist(seat, truth).toFixed(1)} m off`);
          // the same boat hears each other, and nobody else does
          if (d.c.mine && sec > 8) { const me = spot(d, t); const same = d.c.mine === o.c.mine; if (d.c.together(who) !== same && dist(me, seat) < 30) wrong(d, t, `hearing wrong between ${d.id} and ${who}, same boat ${same}`); }
        }
        for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) if (dist(spots[i].seat, spots[j].seat) < 0.3) wrong(d, t, `${spots[i].who} and ${spots[j].who} in one seat`);
      }
    }
  }
  return { bad, blips, most, rides, sent: sent / (minutes * 60), kinds };
}

test('a full room rides for a quarter of an hour: everyone agrees who sits where, and who hears whom', () => {
  for (const [people, seed] of [[4, 5], [6, 1], [12, 2], [24, 3], [24, 4]]) {
    const r = evening({ people, seed, minutes: 12 });
    if (process.env.SHOW) console.log(`${people} people: ${r.rides} rides, up to ${r.most} canoes out, ${r.sent.toFixed(0)} deliveries a second, ${r.blips} blips, ${r.bad.length} faults`, r.bad.slice(0, 4));
    assert.ok(r.bad.length === 0, r.bad.slice(0, 5).join('\n'));
    if (people > 4) assert.ok(r.most >= 2, 'two canoes out at once');
  }
});

test('the room stays inside what the live service carries', () => {
  const load = (n, m) => (1000 / crowd.sendEvery(n, m)) * m * n + (1000 / crowd.heartbeatEvery(n)) * (n - m) * n;
  for (const [n, m] of [[2, 2], [4, 3], [6, 3], [8, 4], [10, 5]]) assert.ok(load(n, m) < 90, `${n} people, ${m} walking: ${load(n, m).toFixed(0)}`);
  assert.ok(load(24, 10) < 220);
  // a handful of people notice nothing
  assert.equal(crowd.sendEvery(3, 3), 200);
  for (let n = 1; n <= 24; n++) assert.ok(crowd.goneAfter(n) > crowd.heartbeatEvery(n) * 2.4);
});
