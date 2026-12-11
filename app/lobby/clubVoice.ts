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

/**
 * The most natural voice this device has for each of the staff, best first.
 * Phones and computers name their voices differently; these patterns cover
 * Apple (Daniel, Arthur, Samantha, Ava and their Enhanced or Premium
 * versions), Microsoft Edge's Natural voices, Chrome's Google voices and
 * Android. The host is British; Bunny is a warm American English voice.
 */
const HOST_VOICES: RegExp[] = [
  /(Ryan|Thomas|Alfie|Elliot|Ethan|Noah|Oliver).*(Natural|Neural).*(United Kingdom|en-GB)/i,
  /(Daniel|Arthur|Jamie|Oliver).*(Premium|Enhanced)/i,
  /Google UK English Male/i,
  /^(Daniel|Arthur|Jamie|Oliver|Malcolm)\b/i,
  /en-gb-x-.*(rjs|gbd|gbb)/i, // Android British male voices
];
const HOST_FALLBACK = /^en-GB/i;

const BUNNY_VOICES: RegExp[] = [
  /(Jenny|Aria|Michelle|Emma|Ava|Ana|Paloma|Elena).*(Natural|Neural).*(United States|en-US)/i,
  /(Ava|Zoe|Samantha|Allison|Susan|Nicky|Evan).*(Premium|Enhanced)/i,
  /Google US English/i,
  /^(Samantha|Ava|Allison|Nicky|Susan|Zoe)\b/i,
  /en-us-x-.*(sfg|tpc|iob)/i, // Android American female voices
];
const BUNNY_FALLBACK = /^en-US/i;

/** Natural and high quality voices first, then the usual ones. */
const QUALITY = /(Natural|Neural|Premium|Enhanced)/i;

export function rankVoice(name: string, lang: string, who: Speaker): number {
  const list = who === 'host' ? HOST_VOICES : BUNNY_VOICES;
  const label = `${name} ${lang}`;
  const i = list.findIndex((re) => re.test(label));
  if (i >= 0) return 100 - i * 10;
  const fallback = who === 'host' ? HOST_FALLBACK : BUNNY_FALLBACK;
  if (fallback.test(lang)) return QUALITY.test(name) ? 30 : 20;
  if (/^en/i.test(lang)) return QUALITY.test(name) ? 10 : 5;
  return 0;
}

let cachedVoices: Record<Speaker, SpeechSynthesisVoice | null> | null = null;

function voiceFor(who: Speaker): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  if (!cachedVoices) {
    const pick = (w: Speaker) => {
      let best: SpeechSynthesisVoice | null = null;
      let score = 0;
      for (const v of voices) {
        const s = rankVoice(v.name, v.lang, w);
        if (s > score) { best = v; score = s; }
      }
      return best;
    };
    cachedVoices = { host: pick('host'), bunny: pick('bunny') };
  }
  return cachedVoices[who];
}

function speakNow(text: string, who: Speaker) {
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  const v = voiceFor(who);
  if (v) u.voice = v;
  u.lang = v?.lang ?? (who === 'host' ? 'en-GB' : 'en-US');
  // Natural voices sound best untouched: no pitch shifting, close to normal speed.
  u.rate = who === 'host' ? 0.96 : 1;
  u.pitch = 1;
  u.volume = 1;
  synth.cancel();
  synth.speak(u);
}

/** Starts listening for the first tap, so lines can be spoken. Call once when the club opens. */
export function startClubVoice(): () => void {
  if (!supported()) return () => {};
  // loads the voice list in browsers that fill it in later (and picks again when it changes)
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => { cachedVoices = null; };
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
