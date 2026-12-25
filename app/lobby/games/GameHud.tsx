'use client';
// The on screen panel while playing or watching a game: who is playing, whose
// turn it is, the score, and the controls for that game.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { GAME_NAMES, type Station } from './stations';
import { HOUSE, gameOver, turnSeat, type GameStore, type TableState } from './gameStore';
import { MAX_SPEED, simulateShot, afterShot } from './poolGame';
import { simulateBowl } from './bowlingPhysics';
import { rollBall, totalScore } from './bowlingRules';
import { throwDart, gaussian } from './dartsRules';
import { aimSway } from './Darts3D';
import type { Aims, GameSession } from './Games';
import { setGamePanel } from '../viewFrame';
import { nudgeDartAim, setBowlAim, setPoolDirection, setPoolPower } from './aims';

interface Props {
  store: GameStore;
  table: TableState;
  station: Station;
  session: GameSession;
  nameOf: (id: string) => string;
  rolling: boolean;
  aims: Aims;
  onLeave: () => void;
}

/** A layer behind the panel: drag on the screen to aim. */
function AimDrag({ onDrag }: { onDrag: (dx: number, dy: number) => void }) {
  const last = useRef<{ x: number; y: number; id: number } | null>(null);
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    last.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const l = last.current;
    if (!l || l.id !== e.pointerId) return;
    onDrag(e.clientX - l.x, e.clientY - l.y);
    last.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const up = () => { last.current = null; };
  return <div className="lg-drag" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
}

/** Tells the picture where this panel is, so the game is drawn beside it. */
function useGamePanel(zoom: number) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const tell = () => { const { left, top, right, bottom } = el.getBoundingClientRect(); setGamePanel({ left, top, right, bottom, zoom }); };
    tell();
    // (once more when it has finished popping up)
    const t = window.setTimeout(tell, 220);
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(tell) : null;
    watch?.observe(el);
    window.addEventListener('resize', tell);
    return () => { window.clearTimeout(t); watch?.disconnect(); window.removeEventListener('resize', tell); setGamePanel(null); };
  }, [zoom]);
  return panel;
}

/** A power bar that swings up and down; press to lock it in. */
function usePowerSwing(active: boolean): number {
  const [power, setPower] = useState(0.5);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      setPower(0.5 - 0.5 * Math.cos(t * 2.6));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return power;
}

function statusLine(t: TableState, me: string, nameOf: (id: string) => string, store: GameStore): string {
  const g = t.game;
  const seats = store.seatsOf(t);
  const empty = seats.filter((p) => !p).length;
  const mine = t.players.indexOf(me);
  if (!g) {
    if (t.kind === 'chess' || t.kind === 'checkers') return 'Waiting for a second player';
    return 'Press Start when everyone is here';
  }
  if (gameOver(t)) {
    switch (g.kind) {
      case 'chess': {
        if (g.s.status === 'checkmate') {
          const winner = g.s.turn === 'w' ? 1 : 0;
          return winner === mine ? 'Checkmate. You win!' : `Checkmate. ${nameOf(t.players[winner])} wins`;
        }
        return g.s.status === 'stalemate' ? 'Stalemate. A draw' : 'A draw';
      }
      case 'checkers': {
        if (g.s.winner === null) return 'A draw';
        const winner = g.s.winner === 'r' ? 0 : 1;
        return winner === mine ? 'You win!' : `${nameOf(t.players[winner])} wins`;
      }
      case 'pool':
        if (g.s.winner === null) return g.s.message || 'Game over';
        return g.s.winner === mine ? `You win! ${g.s.message}` : `${nameOf(t.players[g.s.winner])} wins. ${g.s.message}`;
      case 'darts':
        return g.s.winner === mine ? 'Game shot. You win!' : `${nameOf(t.players[g.s.winner ?? 0])} wins`;
      case 'bowling': {
        const scores = g.s.rolls.map((r) => totalScore(r));
        const best = Math.max(...scores);
        const who = scores.indexOf(best);
        return scores.length > 1 ? `${who === mine ? 'You win' : `${nameOf(t.players[who])} wins`} with ${best}` : `Final score ${best}`;
      }
    }
  }
  if ((t.kind === 'chess' || t.kind === 'checkers') && empty > 0) return 'Waiting for a second player';
  const seat = turnSeat(t);
  const turnName = seat === mine ? 'Your turn' : `${nameOf(t.players[seat])}'s turn`;
  const extra = g.kind === 'chess' && g.s.status === 'check' ? 'Check! ' : g.kind === 'pool' || g.kind === 'darts' || g.kind === 'bowling' ? (g.s.message ? `${g.s.message}. ` : '') : '';
  return `${extra}${turnName}`;
}

