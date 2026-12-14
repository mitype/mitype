'use client';
// Trivia on the Seven Oaks stage: the round clock, answers over the club's
// channel, the big board's view, and the answer buttons on each phone.
// The rules and scoring live in trivia.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameListener } from './useLobbyChannel';
import { eventStatus } from './clubEvents';
import {
  ANSWER_MS, QUESTIONS_PER_ROUND, ROUND_MS, cleanAnswer, cleanRound, eventRound, phaseAt, questionOpens,
  questionsFor, revealedThrough, scoreboard, type Answer, type Round, type TriviaPhase,
} from './trivia';
import type { TriviaView } from './ClubExtras';

const LETTERS = ['A', 'B', 'C', 'D'];

/** Adds one answer (the first answer to each question counts). Keeps only the latest few rounds. */
function addAnswer(all: Record<number, Record<string, Answer[]>>, round: number, who: string, a: Answer): Record<number, Record<string, Answer[]>> {
  const byPerson = all[round] ?? {};
  const list = byPerson[who] ?? [];
  if (list.some((x) => x.q === a.q)) return all;
  const next = { ...all, [round]: { ...byPerson, [who]: [...list, a] } };
  const keys = Object.keys(next).map(Number).sort((x, y) => y - x);
  for (const k of keys.slice(4)) delete next[k];
  return next;
}

/** The round running on trivia night right now, if it is trivia time. */
function nightRound(now: number): Round | null {
  const s = eventStatus(now);
  if (!s.parts.some((p) => p.key === 'trivia')) return null;
  // the night starts on the minute; round to it so every screen agrees
  const nightStart = Math.round((now - s.minutesIn * 60000) / 60000) * 60000;
  return eventRound(nightStart, now);
}

export interface TriviaState {
  round: Round | null;
  phase: TriviaPhase | null;
  /** My answer to the current question (-1 for none). */
  mine: number;
  /** My points so far and place (1 = leading), once anything is revealed. */
  points: number;
  place: number;
  players: number;
  /** The top three on the board (names and points), for the results screen. */
  leaders: Array<{ name: string; points: number }>;
  view: TriviaView | null;
  question: { text: string; options: string[]; correct: number } | null;
  start: () => void;
  answer: (choice: number) => void;
}

interface Options {
  userId: string;
  sendGame: (m: Record<string, unknown>) => void;
  onGame: (listen: GameListener) => () => void;
  peers: string[];
  nameOf: (id: string) => string;
  /** Called once per round I answered in, when it ends: did I win (against at least one other player)? */
  onFinished: (won: boolean, winnerName: string | null, points: number, players: number) => void;
}

export function useTrivia({ userId, sendGame, onGame, peers, nameOf, onFinished }: Options): TriviaState {
  const [manual, setManual] = useState<Round | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // Answers by round (its start time), then by person.
  const [answers, setAnswers] = useState<Record<number, Record<string, Answer[]>>>({});
  const finished = useRef(new Set<number>());

  // Trivia night rounds come from the clock; otherwise the latest round someone started.
  const night = nightRound(now);
  const manualLive = manual && phaseAt(manual, now).kind !== 'over' ? manual : null;
  const round = night ?? manualLive;
  const phase = round ? phaseAt(round, now) : null;
  const seed = round ? round.seed : -1;
  const questions = useMemo(() => (seed >= 0 ? questionsFor(seed) : []), [seed]);

  // Tick quickly during a round (for the countdown), slowly otherwise.
  const active = !!round;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), active ? 250 : 5000);
    return () => window.clearInterval(timer);
  }, [active]);

  const roundRef = useRef(round);
  useEffect(() => { roundRef.current = round; }, [round]);

  // Messages: someone started a round, or answered.
  useEffect(() => onGame((msg, from) => {
    if (msg.t === 'trivia') {
      const r = cleanRound(msg, Date.now());
      if (!r) return;
      setManual((cur) => {
        if (!cur || phaseAt(cur, Date.now()).kind === 'over') return r;
        // two rounds started at once: everyone keeps the earlier one
        return r.start < cur.start || (r.start === cur.start && r.seed < cur.seed) ? r : cur;
      });
    } else if (msg.t === 'trivia-a') {
      const r = Number(msg.r);
      const a = cleanAnswer(msg);
      if (!a || !Number.isFinite(r)) return;
      setAnswers((all) => addAnswer(all, r, from, a));
    }
  }), [onGame]);

  // Someone new walked in during a round I started: tell them about it.
  const told = useRef(0);
  const nightOn = !!night;
  const peerCount = peers.length;
  useEffect(() => {
    const r = roundRef.current;
    if (!r || nightOn || Date.now() - told.current < 3000) return;
    told.current = Date.now();
    sendGame({ t: 'trivia', start: r.start, seed: r.seed });
  }, [peerCount, sendGame, nightOn]);

  const start = useCallback(() => {
    if (roundRef.current) return;
    const r: Round = { start: Date.now(), seed: Math.floor(Math.random() * 2 ** 31) };
    setManual(r);
    sendGame({ t: 'trivia', start: r.start, seed: r.seed });
  }, [sendGame]);

  const byPerson = round ? answers[round.start] : undefined;
  const myList = byPerson?.[userId] ?? [];
  const currentQ = phase && (phase.kind === 'question' || phase.kind === 'reveal') ? phase.q : -1;
  const mine = myList.find((a) => a.q === currentQ)?.choice ?? -1;

  const answer = useCallback((choice: number) => {
    const r = roundRef.current;
    if (!r) return;
    const p = phaseAt(r, Date.now());
    if (p.kind !== 'question') return;
    const ms = Math.min(ANSWER_MS, Math.max(0, Date.now() - questionOpens(r, p.q)));
    setAnswers((all) => addAnswer(all, r.start, userId, { q: p.q, choice, ms }));
    sendGame({ t: 'trivia-a', r: r.start, q: p.q, a: choice, ms });
  }, [sendGame, userId]);

  const revealed = phase ? revealedThrough(phase) : -2;
  const board = useMemo(
    () => (revealed > -2 && byPerson ? scoreboard(new Map(Object.entries(byPerson)), questions, revealed) : []),
    [revealed, byPerson, questions],
  );
  const myRow = board.findIndex((r) => r.id === userId);

  // When a round I played in ends, count it (once).
  const roundStart = round?.start ?? 0;
  const resultsNow = phase?.kind === 'results';
  useEffect(() => {
    if (!resultsNow || !roundStart || finished.current.has(roundStart)) return;
    finished.current.add(roundStart);
    if (myRow < 0) return;
    const leader = board[0];
    const tie = board.length > 1 && board[1].points === leader.points;
    const won = board.length > 1 && !tie && leader.id === userId && leader.points > 0;
    const someoneElse = leader && leader.points > 0 && !tie && leader.id !== userId;
    onFinished(won, someoneElse ? nameOf(leader.id) : null, board[myRow].points, board.length);
  }, [resultsNow, roundStart, myRow, board, userId, nameOf, onFinished]);

  const view = ((): TriviaView | null => {
    if (!phase || !round || phase.kind === 'over') return null;
    const names = board.slice(0, 5).map((r) => ({ name: nameOf(r.id), points: r.points }));
    const title = night ? 'FRIDAY TRIVIA NIGHT' : 'SEVEN OAKS TRIVIA';
    if (phase.kind === 'intro') {
      return { title, body: `Get ready! First question in ${Math.ceil(phase.msLeft / 1000)}`, options: [], correct: -1, timer: -1, scores: [] };
    }
    if (phase.kind === 'results') {
      return { title: `${title}  ·  FINAL SCORES`, body: names.length ? `${names[0].name} wins!` : 'Nobody answered this round.', options: [], correct: -1, timer: -1, scores: names };
    }
    const q = questions[phase.q];
    if (!q) return null;
    return {
      title: `${title}  ·  QUESTION ${phase.q + 1} OF ${QUESTIONS_PER_ROUND}`,
      body: q.q,
      options: [...q.options],
      correct: phase.kind === 'reveal' ? q.correctIndex : -1,
      timer: phase.kind === 'question' ? phase.msLeft / ANSWER_MS : -1,
      scores: [],
    };
  })();

  const qNow = currentQ >= 0 ? questions[currentQ] : undefined;
  return {
    round,
    phase,
    mine,
    points: myRow >= 0 ? board[myRow].points : 0,
    place: myRow + 1,
    players: board.length,
    leaders: board.slice(0, 3).map((r) => ({ name: nameOf(r.id), points: r.points })),
    view,
    question: qNow ? { text: qNow.q, options: [...qNow.options], correct: phase?.kind === 'reveal' ? qNow.correctIndex : -1 } : null,
    start,
    answer,
  };
}

