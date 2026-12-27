// Tests for the lobby helpers. Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

// Resolve extensionless app imports for the dynamic imports below.
register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

const {
  ROOM, clampToRoom, clampWalkTarget, wrapAngle, lerpAngle, encodePose, decodePose, poseChanged,
  joystickToward, instanceRank, instanceName, spawnFor, tagText, damp, seededRandom,
  bodyYawFromCamera, yawToward, poseToWire, nearestFreeSeat, occupiedSeats, lookFor, characterFor, CHARACTERS,
} = await import('../app/lobby/lobbyMath.ts');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('positions stay inside the round room', () => {
  const [x, z] = clampToRoom(-100, 0, 0);
  near(x, -ROOM.walkHalfWidth); near(z, 0);
  const [dx, dz] = clampToRoom(-70, -70, 0);
  near(dx, -ROOM.walkHalfWidth); near(dz, ROOM.walkBack);
  assert.deepEqual(clampToRoom(1, 2), [1, 2]);
});

test('walk targets stay a little away from the walls', () => {
  const [x, z] = clampWalkTarget(-50, -50);
  near(x, -ROOM.walkHalfWidth + 0.5); near(z, ROOM.walkBack + 0.5);
  assert.deepEqual(clampWalkTarget(6, 0), [6, 0]);
});

test('angles wrap and turn the short way', () => {
  near(wrapAngle(Math.PI * 3), Math.PI);
  near(wrapAngle(-Math.PI / 2), -Math.PI / 2);
  const a = (170 * Math.PI) / 180;
  const b = (-170 * Math.PI) / 180;
  near(Math.abs(wrapAngle(lerpAngle(a, b, 0.5))), Math.PI, 1e-9);
});

test('damp is between 0 and 1 and grows with time', () => {
  assert.ok(damp(10, 0.016) > 0 && damp(10, 0.016) < 1);
  assert.ok(damp(10, 0.1) > damp(10, 0.016));
});

test('poses are rounded on the way out and checked on the way in', () => {
  const p = encodePose(1.23456, -2.34567, 7, 'w');
  assert.equal(p.x, 1.23);
  assert.equal(p.z, -2.35);
  assert.equal(p.a, 'w');
  assert.equal(p.d, false);
  assert.equal(p.h, 0);
  assert.ok(p.r <= Math.PI && p.r >= -Math.PI);

  assert.equal(decodePose(null), null);
  assert.equal(decodePose({ x: 'a', z: 1, r: 0 }), null);
  assert.equal(decodePose({ x: NaN, z: 1, r: 0 }), null);
  assert.equal(decodePose({ x: Infinity, z: 1, r: 0 }), null);
  const far = decodePose({ x: -999, z: -999, r: 0, a: 'x' });
  near(far.x, -ROOM.walkHalfWidth);
  assert.equal(far.a, 'i');
});

test('sitting, drinks and waving survive the trip over the network', () => {
  const p = encodePose(2, 3, 1, 's', { drink: true, wave: true, seatHeight: 0.512 });
  assert.equal(p.h, 0.51);
  const wire = poseToWire(p);
  assert.equal(wire.d, 1);
  assert.equal(wire.e, 1);
  const back = decodePose({ ...wire });
  assert.equal(back.a, 's');
  assert.equal(back.d, true);
  assert.equal(back.e, true);
  near(back.h, 0.51);
  // a seat height is ignored unless the person is sitting, and is kept sane
  assert.equal(decodePose({ x: 0, z: 0, r: 0, a: 'w', h: 0.5 }).h, 0);
  assert.equal(decodePose({ x: 0, z: 0, r: 0, a: 's', h: 99 }).h, 1.2);
  assert.equal(encodePose(0, 0, 0, 'i', { seatHeight: 0.5 }).h, 0);
  // dancing travels too, but nobody dances while sitting
  assert.equal(decodePose(poseToWire(encodePose(0, 0, 0, 'i', { dance: true }))).m, true);
  assert.equal(encodePose(0, 0, 0, 's', { dance: true }).m, false);
  assert.equal(decodePose({ x: 0, z: 0, r: 0, a: 's', m: 1 }).m, false);
});

