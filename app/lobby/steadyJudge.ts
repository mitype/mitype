// Decides, from how long each picture takes, when to draw more lightly and when
// more finely. Pure, so the tests can sit it in front of any device.
//
// - One long pause (a phone waking up, a page in the background) says nothing.
//   Pause after pause means the device is drowning, and counts.
// - A phone saving its battery is held to 30 pictures whatever it draws: if
//   lighter does not help there, the finer picture is given back.
// - When all is smooth for a while it tries one step finer, and takes that back
//   if it was one too many.

const LOOK_MS = 3000;
/** Slower than about 42 pictures a second. */
const SLOW_MS = 23.5;
/** While there is sharpness to spare, smoothness comes first: slower than about 53. */
const SLOW_CRISP_MS = 19;
/** Every picture on time (60 a second), with a little slack. */
const EASY_MS = 17.6;
/** This many looks in a row before trying a finer picture. */
const EASY_LOOKS = 5;
/** Slower than about 14 a second: no use going down one small step at a time. */
const FAR_MS = 70;

export type Verdict = 'lighter' | 'far' | 'finer' | 'undo' | null;

export class Judge {
  private list: number[] = [];
  private sum = 0;
  private before = 0;
  private settle: number;
  private easy = 0;
  private tried = false;
  private enough = false;
  private done = false;
  private pauses = 0;
  private inVain = 0;
  private slowFor = 0;

  constructor(settle = 2500) { this.settle = settle; }

  private clear() { this.list = []; this.sum = 0; }
  /** Pictures right now are not typical (something is being made ready). */
  skip() { this.clear(); this.settle = Math.max(this.settle, 600); }

  /**
   * Something is being made ready out of sight, a piece at a time. Its pauses
   * are not the device's fault, but when picture after picture is slow for two
   * seconds, the device is: then true, and the picture counts.
   */
  countsAnyway(ms: number): boolean {
    this.slowFor = ms > 60 ? this.slowFor + ms : Math.max(0, this.slowFor - ms * 4);
    return this.slowFor > 2000;
  }

  /** `crisp`: it could still be drawn less finely without losing anything else. */
  see(ms: number, crisp: boolean): Verdict {
    if (ms > 250) { if (++this.pauses < 3) { this.skip(); return null; } } else this.pauses = 0;
    if (this.settle > 0) { this.settle -= ms; return null; }
    this.list.push(ms);
    this.sum += ms;
    const n = this.list.length;
    if (this.sum < LOOK_MS && !(n >= 8 && this.sum > 1200 && this.sum / n > FAR_MS)) return null;
    const mid = this.list.sort((a, b) => a - b)[Math.floor(n / 2)];
    // a few late ones in a hundred are felt too
    const late = this.list.filter((x) => x > 25).length / n;
    this.clear();
    if (this.tried) {
      this.tried = false;
      if (mid > EASY_MS || late > 0.08) { this.enough = true; this.settle = 1200; return 'undo'; }
    }
    if (mid < EASY_MS && late < 0.02) {
      this.before = 0; this.inVain = 0;
      if (!this.enough && ++this.easy >= EASY_LOOKS) { this.easy = 0; this.tried = true; this.settle = 1000; return 'finer'; }
      return null;
    }
    this.easy = 0;
    if (this.before > 0) {
      const helped = mid < this.before * 0.93;
      this.before = 0;
      if (helped) this.inVain = 0;
      else if (mid < 36) { this.done = true; this.settle = 1500; return 'undo'; }
      // it is not the drawing that holds it back: stay here, spoil nothing more
      else if (++this.inVain >= 2) this.done = true;
    }
    if (this.done || mid < (crisp ? SLOW_CRISP_MS : SLOW_MS)) return null;
    this.before = mid;
    this.settle = 1200;
    return mid > FAR_MS ? 'far' : 'lighter';
  }

  /** There was nothing lighter, or nothing finer, to change to. */
  noMore(v: Verdict) { this.settle = 0; if (v === 'finer') { this.tried = false; this.enough = true; } else { this.before = 0; this.done = true; } }
}
