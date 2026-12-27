// Two players answering at the same moment.
//
// Every game saves its whole state. In games where both players act at once,
// the second save used to wipe the first player's answer. Before saving, the
// newest state is read and the two are combined here. Turn based games are
// left alone: only one player can move at a time.

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Games where both players can act at the same time. */
const AT_ONCE = new Set(['wyr', 'tot', 'trivia', 'lyricquote', 'battleship', 'hangman']);

export function playsAtOnce(gameType: string): boolean {
  return AT_ONCE.has(gameType);
}

function maxScores(a: any, b: any): Record<string, number> {
  const out: Record<string, number> = { ...(a ?? {}) };
  for (const [id, n] of Object.entries((b ?? {}) as Record<string, number>)) out[id] = Math.max(out[id] ?? 0, n);
  return out;
}

/** The state to save, given what is stored now and what this player wants to save. */
export function mergeGameState(gameType: string, stored: any, mine: any, me: string): any {
  if (!playsAtOnce(gameType) || !stored || !mine) return mine;

  if (gameType === 'wyr' || gameType === 'tot' || gameType === 'trivia') {
    if (!Array.isArray(stored.rounds) || !Array.isArray(mine.rounds)) return mine;
    if (stored.currentRound > mine.currentRound) return stored; // the game already moved on
    const rounds = mine.rounds.map((r: any, i: number) => {
      const theirs = stored.rounds[i];
      return theirs ? { ...r, answers: { ...r.answers, ...theirs.answers, ...(r.answers?.[me] !== undefined ? { [me]: r.answers[me] } : {}) } } : r;
    });
    return { ...mine, rounds, scores: maxScores(stored.scores, mine.scores) };
  }

  if (gameType === 'lyricquote') {
    if (!stored.phase || !mine.phase) return mine;
    if (stored.roundNumber > mine.roundNumber) return stored;
    if (stored.roundNumber === mine.roundNumber && stored.phase !== 'playing' && mine.phase === 'playing') return stored;
    if (stored.roundNumber === mine.roundNumber && stored.phase === 'playing' && mine.phase === 'playing') {
      return { ...mine, responses: { ...stored.responses, ...mine.responses } };
    }
    return mine;
  }

  if (gameType === 'hangman') {
    if (!stored.entry || !mine.entry) return mine;
    if (stored.round > mine.round) return stored;
    if (stored.round < mine.round) return mine;
    if (stored.roundResult && !mine.roundResult) return stored;
    if (stored.roundResult || mine.roundResult) return mine;
    const word = String(mine.entry.word);
    const letters: string[] = [...new Set<string>([...stored.guessedLetters, ...mine.guessedLetters])];
    const wrongCount = letters.filter((l) => !word.includes(l)).length;
    const out = {
      ...mine,
      guessedLetters: letters,
      wrongCount,
      hintRevealed: !!(stored.hintRevealed || mine.hintRevealed),
      lastCorrectBy: mine.lastCorrectBy ?? stored.lastCorrectBy ?? null,
    };
    // Together the two guesses may have finished the word, or used the last try.
    if (word.split('').every((ch) => !/[a-z]/.test(ch) || letters.includes(ch))) {
      const credit = out.lastCorrectBy ?? me;
      return { ...out, roundResult: 'won', scores: { ...mine.scores, [credit]: (mine.scores?.[credit] ?? 0) + 1 } };
    }
    return wrongCount >= mine.maxWrong ? { ...out, roundResult: 'lost' } : out;
  }

  // Battleship: both place their ships at the same time, then take turns.
  if (stored.phase !== 'placing' || !mine.fleets) return stored.phase === 'playing' && mine.phase === 'placing' ? stored : mine;
  const fleets = { ...stored.fleets, ...mine.fleets };
  const ready = Object.values(fleets).filter((f: any) => f?.locked).length === 2;
  return {
    ...mine,
    fleets,
    shots: { ...stored.shots, ...mine.shots },
    phase: mine.phase === 'placing' && ready ? 'playing' : mine.phase,
  };
}
