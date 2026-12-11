// Spoken lines for the Seven Oaks staff (the host at the door and Bunny at
// the bar), read out by the phone or computer's own voice.
//
// Browsers only let a page speak after a tap or key press. A line asked for
// before that waits (for a little while) and is spoken on the first tap.

import { onUserGesture } from './audioUnlock';

export type Speaker = 'host' | 'bunny';

const supported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

let unlocked = false;
let silent = false;
let pending: { text: string; who: Speaker; until: number } | null = null;
let stopListening: (() => void) | null = null;

const MALE = /daniel|alex|fred|aaron|arthur|david|guy|james|male|rishi|thomas|google uk english male/i;
const FEMALE = /samantha|karen|victoria|moira|tessa|serena|female|zira|jenny|aria|google us english|monica|paulina/i;

function voiceFor(who: Speaker): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
  if (voices.length === 0) return null;
  const want = who === 'host' ? MALE : FEMALE;
  return voices.find((v) => want.test(v.name) && /en.US/i.test(v.lang)) ?? voices.find((v) => want.test(v.name)) ?? voices[0];
}

function speakNow(text: string, who: Speaker) {
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  const v = voiceFor(who);
  if (v) u.voice = v;
  u.lang = v?.lang ?? 'en-US';
  u.rate = who === 'host' ? 0.95 : 1.02;
  u.pitch = who === 'host' ? 0.85 : 1.15;
  u.volume = 1;
  synth.cancel();
  synth.speak(u);
}

/** Starts listening for the first tap, so lines can be spoken. Call once when the club opens. */
export function startClubVoice(): () => void {
  if (!supported()) return () => {};
  // loads the voice list in browsers that fill it in later
  window.speechSynthesis.getVoices();
  stopListening = onUserGesture(() => {
    if (unlocked) return;
    unlocked = true;
    const p = pending;
    pending = null;
    if (p && p.until > Date.now() && !silent) speakNow(p.text, p.who);
    else {
      // a silent line wakes speech up for later
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
  });
  return () => {
    stopListening?.();
    stopListening = null;
    if (supported()) window.speechSynthesis.cancel();
  };
}

/** Quiet mode: the staff stop speaking out loud (their bubbles still show). */
export function setStaffSilent(on: boolean) {
  silent = on;
  if (on && supported()) window.speechSynthesis.cancel();
}

/** Says a line out loud now, or on the first tap if the browser is not ready yet. */
export function say(text: string, who: Speaker) {
  if (!supported() || silent) return;
  if (!unlocked) {
    pending = { text, who, until: Date.now() + 20000 };
    return;
  }
  speakNow(text, who);
}

/** A username as it should be read out loud. */
export function spoken(username: string): string {
  return username.replace(/^@/, '').replace(/[_.]+/g, ' ').trim() || 'friend';
}