test('pose changes are detected but tiny jitter is not', () => {
  const a = { x: 0, z: 0, r: 0, a: 'i', d: false, e: false, m: false, h: 0 };
  assert.equal(poseChanged(null, a), true);
  assert.equal(poseChanged(a, { ...a, x: 0.01 }), false);
  assert.equal(poseChanged(a, { ...a, x: 0.2 }), true);
  assert.equal(poseChanged(a, { ...a, a: 'w' }), true);
  assert.equal(poseChanged(a, { ...a, r: 0.5 }), true);
  assert.equal(poseChanged(a, { ...a, d: true }), true);
  assert.equal(poseChanged(a, { ...a, e: true }), true);
  assert.equal(poseChanged(a, { ...a, m: true }), true);
});

test('joystick direction matches BVHEcctrl camera mapping', () => {
  const fwd = joystickToward(0, -1, 0, -1);
  near(fwd.x, 0); near(fwd.y, 1);
  near(joystickToward(0, 1, 0, -1).y, -1);
  const right = joystickToward(1, 0, 0, -1);
  near(right.x, 1); near(right.y, 0);
  assert.deepEqual(joystickToward(0, 0, 0, -1), { x: 0, y: 0 });
});

test('first-person yaw and body facing agree', () => {
  // standing at +z looking at the centre: camera yaw 0 looks toward -z
  near(yawToward(0, 5, 0, 0), 0);
  // the body then faces -z, which is (sin r, cos r) = (0, -1), so r = PI
  near(Math.abs(bodyYawFromCamera(0)), Math.PI);
  const r = bodyYawFromCamera(yawToward(5, 0, 0, 0));
  near(Math.sin(r), -1); near(Math.cos(r), 0, 1e-9);
});

test('instance rank is stable and agreed by everyone', () => {
  const entries = [
    { key: 'b', joinedAt: '2026-12-10T01:00:00Z' },
    { key: 'a', joinedAt: '2026-12-10T01:00:00Z' },
    { key: 'c', joinedAt: '2026-12-10T00:59:00Z' },
  ];
  assert.equal(instanceRank(entries, 'c'), 0);
  assert.equal(instanceRank(entries, 'a'), 1);
  assert.equal(instanceRank(entries, 'b'), 2);
  assert.equal(instanceRank(entries, 'zzz'), -1);
  assert.equal(instanceName(1), 'lobby-1');
  assert.equal(instanceName(999), 'lobby-20');
});

