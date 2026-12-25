// Tests for what keeps Seven Oaks fast: joining what never moves, skipping
// lamps that cannot reach, and getting the camera effects ready. Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

const THREE = await import('three');
const { joinStill, joinFigure, familyOf, rest } = await import('../app/lobby/stillMerge.ts');
const { leanLoop, leanLights } = await import('../app/lobby/leanLights.ts');

const box = (mat, x, z = 0, s = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mat); m.position.set(x, 0, z); return m; };

test('things that never move are joined where they stand, and keep their looks', () => {
  const root = new THREE.Group();
  root.position.set(0, 2, 0);
  const red = new THREE.MeshStandardMaterial({ color: '#ff0000', roughness: 0.2, metalness: 0.8 });
  const shine = new THREE.MeshPhysicalMaterial({ color: '#ffffff', clearcoat: 0.6, clearcoatRoughness: 0.1 });
  const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0, 2), toneMapped: false });
  const glass = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.2 });
  const spin = box(red, 9); spin.userData.live = true;
  const pane = box(glass, 5);
  root.add(box(red, 1), box(red, 3), box(red, 1, 12), box(shine, 2), box(neon, 4), box(neon, 6), pane, spin);
  const j = joinStill([root]);
  // plain things near and in the wing apart, lacquered ones, lights
  assert.equal(j.meshes.length, 4);
  assert.equal(j.taken.length, 6);
  assert.ok(pane.visible && spin.visible, 'glass and moving things are left alone');
  const near = j.meshes.find((m) => m.geometry.attributes.aSurf && m.geometry.attributes.position.count === 48);
  const { position, aTint, aSurf } = near.geometry.attributes;
  for (let i = 0; i < position.count; i++) { assert.ok(position.getY(i) >= 1.5 - 1e-6 && position.getY(i) <= 2.5 + 1e-6); assert.ok(position.getX(i) >= 0.5 - 1e-6 && position.getX(i) <= 3.5 + 1e-6); }
  // what is taken away from white, and from full polish and metal
  assert.ok(aTint.getX(0) < 1e-3 && Math.abs(aTint.getY(0) - 1) < 1e-3);
  assert.ok(Math.abs(aSurf.getX(0) - 0.8) < 0.005 && Math.abs(aSurf.getY(0) - 0.2) < 0.005);
  const lights = j.meshes.find((m) => m.material.type === 'MeshBasicMaterial');
  assert.ok(Math.abs(lights.geometry.attributes.color.getX(0) - 3) < 1e-6, 'neon stays brighter than white');
  j.dispose();
  assert.ok(root.children.every((c) => c.visible));
});

test('faces still look outward when something is mirrored', () => {
  const root = new THREE.Group();
  const m = box(new THREE.MeshStandardMaterial(), 0); m.scale.x = -1;
  root.add(m, box(new THREE.MeshStandardMaterial(), 3));
  const g = joinStill([root]).meshes[0].geometry;
  const p = (i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, g.index.getX(i));
  const n = (i) => new THREE.Vector3().fromBufferAttribute(g.attributes.normal, g.index.getX(i));
  for (let i = 0; i < g.index.count; i += 3) assert.ok(p(i + 1).sub(p(i)).cross(p(i + 2).sub(p(i))).dot(n(i)) > 0);
});

test('only plain, solid surfaces share a material', () => {
  assert.equal(familyOf(new THREE.MeshStandardMaterial()), 'plain');
  assert.equal(familyOf(new THREE.MeshPhysicalMaterial({ clearcoat: 1 })), 'coated');
  assert.equal(familyOf(new THREE.MeshPhysicalMaterial({ sheen: 1 })), 'velvet');
  assert.equal(familyOf(new THREE.MeshStandardMaterial({ map: new THREE.Texture() })), null);
  assert.equal(familyOf(new THREE.MeshStandardMaterial({ transparent: true })), null);
  assert.equal(familyOf(new THREE.MeshStandardMaterial({ emissive: '#ffffff', emissiveIntensity: 2 })), null);
  const pulsing = new THREE.MeshBasicMaterial({ toneMapped: false }); pulsing.userData.live = true;
  assert.equal(familyOf(pulsing), null);
});