/** The answer buttons, shown on every screen while a round runs. */
export function TriviaPanel({ t, onHide, up = false }: { t: TriviaState; onHide: () => void; up?: boolean }) {
  const p = t.phase;
  if (!p || p.kind === 'over') return null;
  return (
    <div className={`so-trivia${up ? ' so-trivia-up' : ''}`} role="dialog" aria-label="Trivia">
      <div className="so-trivia-head">
        <span>Trivia on the stage</span>
        <button type="button" className="so-link" onClick={onHide}>Hide</button>
      </div>
      {p.kind === 'intro' && <div className="so-trivia-q">First question in {Math.ceil(p.msLeft / 1000)}</div>}
      {p.kind === 'results' && (
        <div className="so-trivia-q">
          {t.place > 0 ? `You finished number ${t.place} of ${t.players} with ${t.points} points.` : 'Round over. Join the next one!'}
        </div>
      )}
      {p.kind === 'results' && t.leaders.length > 0 && t.leaders[0].points > 0 && (
        <ol className="so-trivia-top" aria-label="Top scores">
          {t.leaders.map((l, i) => (
            <li key={`${l.name}-${i}`}><b>{i + 1}</b> {l.name} <span>{l.points} points</span></li>
          ))}
        </ol>
      )}
      {(p.kind === 'question' || p.kind === 'reveal') && t.question && (
        <>
          <div className="so-trivia-meta">
            Question {p.q + 1} of {QUESTIONS_PER_ROUND}
            {p.kind === 'question' && <span>{` · ${Math.ceil(p.msLeft / 1000)}s`}</span>}
            {t.place > 0 && <span>{` · ${t.points} points`}</span>}
          </div>
          <div className="so-trivia-q">{t.question.text}</div>
          <div className="so-trivia-options">
            {t.question.options.map((o, i) => {
              const picked = t.mine === i;
              const right = t.question?.correct === i;
              const cls = `so-opt${picked ? ' so-opt-picked' : ''}${right ? ' so-opt-right' : ''}${p.kind === 'reveal' && picked && !right ? ' so-opt-wrong' : ''}`;
              return (
                <button key={i} type="button" className={cls} disabled={p.kind !== 'question' || t.mine >= 0} onClick={() => t.answer(i)}>
                  <b>{LETTERS[i]}</b> {o}
                </button>
              );
            })}
          </div>
          {p.kind === 'reveal' && t.mine >= 0 && (
            <div className="so-trivia-meta">{t.question.correct === t.mine ? 'Correct!' : 'Not this time.'}</div>
          )}
        </>
      )}
    </div>
  );
}

export const TRIVIA_ROUND_MINUTES = Math.round(ROUND_MS / 60000);
