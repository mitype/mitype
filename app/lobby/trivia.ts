// Trivia on the Seven Oaks stage. Pure (no React, no three.js).
//
// A round is just a start time and a seed. Every screen works out the same
// questions from the seed and the same moment from the clock, so nobody has
// to host: the question on the big screen changes at the same time for
// everyone. Answers travel over the club's Realtime channel, and every screen
// adds up the scores the same way.
//
// On Friday nights rounds run back to back during trivia night. Any other
// time, anyone in the club can start a round from the stage.

import { TRIVIA_QUESTIONS, type TriviaQuestion } from '../lib/triviaQuestions';
import { seededRandom } from './lobbyMath';

export const QUESTIONS_PER_ROUND = 8;
/** Countdown before the first question. */
export const INTRO_MS = 6000;
/** Time to answer each question. */
export const ANSWER_MS = 15000;
/** The right answer stays up this long before the next question. */
export const REVEAL_MS = 5000;
export const QUESTION_MS = ANSWER_MS + REVEAL_MS;
/** Final scores stay up this long. */
export const RESULTS_MS = 15000;
export const ROUND_MS = INTRO_MS + QUESTIONS_PER_ROUND * QUESTION_MS + RESULTS_MS;
/** Most points for a right answer (fast answers earn up to half again). */
export const BASE_POINTS = 100;
export const SPEED_POINTS = 50;

export interface Round { start: number; seed: number }

export type TriviaPhase =
  | { kind: 'intro'; msLeft: number }
  | { kind: 'question'; q: number; msLeft: number }
  | { kind: 'reveal'; q: number; msLeft: number }
  | { kind: 'results'; msLeft: number }
  | { kind: 'over' };

export function phaseAt(round: Round, now: number): TriviaPhase {
  let t = now - round.start;
  if (t < 0) return { kind: 'intro', msLeft: INTRO_MS - t };
  if (t < INTRO_MS) return { kind: 'intro', msLeft: INTRO_MS - t };
  t -= INTRO_MS;
  const q = Math.floor(t / QUESTION_MS);
  if (q < QUESTIONS_PER_ROUND) {
    const inQ = t - q * QUESTION_MS;
    return inQ < ANSWER_MS
      ? { kind: 'question', q, msLeft: ANSWER_MS - inQ }
      : { kind: 'reveal', q, msLeft: QUESTION_MS - inQ };
  }
  t -= QUESTIONS_PER_ROUND * QUESTION_MS;
  if (t < RESULTS_MS) return { kind: 'results', msLeft: RESULTS_MS - t };
  return { kind: 'over' };
}

/** When question q opens for answers (epoch ms). */
export function questionOpens(round: Round, q: number): number {
  return round.start + INTRO_MS + q * QUESTION_MS;
}

/** The round's questions, the same on every screen. */
export function questionsFor(seed: number, bank: readonly TriviaQuestion[] = TRIVIA_QUESTIONS): TriviaQuestion[] {
  const rand = seededRandom(seed >>> 0 || 1);
  const order = bank.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.slice(0, QUESTIONS_PER_ROUND).map((i) => bank[i]);
}

/** Points for one answer: nothing if wrong, more the faster a right answer comes. */
export function pointsFor(correct: boolean, msTaken: number): number {
  if (!correct) return 0;
  const left = 1 - Math.min(Math.max(msTaken, 0), ANSWER_MS) / ANSWER_MS;
  return BASE_POINTS + Math.round(SPEED_POINTS * left);
}

/** One person's answer to one question. */
export interface Answer { q: number; choice: number; ms: number }

/** Checks an answer that came from another device. */
export function cleanAnswer(raw: unknown): Answer | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const q = Number(r.q);
  const choice = Number(r.a);
  const ms = Number(r.ms);
  if (!Number.isInteger(q) || q < 0 || q >= QUESTIONS_PER_ROUND) return null;
  if (!Number.isInteger(choice) || choice < 0 || choice > 3) return null;
  if (!Number.isFinite(ms) || ms < 0 || ms > ANSWER_MS) return null;
  return { q, choice, ms: Math.round(ms) };
}

/** Checks a round someone started. It must be recent, and not far in the future. */
export function cleanRound(raw: unknown, now: number): Round | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const start = Number(r.start);
  const seed = Number(r.seed);
  if (!Number.isFinite(start) || !Number.isInteger(seed)) return null;
  if (start > now + 20000 || start + ROUND_MS < now) return null;
  return { start: Math.round(start), seed: seed >>> 0 };
}

/**
 * Everyone's total so far: answers by person, scored against the questions.
 * Only questions whose answer time is over count, so totals never give away
 * an answer early. Sorted best first; ties keep the order they arrived in.
 */
export function scoreboard(
  answers: ReadonlyMap<string, readonly Answer[]>,
  questions: readonly TriviaQuestion[],
  revealedUpTo: number,
): Array<{ id: string; points: number; right: number }> {
  const rows: Array<{ id: string; points: number; right: number }> = [];
  for (const [id, list] of answers) {
    let points = 0;
    let right = 0;
    const seen = new Set<number>();
    for (const a of list) {
      if (a.q > revealedUpTo || seen.has(a.q) || !questions[a.q]) continue;
      seen.add(a.q);
      const ok = questions[a.q].correctIndex === a.choice;
      if (ok) right++;
      points += pointsFor(ok, a.ms);
    }
    rows.push({ id, points, right });
  }
  return rows.sort((a, b) => b.points - a.points);
}

/** The last question whose answer has been shown (-1 before the first). */
export function revealedThrough(phase: TriviaPhase): number {
  switch (phase.kind) {
    case 'intro': return -1;
    case 'question': return phase.q - 1;
    case 'reveal': return phase.q;
    case 'results':
    case 'over': return QUESTIONS_PER_ROUND - 1;
  }
}

/** On trivia night, the round running at `now`, given when the night started. */
export function eventRound(nightStart: number, now: number): Round {
  const k = Math.max(0, Math.floor((now - nightStart) / ROUND_MS));
  const start = nightStart + k * ROUND_MS;
  return { start, seed: Math.imul(Math.floor(start / 1000), 0x9e3779b1) >>> 0 };
}
