// Tests for how Seven Oaks fits itself to slow computers. Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const { graphicsOf, strideFor, lighter, COARSEST } = await import('../app/lobby/device.ts');
const { Judge } = await import('../app/lobby/steadyJudge.ts');

test('everyday laptops are told apart from computers with a graphics card', () => {
  const small = ['ANGLE (Intel, Intel(R) UHD Graphics (0x00009B41) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) HD Graphics 620 Direct3D11 vs_5_0 ps_5_0)', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11)', 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'AMD Radeon(TM) Vega 8 Graphics', 'ANGLE (NVIDIA, NVIDIA GeForce MX250 Direct3D11)', 'ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-85 GPU Direct3D11)', 'ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11)'];
  const big = ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'Apple GPU', 'ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 5500M, Unspecified Version)', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11)', 'ANGLE (AMD, AMD Radeon RX 6600 XT Direct3D11)', 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)', ''];
  const none = ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)', 'llvmpipe (LLVM 15.0.7, 256 bits)'];
  for (const n of small) assert.equal(graphicsOf(n), 'small', n);
  for (const n of big) assert.equal(graphicsOf(n), 'big', n);
  for (const n of none) assert.equal(graphicsOf(n), 'none', n);
});

test('everyone walks at the same speed down to 9 pictures a second', () => {
  for (const ms of [8, 16.7, 25, 33, 50, 80, 100, 110]) {
    const speed = (1.7 * strideFor(ms) * Math.min(ms, 1000 / 45)) / ms;
    assert.ok(speed > 1.45 && speed < 2.0, `${ms} ms: ${speed.toFixed(2)}`);
    // never so far in one picture that a wall could be skipped
    assert.ok((Math.min(4 * strideFor(ms), 11) / 45) < 0.25);
  }
});

/** Runs a computer for a while: `cost` says how long it takes to draw one picture. */
function run(cost, ratio, start = { quality: 'high', sharp: 1.5 }, touch = false, seconds = 90) {
  const judge = new Judge(); let w = start; let was = []; let t = 0;
  while (t < seconds * 1000) {
    const ms = cost({ quality: w.quality, dots: w.quality === 'high' || w.sharp >= 1 ? Math.min(Math.max(1, ratio), w.sharp) : w.sharp });
    t += ms;
    const v = judge.see(ms, w.quality === 'high' && Math.min(w.sharp, ratio) > 1.05);
    const back = () => { const at = Math.max(0, was.length - judge.back); if (was[at]) { w = was[at]; was = was.slice(0, at); } };
    if (v === 'undo') back();
    else if (v === 'finer') { if (w.sharp >= ratio || w.sharp >= 2) judge.noMore(v); else { was.push(w); w = { ...w, sharp: Math.min(2, w.sharp + 0.25) }; } }
    else if (v) { const n = lighter(w, ratio, v === 'far', touch); if (n) { was.push(w); w = n; } else if (judge.noMore(v) === 'undo') back(); }
  }
  return { ...w, ms: cost({ quality: w.quality, dots: Math.min(Math.max(ratio, 1), w.sharp) }) };
}
const paced = (ms) => Math.max(16.7, ms);

test('a slow laptop with an ordinary screen gets to a light picture quickly, and stays there', () => {
  // the way it was: 120 ms a picture. Its screen has one dot per point, so "a little less sharp" changed nothing
  const laptop = ({ quality, dots }) => paced((quality === 'high' ? 40 : 14) + (quality === 'high' ? 80 : 34) * dots * dots);
  const soon = run(laptop, 1, undefined, false, 14);
  assert.equal(soon.quality, 'low');
  const later = run(laptop, 1);
  assert.ok(later.ms < 32, `${later.ms}`);
  // so slow that every picture is a pause: those used to be ignored
  const worse = run(({ quality, dots }) => (quality === 'high' ? 60 : 20) + (quality === 'high' ? 340 : 160) * dots * dots, 1, undefined, false, 40);
  assert.equal(worse.quality, 'low');
  assert.ok(worse.sharp <= 0.86);
});

test('good computers keep the full look, and battery saving phones keep theirs', () => {
  assert.deepEqual(run(() => 16.7, 2).quality, 'high');
  const held = run(() => 33.3, 3, { quality: 'low', sharp: 1.5 }, true);
  assert.equal(held.sharp, 1.5);
});

