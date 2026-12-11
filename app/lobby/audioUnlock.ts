// Starting sound in a browser.
//
// Browsers only let a page start sound inside a real user gesture. On phones
// that is the moment the finger LIFTS (touchend, pointerup, click), not when
// it lands (pointerdown, touchstart), and the sound has to be started right
// there in the handler, before any await. These helpers listen for exactly
// those moments, on every tap, so anything that did not start yet gets
// another chance.
//
// iPhones also mute web audio when the ringer switch is on silent, unless the
// page asks for a playback audio session (Safari 17 and later).

const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

/** Calls fn on every tap, click or key press. Returns a function that stops listening. */
export function onUserGesture(fn: () => void): () => void {
  const handler = () => fn();
  for (const type of GESTURES) window.addEventListener(type, handler, { capture: true, passive: true });
  return () => {
    for (const type of GESTURES) window.removeEventListener(type, handler, { capture: true });
  };
}

type SessionType = 'playback' | 'play-and-record';

/**
 * Tells iPhones what kind of sound this is: 'playback' (music, plays even
 * on silent) or 'play-and-record' (while the mic is on). Other browsers
 * ignore it.
 */
export function setAudioSession(type: SessionType) {
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== type) nav.audioSession.type = type;
  } catch {
    // not supported: nothing to do
  }
}

/** Makes (or wakes) an AudioContext. Call inside a gesture handler. */
export function wakeContext(ctx: AudioContext | null): AudioContext | null {
  let c = ctx;
  if (!c) {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    c = new Ctx();
  }
  if (c.state !== 'running') void c.resume().catch(() => {});
  return c;
}
