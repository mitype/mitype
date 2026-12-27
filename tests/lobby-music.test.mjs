// The club's music looks after itself: whatever a phone does to it, it comes back.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

register('./ts-resolve.mjs', import.meta.url);

const param = () => ({ value: 0, sent: [], setTargetAtTime(v) { this.value = v; this.sent.push(v); }, cancelScheduledValues() {} });
const made = [];
class FakeAudio extends EventTarget {
  constructor() { super(); this.paused = true; this.currentTime = 0; this.duration = 200; this.readyState = 4; this.refuse = false; this.src = ''; made.push(this); }
  setAttribute() {}
  getAttribute() { return this.src; }
  removeAttribute() { this.src = ''; }
  load() { this.currentTime = 0; }
  play() { if (this.refuse) return Promise.reject(new Error('no')); this.paused = false; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
  pause() { this.paused = true; }
}
let clock = 0;
class FakeContext extends EventTarget {
  state = 'running'; destination = {};
  get currentTime() { return clock; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  createMediaElementSource(el) { return { el, connect() {} }; }
  createGain() { return { gain: param(), connect() {} }; }
  createBiquadFilter() { return { Q: param(), frequency: param(), connect() {} }; }
  createAnalyser() { return { silent: false, connect() {}, getByteFrequencyData(b) { b.fill(this.silent ? 0 : 200); }, getByteTimeDomainData(b) { b.fill(this.silent ? 128 : 140); } }; }
}
globalThis.Audio = FakeAudio;
globalThis.window = globalThis;
globalThis.AudioContext = FakeContext;
const { LobbyMusic, outdoorGain } = await import('../app/lobby/lobbyAudio.ts');
const prefs = { on: true, volume: 0.35, muted: false };
const player = (t) => { const m = new LobbyMusic(prefs); t.after(() => m.dispose()); return m; };
let now = 1e6;
/** Lets seconds go by, with the song moving whenever it can, and the player checking on itself. */
const pass = (m, s) => { for (let i = 0; i < s; i++) { now += 1000; clock += 1; const d = m.deck; if (d && !d.audio.paused && d.ctx.state === 'running') d.audio.currentTime += 1; m.tend(now); } };
const heard = (m) => m.playing && m.deck.ctx.state === 'running' && m.deck.gain.gain.value > 0.01;

test('nothing plays before a tap, and it stays playing after one', (t) => {
  const m = player(t); pass(m, 5); assert.equal(m.playing, false);
  m.start(); pass(m, 30); assert.ok(heard(m)); assert.equal(m.strikes, 0);
});
test('a phone that stops the song or the engine does not end the music', (t) => {
  const m = player(t); m.start(); pass(m, 5);
  m.deck.audio.pause(); pass(m, 1); assert.ok(heard(m)); pass(m, 3);
  m.deck.ctx.state = 'interrupted'; pass(m, 1); assert.ok(heard(m)); pass(m, 3);
  // far down the river as well as in the club
  m.setPlace(0, 1500); m.deck.audio.pause(); pass(m, 1); m.setPlace(1, 20000); assert.ok(heard(m));
});
test('leaving the app and coming back brings the music back, even when the phone stopped it first', (t) => {
  for (const first of [false, true]) {
    const m = player(t); m.start(); pass(m, 5);
    if (first) m.deck.audio.pause();
    m.setHidden(true); assert.equal(m.playing, false); pass(m, 30); assert.equal(m.playing, false);
    m.setHidden(false); pass(m, 1); assert.ok(heard(m), `stopped first: ${first}`);
  }
});
test('a song that runs without any sound gets new parts at the same spot', (t) => {
  const m = player(t); m.start(); pass(m, 20);
  const old = m.deck; old.analyser.silent = true; pass(m, 7);
  assert.notEqual(m.deck, old); assert.ok(heard(m));
});
test('the meter tells the truth', (t) => {
  const m = player(t); const out = new Float32Array(8);
  assert.equal(m.bands(out), false);
  m.start(); assert.equal(m.bands(out), true); assert.ok(out[0] > 0.5);
  m.deck.audio.pause(); assert.equal(m.bands(out), true); assert.ok(out.every((v) => v === 0));
});
test('with the mic on the music is softer but there, and it returns in full', (t) => {
  const m = player(t); m.start(); const full = outdoorGain(0.35, false, 1);
  assert.equal(m.deck.gain.gain.value, full);
  m.setMic('starting'); m.setMic('on'); assert.ok(m.deck.gain.gain.value > full * 0.5 && m.deck.gain.gain.value < full * 0.7);
  m.setMic('off'); assert.equal(m.deck.gain.gain.value, full);
});
test('a song that will not load is tried again, then the next one, and never given up on', (t) => {
  const m = player(t); m.start(); const first = m.track;
  for (let i = 0; i < 30; i++) { m.deck.audio.paused = true; m.deck.audio.refuse = true; m.deck.audio.dispatchEvent(new Event('error')); now = Math.max(now, Date.now() + 20000); m.tend(now); }
  m.deck.audio.refuse = false; pass(m, 3); assert.ok(heard(m)); assert.notEqual(m.track, first);
});
test('turned off stays off', (t) => {
  const m = player(t); m.start(); m.setPrefs({ ...prefs, on: false }); pass(m, 5); m.setHidden(true); m.setHidden(false); m.start(); pass(m, 5); assert.equal(m.playing, false);
});