test('a computer busy with something else gets its full look back', () => {
  for (const ratio of [1, 1.5, 2]) for (const ms of [28, 33.3, 37, 43]) {
    const start = { quality: 'high', sharp: ratio >= 2 ? 1.75 : 1.5 };
    assert.deepEqual({ ...run(() => ms, ratio, start), ms: 0 }, { ...start, ms: 0 }, `${ms} ms, ${ratio}`);
  }
  // but when the mirror floor is what is slow, it does go, even if sharpness alone changed nothing
  const mirror = run(({ quality }) => (quality === 'high' ? 40 : 17), 1.25, { quality: 'high', sharp: 1.25 });
  assert.equal(mirror.quality, 'low');
});

test('getting the forest ready does not hide a drowning computer, nor blame a good one', () => {
  const slow = new Judge(); let at = 0; let said = null;
  for (let t = 0; t < 20000 && !said; t += 117) { if (slow.countsAnyway(117)) said = slow.see(117, true); else slow.skip(); at = t; }
  assert.equal(said, 'far'); assert.ok(at < 7000, `${at}`);
  // a good one: a pause for every piece, smooth between
  const good = new Judge();
  for (let i = 0; i < 2000; i++) assert.equal(good.countsAnyway(i % 5 ? 16.7 : 180), false);
});

test('it settles: no going back and forth', () => {
  for (const [a, b] of [[10, 9], [20, 30], [60, 5], [5, 60]]) {
    let changes = 0; let last = '';
    run(({ quality, dots }) => { const k = `${quality}${dots}`; if (k !== last) { changes++; last = k; } return paced(a + b * dots * dots * (quality === 'high' ? 1 : 0.6)); }, 1.5, undefined, false, 300);
    assert.ok(changes < 14, `${a} ${b}: ${changes}`);
  }
});

test('there is always an end to getting lighter', () => {
  let w = { quality: 'high', sharp: 2 }; let n = 0;
  while (w && n++ < 30) { const x = lighter(w, 2, false, false); if (!x) break; assert.ok(x.quality !== w.quality || x.sharp < w.sharp); w = x; }
  assert.ok(n < 12); assert.equal(w.sharp, COARSEST);
});

test('no picture asks how wide a dot is inside a loop or a choice (some laptops answer nonsense)', () => {
  const dir = new URL('../app/lobby/', import.meta.url);
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.ts') && !f.endsWith('.tsx')) continue;
    readFileSync(new URL(f, dir), 'utf8').split('\n').forEach((line, i, all) => {
      if (!/\bfwidth\(/.test(line) || /^\s*\/\//.test(line)) return;
      // right at the start of main(), at its first level
      const from = all.slice(0, i).findLastIndex((l) => l.includes('void main()'));
      const depth = all.slice(from + 1, i).join('\n').replace(/\/\/.*$/gm, '');
      assert.equal((depth.match(/{/g) ?? []).length, (depth.match(/}/g) ?? []).length, `${f}:${i + 1}`);
      assert.ok(!/continue|\bif \(/.test(depth), `${f}:${i + 1}`);
    });
  }
});

test('consoles and TVs are told apart from computers and phones', async () => {
  const { isConsole } = await import('../app/lobby/drew.ts');
  assert.ok(isConsole('Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0'));
  for (const n of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140 Safari/537.36']) assert.ok(!isConsole(n), n);
});

test('everything in the club comes back after the forest, trip after trip', async () => {
  const THREE = await import('three');
  const { Veil } = await import('../app/lobby/veil.ts');
  const scene = new THREE.Scene();
  const club = new THREE.Group(); club.userData.veil = 'club';
  // the joined furniture lives in a marked group of its own, inside the club's
  const home = new THREE.Group(); home.userData.veil = 'club';
  const [wall, sofa, sign] = [new THREE.Mesh(), new THREE.Mesh(), new THREE.Mesh()];
  sign.layers.set(3);
  scene.add(club); club.add(wall, home); home.add(sofa, sign);
  const was = [wall, sofa, sign].map((o) => o.layers.mask);
  const veil = new Veil('club');
  for (let trip = 0; trip < 3; trip++) {
    veil.set(scene, true); veil.set(scene, true);
    assert.deepEqual([wall, sofa, sign].map((o) => o.layers.mask), [0, 0, 0]);
    veil.set(scene, false);
    assert.deepEqual([wall, sofa, sign].map((o) => o.layers.mask), was);
  }
});