test('a joined figure still follows its joints', () => {
  const root = new THREE.Group(); const arm = new THREE.Group(); arm.position.set(1, 0, 0); root.add(arm);
  const mat = new THREE.MeshStandardMaterial(); arm.add(box(mat, 0.5, 0, 0.2)); root.add(box(mat, 0, 0, 0.2));
  const [m] = joinFigure(root);
  const at = (i) => { m.updateMatrixWorld(true); return m.getVertexPosition(i, new THREE.Vector3()); };
  const who = [...Array(48).keys()].find((i) => m.skeleton.bones[m.geometry.attributes.skinIndex.getX(i)] === arm);
  const before = at(who); arm.position.y = 2; root.updateMatrixWorld(true); const after = at(who);
  assert.ok(Math.abs(after.y - before.y - 2) < 1e-5 && Math.abs(after.x - before.x) < 1e-5);
});

test('what is asleep is passed over, what is live is still followed', () => {
  const root = new THREE.Group(); const still = new THREE.Group(); const hidden = box(new THREE.MeshBasicMaterial(), 1); hidden.visible = false; still.add(hidden);
  const live = box(new THREE.MeshBasicMaterial(), 2); live.userData.live = true; root.add(still, live);
  const wake = rest(root);
  assert.equal(still.visible, false); assert.equal(live.visible, true);
  live.position.x = 5; root.updateMatrixWorld(); assert.equal(live.matrixWorld.elements[12], 5);
  wake(); assert.equal(still.visible, true);
});