export function GameHud({ store, table, station, session, nameOf, rolling, aims, onLeave }: Props) {
  const panel = useGamePanel(table.kind === 'darts' ? 1.5 : 1);
  const me = store.me;
  const g = table.game;
  const seats = store.seatsOf(table);
  const mySeat = table.players.indexOf(me);
  const playing = session.mode === 'play' && mySeat >= 0;
  const over = gameOver(table);
  const board = table.kind === 'chess' || table.kind === 'checkers';
  const myTurn = playing && !!g && !over && turnSeat(table) === mySeat && !rolling && (!board || seats.every(Boolean));
  const canAddHouse = playing && board && seats.some((p) => !p);
  const powerSwinging = myTurn && (table.kind === 'bowling' || table.kind === 'pool');
  const swing = usePowerSwing(powerSwinging);
  const [laneX, setLaneX] = useState(0);
  const [curve, setCurve] = useState(0);

  // Keep the 3D aim in step with the sliders and the swinging power bar.
  useEffect(() => { setBowlAim(aims.bowl, laneX, curve); }, [aims, laneX, curve]);
  useEffect(() => { setPoolPower(aims.pool, swing); }, [aims, swing]);

  const shootPool = () => {
    if (!myTurn || g?.kind !== 'pool') return;
    const a = aims.pool.current;
    const shot = { dx: a.dx, dz: a.dz, speed: 0.6 + swing * (MAX_SPEED - 0.6) };
    store.change(table.id, (cur) => {
      const cg = cur.game;
      if (cg?.kind !== 'pool') return null;
      const result = simulateShot(cg.s.balls, shot);
      return { ...cur, game: { kind: 'pool', s: afterShot(cg.s, result), shot: { n: (cg.shot?.n ?? 0) + 1, before: cg.s.balls, params: shot } } };
    });
  };

  const throwAtBoard = () => {
    if (!myTurn || g?.kind !== 'darts') return;
    const [sx, sy] = aimSway(performance.now() / 1000);
    const a = aims.darts.current;
    const x = a.x + sx + gaussian() * 0.012;
    const y = a.y + sy + gaussian() * 0.012;
    store.change(table.id, (cur) => {
      const cg = cur.game;
      if (cg?.kind !== 'darts') return null;
      return { ...cur, game: { kind: 'darts', s: throwDart(cg.s, x, y), dart: { n: (cg.dart?.n ?? 0) + 1, x, y } } };
    });
  };

  const bowl = () => {
    if (!myTurn || g?.kind !== 'bowling') return;
    // Aim at the head pin from wherever you let go, nudged by the curve.
    const params = { x: laneX, dx: -laneX * 0.11 - curve * 0.05, dz: -1, speed: 5 + swing * 4, hook: curve };
    store.change(table.id, (cur) => {
      const cg = cur.game;
      if (cg?.kind !== 'bowling') return null;
      const result = simulateBowl(cg.s.standing, params);
      return { ...cur, game: { kind: 'bowling', s: rollBall(cg.s, result.knocked), ball: { n: (cg.ball?.n ?? 0) + 1, standing: cg.s.standing, params } } };
    });
  };

  const turnPool = (dx: number) => setPoolDirection(aims.pool, -dx * 0.004);
  const moveDartAim = (dx: number, dy: number) => nudgeDartAim(aims.darts, dx * 0.0006, -dy * 0.0006);

  const scores = (() => {
    if (!g) return null;
    if (g.kind === 'darts') return g.s.scores.map((s, i) => `${nameOf(table.players[i])} ${s}`).join('   ');
    if (g.kind === 'bowling') return g.s.rolls.map((r, i) => `${nameOf(table.players[i])} ${totalScore(r)}`).join('   ');
    if (g.kind === 'pool') {
      return g.s.groups.map((grp, i) => `${nameOf(table.players[i])}${grp ? ` (${grp})` : ''}`).join('   ');
    }
    return null;
  })();

  return (
    <>
      {myTurn && table.kind === 'pool' && <AimDrag onDrag={(dx) => turnPool(dx)} />}
      {myTurn && table.kind === 'darts' && <AimDrag onDrag={moveDartAim} />}
      <div ref={panel} className="lg-hud" role="dialog" aria-label={GAME_NAMES[table.kind]}>
        <div className="lg-head">
          <span className="lg-title">{station.label}</span>
          <span className="lg-mode">{playing ? 'Player' : 'Watching'}</span>
        </div>
        <div className="lg-players">
          {seats.map((p, i) => (
            <span key={i} className={`lg-player${g && !over && turnSeat(table) === i ? ' lg-turn' : ''}`}>
              {p ? (p === HOUSE ? 'Practice partner' : p === me ? 'You' : nameOf(p)) : 'Open seat'}
            </span>
          ))}
        </div>
        <div className="lg-status" aria-live="polite">{rolling ? 'Rolling...' : statusLine(table, me, nameOf, store)}</div>
        {scores && <div className="lg-scores">{scores}</div>}

        {myTurn && table.kind === 'pool' && (
          <div className="lg-controls">
            <div className="lg-hint">Drag to aim. The bar sets the power.</div>
            <div className="lg-power"><i style={{ width: `${Math.round(swing * 100)}%` }} /></div>
            <button type="button" className="lg-go" onClick={shootPool}>Shoot</button>
          </div>
        )}
        {myTurn && table.kind === 'darts' && (
          <div className="lg-controls">
            <div className="lg-hint">Drag to aim, then throw. Dart {(g?.kind === 'darts' ? g.s.dart : 0) + 1} of 3.</div>
            <button type="button" className="lg-go" onClick={throwAtBoard}>Throw</button>
          </div>
        )}
        {myTurn && table.kind === 'bowling' && (
          <div className="lg-controls">
            <label className="lg-slider">
              <span>Position</span>
              <input type="range" min={-40} max={40} value={Math.round(laneX * 100)} onChange={(e) => setLaneX(Number(e.target.value) / 100)} aria-label="Where to let go" />
            </label>
            <label className="lg-slider">
              <span>Curve</span>
              <input type="range" min={-100} max={100} value={Math.round(curve * 100)} onChange={(e) => setCurve(Number(e.target.value) / 100)} aria-label="Curve" />
            </label>
            <div className="lg-power"><i style={{ width: `${Math.round(swing * 100)}%` }} /></div>
            <button type="button" className="lg-go" onClick={bowl}>Bowl</button>
          </div>
        )}
        {myTurn && board && <div className="lg-hint">Tap one of your pieces, then a glowing spot.</div>}

        <div className="lg-buttons">
          {playing && !board && (!g || over) && (
            <button type="button" className="lb-move" onClick={() => store.restart(table.id)}>Start</button>
          )}
          {playing && g && !board && !over && (
            <button type="button" className="lb-move" onClick={() => store.restart(table.id)}>Restart</button>
          )}
          {playing && board && g && (
            <button type="button" className="lb-move" onClick={() => store.restart(table.id)}>New game</button>
          )}
          {canAddHouse && (
            <button type="button" className="lb-move" onClick={() => store.addHouse(table.id)}>Play the practice partner</button>
          )}
          <button type="button" className="lb-move" onClick={onLeave}>{playing ? 'Leave game' : 'Stop watching'}</button>
        </div>
      </div>
    </>
  );
}