test('seeded random repeats exactly and stays in [0, 1)', () => {
  const a = seededRandom(42);
  const b = seededRandom(42);
  for (let i = 0; i < 100; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
});

test('spawn points are stable, inside the room, near the doorway', () => {
  assert.deepEqual(spawnFor('user-1'), spawnFor('user-1'));
  for (const id of ['a', 'b', 'c', '0f3c2a', 'long-user-id-123', 'x~2']) {
    const [x, z] = spawnFor(id);
    assert.ok(Math.abs(x) <= 1.2 && z <= ROOM.walkFront, `${id} at ${x},${z}`);
    assert.ok(z > ROOM.front - 2.5, `${id} should spawn on the doorway side`);
  }
});

test('name tags are short and never empty', () => {
  assert.equal(tagText('yasom'), '@yasom');
  assert.equal(tagText(''), 'Member');
  assert.equal(tagText(null), 'Member');
  assert.ok(tagText('a'.repeat(40)).length <= 19);
});

test('people sit on the nearest free seat only', () => {
  const seats = [
    { id: 'a', x: 0, z: 0, r: 0, height: 0.5, exitX: 0, exitZ: 1 },
    { id: 'b', x: 1, z: 0, r: 0, height: 0.5, exitX: 1, exitZ: 1 },
  ];
  assert.equal(nearestFreeSeat(seats, 0.2, 0, new Set()).id, 'a');
  assert.equal(nearestFreeSeat(seats, 0.2, 0, new Set(['a'])).id, 'b');
  assert.equal(nearestFreeSeat(seats, 9, 9, new Set()), null);
  const taken = occupiedSeats(seats, [
    { x: 1.05, z: 0, r: 0, a: 's', d: false, e: false, m: false, h: 0.5 },
    { x: 0, z: 0, r: 0, a: 'i', d: false, e: false, m: false, h: 0 },
  ]);
  assert.deepEqual([...taken], ['b']);
});

test('each member keeps the same look on every screen', () => {
  assert.deepEqual(lookFor('user-1'), lookFor('user-1'));
  const l = lookFor('someone');
  assert.ok(l.skin >= 0 && l.skin < 6 && l.shirt < 10 && l.pants < 6 && l.hair < 6 && l.style < 3);
});

test('lobby: running, gestures and dance moves survive the wire', () => {
  const run = decodePose(poseToWire(encodePose(1, 1, 0, 'r')));
  assert.equal(run.a, 'r');
  const clap = decodePose(poseToWire(encodePose(0, 0, 0, 'i', { gesture: 2 })));
  assert.equal(clap.g, 2);
  assert.equal(clap.e, false);
  const wave = decodePose(poseToWire(encodePose(0, 0, 0, 's', { wave: true, seatHeight: 0.5 })));
  assert.equal(wave.g, 1);
  assert.equal(wave.e, true);
  const dance = decodePose(poseToWire(encodePose(0, 0, 0, 'i', { dance: true, danceStyle: 3 })));
  assert.equal(dance.m, true);
  assert.equal(dance.k, 3);
  // Walking or running stops the dance on the wire too.
  assert.equal(encodePose(0, 0, 0, 'w', { dance: true }).m, false);
});

test('lobby: older clients and bad values decode safely', () => {
  const old = decodePose({ x: 0, z: 0, r: 0, a: 'i', e: 1 });
  assert.equal(old.g, 1);
  assert.equal(old.k, 0);
  const bad = decodePose({ x: 0, z: 0, r: 0, a: 'x', g: 99, k: -1 });
  assert.equal(bad.a, 'i');
  assert.equal(bad.g, 0);
  assert.equal(bad.k, 0);
  const base = encodePose(0, 0, 0, 'i');
  assert.equal(poseChanged(base, { ...base, g: 3 }), true);
  assert.equal(poseChanged(base, { ...base, k: 2 }), true);
});

test('lobby: each member always gets the same character', () => {
  assert.equal(characterFor('abc'), characterFor('abc'));
  assert.ok(CHARACTERS.includes(characterFor('someone-else')));
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(characterFor(`user-${i}`));
  assert.equal(seen.size, 10); // only the first ten are handed out by default
});

test('chat: messages are cleaned, limited, and only reach people nearby', async () => {
  const { cleanChat, withinChat, CHAT_MAX, CHAT_RADIUS } = await import('../app/lobby/lobbyMath.ts');
  assert.equal(cleanChat('  hello   there \n'), 'hello there');
  assert.equal(cleanChat('a\u0000b​c'), 'a b c');
  assert.equal(cleanChat(42), '');
  assert.equal(cleanChat('x'.repeat(500)).length, CHAT_MAX);
  assert.equal(withinChat(0, 0, CHAT_RADIUS - 0.1, 0), true);
  assert.equal(withinChat(0, 0, CHAT_RADIUS + 0.1, 0), false);
});

test('movement: other people glide between poses and wait if the next one is late', async () => {
  const { interpolateXZ } = await import('../app/lobby/lobbyMath.ts');
  const prev = { x: 0, z: 0, at: 1000 };
  const cur = { x: 1, z: 0, at: 1200 };
  assert.deepEqual(interpolateXZ(prev, cur, 1100), [0.5, 0]);
  const [late] = interpolateXZ(prev, cur, 5000);
  assert.ok(Math.abs(late - 1.4) < 1e-9);
  assert.deepEqual(interpolateXZ(null, cur, 1100), [1, 0]);
  assert.deepEqual(interpolateXZ({ x: 0, z: 0, at: -1000 }, cur, 1100), [1, 0]);
});

test('floor: people stand on the stage and its steps', async () => {
  const { floorHeightAt, STAGE, STEP_DEPTH } = await import('../app/lobby/clubLayout.ts');
  assert.equal(floorHeightAt(0, (STAGE.z0 + STAGE.z1) / 2), STAGE.height);
  assert.equal(floorHeightAt(0, 5), 0);
  const mid = floorHeightAt(0, STAGE.z1 + STEP_DEPTH);
  assert.ok(mid > 0 && mid < STAGE.height);
  assert.equal(floorHeightAt(STAGE.x1 + 1, -5), 0);
});

test('voice: louder up close, silent far away', async () => {
  const { voiceVolume } = await import('../app/lobby/lobbyVoice.ts').catch(() => ({ voiceVolume: null }));
  if (!voiceVolume) return; // the voice module needs the browser's Supabase client; covered in the browser check
  assert.equal(voiceVolume(1), 1);
  assert.equal(voiceVolume(20), 0);
  assert.ok(voiceVolume(8) > 0 && voiceVolume(8) < 1);
});

test('camera view width suits the screen shape', async () => {
  const { fovFor } = await import('../app/lobby/lobbyMath.ts');
  // a 16:9 screen gets a console-like view, about 58 to 60 degrees tall
  const wide = fovFor(16 / 9);
  assert.ok(wide > 55 && wide < 62, `16:9 gave ${wide}`);
  // a portrait phone is capped so the view is not a narrow slot or a fisheye
  assert.equal(fovFor(390 / 844), 78);
  // an ultrawide monitor is not squeezed below the floor value
  assert.equal(fovFor(32 / 9), 50);
  // running adds a little, and bad input falls back to 16:9
  assert.equal(fovFor(16 / 9, 5), wide + 5);
  assert.equal(fovFor(0), wide);
  assert.equal(fovFor(Number.NaN), wide);
});

test('the DJ stands within reach of the decks, and the booth is waist high', async () => {
  const { DJ_BOOTH, DJ_GEAR, DJ_SPOT, STAGE } = await import('../app/lobby/clubLayout.ts');
  const backEdge = DJ_BOOTH.z - DJ_BOOTH.d / 2;
  // the DJ stands behind the booth, not inside it, with no more than 25 cm gap
  assert.ok(DJ_SPOT.z < backEdge && backEdge - DJ_SPOT.z <= 0.25);
  // platters are under 0.6 m in front of the DJ's shoulders (a reachable arm's length)
  const platterZ = DJ_BOOTH.z + DJ_GEAR.z;
  const reach = Math.hypot(DJ_GEAR.deckX - 0.19, 1.45 - (DJ_BOOTH.h + DJ_GEAR.deck.h), platterZ - DJ_SPOT.z);
  assert.ok(reach < 0.62, `reach ${reach.toFixed(2)}`);
  // a DJ booth is about waist to elbow height for a standing adult: 0.95 to 1.15 m
  assert.ok(DJ_BOOTH.h >= 0.95 && DJ_BOOTH.h <= 1.15);
  assert.ok(STAGE.height > 0);
});

test('the camera that shows your own moves stays near you, inside the room, looking at you', async () => {
  const { showCamera, ROOM } = await import('../app/lobby/lobbyMath.ts');
  const near = (v, x, z) => Math.hypot(v[0] - x, v[2] - z);
  // waving in the middle of the room, facing +z: camera behind (smaller z) and to the right (-x)
  const g = showCamera('gesture', 0, 0, 5, 0);
  assert.ok(g[2] < 5 && g[0] < 0, `gesture camera at ${g[0]}, ${g[2]}`);
  assert.ok(near(g, 0, 5) > 1.2 && near(g, 0, 5) < 2.2);
  assert.ok(g[1] > 1.6 && g[1] < 2.1); // a little above head height
  assert.ok(g[5] > 5); // looking ahead past you
  // seated: in front of the seat, lower, looking at the person
  const s = showCamera('seated', 0, 0, 5, 0, 0, 0.46);
  assert.ok(s[2] > 5 && s[1] < 1.6 && s[4] > 0.46);
  // dancing: circles at a fixed distance as you drag it round
  const d0 = showCamera('dance', 0, 0, 5, 0, 0);
  const d1 = showCamera('dance', 0, 0, 5, 0, 1.2);
  assert.ok(Math.abs(near(d0, 0, 5) - near(d1, 0, 5)) < 1e-9);
  assert.ok(Math.hypot(d0[0] - d1[0], d0[2] - d1[2]) > 1);
  // next to a wall the camera is kept inside the room
  const w = showCamera('gesture', ROOM.walkHalfWidth - 0.1, 0, 5, -Math.PI / 2);
  assert.ok(Math.abs(w[0]) <= ROOM.walkHalfWidth && w[2] >= ROOM.walkBack && w[2] <= ROOM.walkFront);
  // on the stage the floor height carries through
  const st = showCamera('dance', 0, 0.3, -5, Math.PI);
  assert.ok(Math.abs(st[1] - (0.3 + 1.55)) < 1e-9);
});

test('looks from other devices are checked before use', async () => {
  const { cleanLook, defaultLook, lookKey, sameLook, CHARACTER_PARTS, CLOTHES, HAIR } = await import('../app/lobby/avatarLook.ts');
  const { CHARACTERS } = await import('../app/lobby/lobbyMath.ts');
  // nonsense is refused
  for (const bad of [null, undefined, 3, 'josh', {}, { c: 'nobody' }, { c: 7 }]) assert.equal(cleanLook(bad), null);
  // a good look passes, colour names are lower cased
  assert.deepEqual(cleanLook({ c: 'josh', top: '#2F6FE0', hair: '#d8b26a' }), { c: 'josh', top: '#2f6fe0', hair: '#d8b26a' });
  // unknown colours, odd values and parts the character does not have are dropped
  assert.deepEqual(cleanLook({ c: 'josh', top: 'url(javascript:x)', bottom: '#123456', shoes: 42 }), { c: 'josh' });
  assert.deepEqual(cleanLook({ c: 'brian', hair: '#d8b26a' }), { c: 'brian' }); // Brian has no separate hair
  assert.deepEqual(cleanLook({ c: 'alex', top: '#2f6fe0' }), { c: 'alex' }); // Alex cannot be recoloured
  // every character has a parts entry, every swatch is a 6 digit colour
  for (const c of CHARACTERS) assert.ok(CHARACTER_PARTS[c], c);
  for (const sw of [...CLOTHES, ...HAIR]) assert.match(sw.hex, /^#[0-9a-f]{6}$/);
  // the default is the character someone had before looks existed, and keys compare looks
  const d = defaultLook('someone');
  assert.ok(CHARACTERS.includes(d.c));
  assert.equal(lookKey({ c: 'kate', top: '#1d1d22' }), lookKey({ top: '#1d1d22', c: 'kate' }));
  assert.ok(!sameLook({ c: 'kate' }, { c: 'kate', top: '#1d1d22' }));
});

test('hair styles, hats, glasses, neckwear and skin tones are checked like colours', async () => {
  const { cleanLook, lookKey, swatchesFor, CHARACTER_PARTS, HAIR_STYLES, HATS, GLASSES, NECKWEAR, SKIN, styleFitsHat } = await import('../app/lobby/avatarLook.ts');
  const { CHARACTERS } = await import('../app/lobby/lobbyMath.ts');
  // a full new look passes
  const full = { c: 'megan', skin: '#4D2C1C', style: 'afro', glasses: 'round', neck: 'chain', accent: '#2F6FE0' };
  assert.deepEqual(cleanLook(full), { c: 'megan', skin: '#4d2c1c', style: 'afro', glasses: 'round', neck: 'chain', accent: '#2f6fe0' });
  // unknown ids and colours are dropped
  assert.deepEqual(cleanLook({ c: 'megan', style: 'mohawk', hat: 'fedora', glasses: 7, neck: {}, accent: '#123456', skin: '#00ff00' }), { c: 'megan' });
  // skin only on characters that have a separate body mesh (Alex is one piece)
  assert.deepEqual(cleanLook({ c: 'alex', skin: '#4d2c1c' }), { c: 'alex' });
  assert.deepEqual(cleanLook({ c: 'alex', hat: 'crown' }), { c: 'alex', hat: 'crown' });
  for (const c of CHARACTERS) if (!['alex', 'james', 'michelle', 'jackie'].includes(c)) assert.ok(CHARACTER_PARTS[c].skin, c);
  // a big hair style does not go with a hat; a ponytail does
  assert.deepEqual(cleanLook({ c: 'kate', style: 'afro', hat: 'beanie' }), { c: 'kate', hat: 'beanie' });
  assert.deepEqual(cleanLook({ c: 'kate', style: 'ponytail', hat: 'cap' }), { c: 'kate', style: 'ponytail', hat: 'cap' });
  assert.equal(styleFitsHat('afro'), false);
  assert.equal(styleFitsHat('braids'), true);
  assert.equal(styleFitsHat(undefined), true);
  // a hair style can be coloured even where the character has no hair of its own (Brian)
  assert.deepEqual(cleanLook({ c: 'brian', style: 'bun', hair: '#d8b26a' }), { c: 'brian', style: 'topbun', hair: '#d8b26a' });
  assert.deepEqual(cleanLook({ c: 'brian', style: 'bald', hair: '#d8b26a' }), { c: 'brian', style: 'bald' });
  // every choice changes the key, so a figure is rebuilt when it changes
  const base = lookKey({ c: 'josh' });
  for (const extra of [{ skin: '#4d2c1c' }, { style: 'topbun' }, { hat: 'cap' }, { glasses: 'shades' }, { neck: 'scarf' }, { accent: '#c8283f' }]) {
    assert.notEqual(lookKey({ c: 'josh', ...extra }), base);
  }
  // lists are complete, with unique ids and six digit colours
  for (const list of [HAIR_STYLES, HATS, GLASSES, NECKWEAR]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.ok(HAIR_STYLES.length >= 6 && HATS.length >= 9 && GLASSES.length >= 4 && NECKWEAR.length >= 4 && SKIN.length >= 10);
  for (const sw of SKIN) assert.match(sw.hex, /^#[0-9a-f]{6}$/);
  assert.equal(swatchesFor('skin').length, SKIN.length);
});

test('the look studio camera shows you whole, from in front', async () => {
  const { showCamera } = await import('../app/lobby/lobbyMath.ts');
  const v = showCamera('studio', 0, 0, 5, 0, 0);
  // in front of you (you face +z), at a full length distance, looking at you
  assert.ok(v[2] > 5);
  const dist = Math.hypot(v[0], v[2] - 5);
  assert.ok(dist > 2.2 && dist < 3.6);
  assert.equal(v[3], 0);
  assert.equal(v[5], 5);
  assert.ok(v[4] < 1 && v[1] > v[4]);
});
test('hair: every style is complete, everyone can wear it unless a hat is part of them, and no woman can be bald', async () => {
  const fs = await import('node:fs');
  const { HAIR_STYLES, WOMEN, COVERED_HEADS, stylesFor, wornStyle, cleanLook, CHARACTER_PARTS } = await import('../app/lobby/avatarLook.ts');
  for (const s of HAIR_STYLES) {
    if ('cap' in s) for (const f of [`${s.cap}.bin`, `${s.cap === 'slick' ? 'lowbun' : s.cap}.webp`]) assert.ok(fs.statSync(`public/lobby/hair/${f}`).size > 10000, f);
    assert.ok('cap' in s || 'grow' in s || s.id === 'bald');
  }
  for (const c of Object.keys(CHARACTER_PARTS)) {
    const can = stylesFor(c).map((s) => s.id);
    assert.equal(can.includes('bald'), !WOMEN.has(c) && !COVERED_HEADS.has(c));
    for (const s of HAIR_STYLES) assert.equal(cleanLook({ c, style: s.id }).style, can.includes(s.id) ? s.id : undefined);
    // a woman without hair of her own model always gets some
    if (WOMEN.has(c)) assert.ok(CHARACTER_PARTS[c].hair || wornStyle({ c }));
    if (wornStyle({ c })) assert.ok(can.includes(wornStyle({ c })));
  }
});