test('lamps are gone through in one loop and skipped when they add nothing', () => {
  const was = THREE.ShaderChunk.lights_fragment_begin;
  const now = leanLoop(was);
  assert.notEqual(now, was, 'the library changed: leanLights.ts needs another look');
  assert.equal((now.match(/RE_Direct\( directLight/g) ?? []).length, 2, 'the sum is there once (and once for the library\'s own sun)');
  for (const k of ['PointLightInfo( pointLights[ lamp ]', 'SpotLightInfo( spotLights[ lamp - NUM_POINT_LIGHTS ]', 'DirectionalLightInfo( directionalLights[ lamp - NUM_POINT_LIGHTS - NUM_SPOT_LIGHTS ]']) assert.ok(now.includes(k), k);
  assert.ok(now.includes('RE_Direct_RectArea') && now.includes('NUM_HEMI_LIGHTS'));
  assert.equal((now.match(/unroll_loop_start/g) ?? []).length, (now.match(/unroll_loop_end/g) ?? []).length);
  assert.equal((now.match(/^\s*#if/gm) ?? []).length, (now.match(/^\s*#endif/gm) ?? []).length);
  leanLights(); leanLights();
  assert.equal(THREE.ShaderChunk.lights_fragment_begin, now);
});

test('everything lit shares one program, and shapes that carry nothing are unchanged', async () => {
  const { oneSurface, kinOf, plainMap, flatRelief } = await import('../app/lobby/oneSurface.ts');
  oneSurface(); oneSurface();
  const f = THREE.ShaderLib.physical.fragmentShader;
  assert.equal((f.match(/1\.0 - vTint/g) ?? []).length, 1);
  assert.ok(THREE.ShaderLib.physical.vertexShader.includes('attribute vec4 aSurf'));
  assert.ok(THREE.ShaderChunk.lights_physical_fragment.includes('clearcoatRoughness * vSurf.w'), 'a missing attribute reads (0, 0, 0, 1)');
  const ball = new THREE.MeshPhysicalMaterial({ clearcoat: 1 }); kinOf(ball); assert.equal(ball.map, plainMap());
  const sofa = new THREE.MeshPhysicalMaterial({ sheen: 1 }); kinOf(sofa); assert.equal(sofa.normalMap, flatRelief());
  const wood = new THREE.MeshStandardMaterial(); kinOf(wood); assert.equal(wood.map, null);
});

test('sounds come from where they are', async () => {
  const { earFor } = await import('../app/lobby/gardenAudio.ts');
  assert.ok(earFor(0, 0, 0, -1, 5, 0) > 0.5, 'on your right, looking north, to the east');
  assert.ok(earFor(0, 0, 0, -1, -5, 0) < -0.5);
  assert.ok(Math.abs(earFor(0, 0, 0, -1, 0, -5)) < 1e-9);
  assert.ok(Math.abs(earFor(0, 0, 0, -1, 0.2, 0)) < 0.05, 'right beside you it is all around');
});

test('a koi is whole: every corner used, no broken numbers, the glow drawn first', async () => {
  const { koiShape } = await import('../app/lobby/forestFish.ts');
  for (const low of [true, false]) {
    const s = koiShape(low); const n = s.position.length / 3;
    assert.ok([...s.position, ...s.normal, ...s.info].every(Number.isFinite));
    assert.equal(s.normal.length, n * 3); assert.equal(s.info.length, n * 3);
    assert.equal(new Set(s.index).size, n);
    assert.ok(s.index.slice(0, 6).every((i) => s.info[i * 3] === 2));
    assert.ok(s.index.length / 3 < (low ? 420 : 1100));
  }
});

test('standing in the gateway, a tap on the boardwalk goes straight there', async () => {
  const { walkRoute, GATE } = await import('../app/lobby/gardenLayout.ts');
  for (const x of [-0.6, 0, 0.6]) for (const z of [10.8, 11.4, 11.9]) {
    const way = [{ x: GATE.x + x, z }, ...walkRoute(GATE.x + x, z, 30.3, 15), { x: 30.3, z: 15 }];
    for (let i = 1; i < way.length; i++) assert.ok(way[i].z >= way[i - 1].z - 0.01, 'no step back first');
  }
  // and between the hedge's end and the fence there is room to pass
  const past = walkRoute(27.9, 9.9, 30.3, 15);
  assert.ok(past.every((p) => p.z > 8), JSON.stringify(past));
});

test('a phone that keeps losing the picture gets a button, not a loop', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../app/lobby/PictureGuard.tsx', import.meta.url), 'utf8');
  const code = src.match(/export function mayReopen[\s\S]*?\n}/)[0].replace('export ', '').replace(/: (number|boolean)/g, '').replaceAll('AGAIN_MS', '90000');
  const mayReopen = new Function(`${code}; return mayReopen;`)();
  assert.equal(mayReopen(0, 1e12), true);
  assert.equal(mayReopen(1e12, 1e12 + 5_000), false);
  assert.equal(mayReopen(1e12, 1e12 + 120_000), true);
  // and the page itself never pulls the 3D code in to ask
  const small = (await import('node:fs')).readFileSync(new URL('../app/lobby/Drawable.tsx', import.meta.url), 'utf8');
  assert.ok(!/from '(three|@react-three)/.test(small));
});

test('a game is drawn in the part of the screen its panel leaves free', async () => {
  const { frameBeside, frameView } = await import('../app/lobby/viewFrame.ts');
  // [screen, panel]: small Android, iPhone in Safari, sideways, tablet, computer
  for (const [w, h, p] of [[360, 640, { left: 11, top: 286, right: 349, bottom: 626 }], [375, 553, { left: 11, top: 214, right: 364, bottom: 539 }], [740, 340, { left: 390, top: 14, right: 730, bottom: 326 }], [820, 1180, { left: 200, top: 840, right: 620, bottom: 1166 }], [1792, 998, { left: 676, top: 650, right: 1116, bottom: 984 }]]) {
    const f = frameBeside(w, h, p); const cx = w / 2 + f.x; const cy = h / 2 + f.y;
    assert.ok(f.s >= 0.5 && f.s <= 1);
    assert.ok(cx < p.left || cx > p.right || cy < p.top || cy > p.bottom, `the middle is clear of the panel at ${w} by ${h}`);
    assert.ok(cx > 0 && cx < w && cy > 0 && cy < h);
    // the camera agrees: what it looks at lands there
    const cam = new THREE.PerspectiveCamera(60, w / h, 0.1, 10);
    for (let i = 0; i < 200; i++) frameView(cam, w, h, f, 0.2);
    const at = new THREE.Vector3(0, 0, -5).applyMatrix4(cam.projectionMatrix);
    assert.ok(Math.abs((at.x + 1) / 2 * w - cx) < 1.5 && Math.abs((1 - at.y) / 2 * h - cy) < 1.5);
    for (let i = 0; i < 200; i++) frameView(cam, w, h, null, 0.2);
    assert.equal(cam.view.enabled, false, 'and back to the whole screen after');
  }
  assert.deepEqual(frameBeside(360, 640, null), { s: 1, x: 0, y: 0 });
});

test('the keyboard is told apart from the browser bar and from zooming', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../app/lobby/usePhoneManners.ts', import.meta.url), 'utf8');
  const body = src.match(/export function keyboardHeight\([^{]*?\{ height[\s\S]*?\): number \{([\s\S]*?)\n\}/)[1];
  const keys = new Function('inner', 'view', body);
  assert.equal(keys(844, { height: 508, offsetTop: 0, scale: 1 }), 336);
  assert.equal(keys(844, { height: 794, offsetTop: 0, scale: 1 }), 0);
  assert.equal(keys(844, { height: 422, offsetTop: 0, scale: 2 }), 0);
  assert.equal(keys(844, null), 0);
});
