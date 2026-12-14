import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const m = await import('../app/lobby/mitypeNpc.ts');

test('the route is the same for everyone at the same moment', () => {
  const a = m.mitypeAt(1_700_000_000_000);
  const b = m.mitypeAt(1_700_000_000_000);
  assert.deepEqual(a, b);
});

test('Mitype always stays on the open floor inside the room', () => {
  for (let ms = 0; ms < 3_600_000; ms += 1500) {
    const p = m.mitypeAt(ms);
    assert.ok(p.x > -11 && p.x < 11, `x ${p.x}`);
    assert.ok(p.z > -8 && p.z < 12, `z ${p.z}`);
  }
});

test('Mitype walks at a steady pace, never jumping', () => {
  let prev = m.mitypeAt(0);
  for (let ms = 100; ms < 1_200_000; ms += 100) {
    const p = m.mitypeAt(ms);
    assert.ok(Math.hypot(p.x - prev.x, p.z - prev.z) < m.MITYPE_SPEED * 0.1 + 0.001);
    prev = p;
  }
});

test('Mitype both stands and walks over a loop', () => {
  let moving = 0; let still = 0;
  for (let ms = 0; ms < 600_000; ms += 500) (m.mitypeAt(ms).moving ? moving++ : still++);
  assert.ok(moving > 0 && still > 0);
});

test('replies match the topic and never use dashes, free or subscription', () => {
  assert.match(m.mitypeReply('can I get a drink?', 0), /Bunny|bar/i);
  assert.match(m.mitypeReply('want to dance', 0), /Moves|dance/i);
  assert.match(m.mitypeReply('hi', 0), /Mitype/);
  assert.match(m.mitypeReply('lets play pool', 0), /game/i);
  assert.match(m.mitypeReply('trivia?', 0), /trivia/i);
  const all = ['hi', 'bye', 'thanks', 'drink', 'dance', 'game', 'trivia', 'music', 'what is mitype', 'help', 'how are you', 'zzz'];
  for (const t of all) for (const p of [0, 0.5, 0.99, 5, -1]) {
    const r = m.mitypeReply(t, p);
    assert.ok(r && !/[–—]|\bfree\b|subscription/i.test(r), r);
  }
});

test('room ids for Mitype are recognised', () => {
  const id = m.mitypeId('abc');
  assert.equal(id, 'abc~npc');
  assert.ok(m.isMitypeId(id));
  assert.ok(!m.isMitypeId('abc~1'));
});
