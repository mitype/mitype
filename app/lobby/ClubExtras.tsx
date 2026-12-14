'use client';
// Seven Oaks social spaces in 3D: conversation tables with topic cards,
// "Private booth" neon signs, the weekly bowling leaderboard over the lanes,
// the trivia board in front of the LED wall, and the glowing guide that shows
// a new member around on their first visit.

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { canvas, disposeAll, toTexture } from './atriumTextures';
import {
  BOOTH_ZONES, GUIDE_REACHED, GUIDE_SPOTS, HIGH_TABLE, TOPIC_TABLES, guideTrail, starterFor, topicsFor,
} from './socialMath';
import { PIT_TABLE, PLANTERS } from './clubLayout';
import { SEAL_GOLD, SEAL_GREEN } from './sevenOaksLogo';
import type { Board } from './clubData';
import type { SelfState } from './Club';

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** Small setters, so components never write to hook values directly. */
function markDirty(t: THREE.Texture) { t.needsUpdate = true; }
function setOpacity(m: THREE.Material, v: number) { m.opacity = v; }

function clampTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Wraps text to fit a width, up to `max` lines. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = w;
      if (lines.length === max) return lines;
    } else line = next;
  }
  if (line && lines.length < max) lines.push(line);
  return lines;
}

/** Glowing text: a few soft passes, then a crisp one. */
function glowText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string, blur: number) {
  ctx.save();
  ctx.shadowColor = colour;
  for (const b of [blur, blur * 0.5]) {
    ctx.shadowBlur = b;
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y);
  }
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.85;
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
}

// --- conversation tables --------------------------------------------------------------

function topicCardTexture(title: string, starter: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 320);
  if (ctx) {
    ctx.fillStyle = '#120c10';
    ctx.fillRect(0, 0, 512, 320);
    ctx.strokeStyle = SEAL_GOLD;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 492, 300);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = SEAL_GREEN;
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText('T A L K   A B O U T', 256, 34);
    ctx.font = `800 ${title.length > 18 ? 38 : 48}px ${FONT}`;
    glowText(ctx, title, 256, 66, SEAL_GOLD, 14);
    ctx.font = `500 28px ${FONT}`;
    ctx.fillStyle = '#f3efe6';
    wrap(ctx, starter, 440, 3).forEach((l, i) => ctx.fillText(l, 256, 150 + i * 36));
  }
  return clampTexture(c);
}

/** A tent card standing on a table top: the same face on both sides. */
function TentCard({ x, y, z, texture, scale = 1 }: { x: number; y: number; z: number; texture: THREE.Texture; scale?: number }) {
  const w = 0.34 * scale;
  const h = 0.21 * scale;
  const lean = 0.22;
  return (
    <group position={[x, y, z]}>
      {[0, Math.PI].map((r) => (
        <group key={r} rotation={[0, r, 0]}>
          <mesh position={[0, (h / 2) * Math.cos(lean), Math.sin(lean) * h / 2]} rotation={[-lean, 0, 0]}>
            <planeGeometry args={[w, h]} />
            <meshBasicMaterial map={texture} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function TopicTables() {
  // The topics change weekly and the starter question daily; a visit is short, so read once.
  const [now] = useState(() => Date.now());
  const cards = useMemo(() => topicsFor(now).map((t) => topicCardTexture(t.title, starterFor(t, now))), [now]);
  const mats = useMemo(() => ({
    top: new THREE.MeshPhysicalMaterial({ color: '#16100c', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 }),
    metal: new THREE.MeshStandardMaterial({ color: '#c9a25a', metalness: 0.9, roughness: 0.25 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(SEAL_GOLD).multiplyScalar(2.2), toneMapped: false }),
  }), []);
  useEffect(() => () => { disposeAll([...cards, ...Object.values(mats)]); }, [cards, mats]);
  return (
    <group>
      {TOPIC_TABLES.map((t, i) => (
        t.high ? (
          <group key={t.id} position={[t.x, 0, t.z]}>
            <mesh position={[0, 0.02, 0]} material={mats.metal}>
              <cylinderGeometry args={[0.3, 0.32, 0.04, 28]} />
            </mesh>
            <mesh position={[0, HIGH_TABLE.h / 2, 0]} material={mats.metal}>
              <cylinderGeometry args={[0.035, 0.035, HIGH_TABLE.h, 12]} />
            </mesh>
            <mesh position={[0, HIGH_TABLE.h - 0.02, 0]} material={mats.top}>
              <cylinderGeometry args={[HIGH_TABLE.r, HIGH_TABLE.r, 0.04, 36]} />
            </mesh>
            {/* a thin glowing gold ring around the edge */}
            <mesh position={[0, HIGH_TABLE.h - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.glow}>
              <torusGeometry args={[HIGH_TABLE.r, 0.008, 6, 48]} />
            </mesh>
            <TentCard x={0} y={HIGH_TABLE.h} z={0} texture={cards[i]} />
          </group>
        ) : (
          <TentCard key={t.id} x={PIT_TABLE.x} y={PIT_TABLE.h} z={PIT_TABLE.z} texture={cards[i]} scale={1.15} />
        )
      ))}
    </group>
  );
}

// --- plant bed lights ----------------------------------------------------------------------

/** A soft round glow, drawn once (bright centre fading out). */
function glowDotTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 64);
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,236,200,0.7)');
    g.addColorStop(1, 'rgba(255,220,170,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return clampTexture(c);
}

/**
 * Uplights set into the soil of every plant bed so the plants read in the
 * dark: a warm puck in each corner with a soft pool of light on the soil. On
 * high quality each bed also gets a real spotlight that washes up through the
 * leaves (no glowing tube, the light only shows where it lands on the plant,
 * the ceiling and the wall behind).
 */
function PlanterWash({ x, y, z }: { x: number; y: number; z: number }) {
  // The spotlight needs somewhere to look: a point straight above the bed.
  const target = useMemo(() => {
    const t = new THREE.Object3D();
    t.position.set(x, y + 3, z);
    return t;
  }, [x, y, z]);
  return (
    <>
      <primitive object={target} />
      <spotLight
        position={[x, y + 0.04, z]}
        target={target}
        angle={0.95}
        penumbra={1}
        intensity={9}
        distance={4.2}
        decay={2}
        color="#ffcf8a"
      />
    </>
  );
}

export function PlanterLights({ quality }: { quality: 'high' | 'low' }) {
  const glow = useMemo(() => glowDotTexture(), []);
  const mats = useMemo(() => ({
    rim: new THREE.MeshStandardMaterial({ color: '#2a2630', metalness: 0.8, roughness: 0.3 }),
    lens: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2b0').multiplyScalar(3), toneMapped: false }),
    halo: new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color('#ffcf8a').multiplyScalar(1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    // soft warm light spilling over the soil, brighter near the middle of each bed
    spill: new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color('#ffb870').multiplyScalar(0.55), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  }), [glow]);
  useEffect(() => () => { glow.dispose(); disposeAll(Object.values(mats)); }, [glow, mats]);
  const lights = useMemo(() => PLANTERS.flatMap((p, i) => {
    const ix = p.w / 2 - 0.2;
    const iz = p.d / 2 - 0.2;
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], k) => ({ key: `${i}-${k}`, x: p.x + sx * ix, y: p.h + 0.006, z: p.z + sz * iz }));
  }), []);
  return (
    <group>
      {lights.map((l) => (
        <group key={l.key} position={[l.x, l.y, l.z]}>
          {/* the metal ring and the glowing lens, flush with the soil */}
          <mesh position={[0, 0.006, 0]} material={mats.rim}>
            <cylinderGeometry args={[0.05, 0.055, 0.012, 20]} />
          </mesh>
          <mesh position={[0, 0.0125, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.lens}>
            <circleGeometry args={[0.036, 20]} />
          </mesh>
          {/* a soft pool of light on the soil */}
          <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.halo} renderOrder={2}>
            <planeGeometry args={[0.42, 0.42]} />
          </mesh>
        </group>
      ))}
      {PLANTERS.map((p, i) => (
        <mesh key={`sp${i}`} position={[p.x, p.h + 0.012, p.z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.spill} renderOrder={1}>
          <planeGeometry args={[p.w * 0.95, p.d * 0.95]} />
        </mesh>
      ))}
      {quality === 'high' && PLANTERS.map((p, i) => (
        <PlanterWash key={`wash${i}`} x={p.x} y={p.h} z={p.z} />
      ))}
    </group>
  );
}

// --- private booth signs -----------------------------------------------------------------

export function BoothSigns() {
  const sign = useMemo(() => {
    const [c, ctx] = canvas(512, 128);
    if (ctx) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 54px ${FONT}`;
      glowText(ctx, 'Private booth', 256, 56, '#b56bff', 22);
      ctx.font = `600 22px ${FONT}`;
      ctx.fillStyle = '#e8dcff';
      ctx.fillText('Only people in here can hear you', 256, 106);
    }
    return clampTexture(c);
  }, []);
  useEffect(() => () => sign.dispose(), [sign]);
  return (
    <group>
      {BOOTH_ZONES.map((b) => (
        <mesh key={b.id} position={[b.sign.x, b.sign.y, b.sign.z]} rotation={[0, b.sign.r, 0]}>
          <planeGeometry args={[1.6, 0.4]} />
          <meshBasicMaterial map={sign} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

// --- the weekly bowling leaderboard ----------------------------------------------------------

/**
 * Hangs over the bowling lanes, facing the bowlers, just under the dropped
 * ceiling (4.2 m) and a little in front of the BOWL signs, so the signs and
 * the lane screens still show beneath it.
 */
export const BOARD_SPOT = { x: -9.8, y: 3.5, z: 11.0, w: 2.6, h: 1.3 } as const;
const BOARD_HANG_FROM = 4.2;

function drawBoard(ctx: CanvasRenderingContext2D, board: Board) {
  const W = 1024;
  const H = 512;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0b0809';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = SEAL_GOLD;
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = `800 58px ${FONT}`;
  glowText(ctx, 'BOWLING LEADERS', W / 2, 70, '#ff9f2e', 22);
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = SEAL_GREEN;
  ctx.fillText('THIS WEEK  ·  BEST GAME COUNTS', W / 2, 122);
  ctx.textAlign = 'left';
  if (board.top.length === 0) {
    ctx.textAlign = 'center';
    ctx.font = `500 34px ${FONT}`;
    ctx.fillStyle = '#f3efe6';
    ctx.fillText('No games yet this week.', W / 2, 230);
    ctx.fillText('Bowl a game to take the top spot!', W / 2, 280);
  }
  board.top.forEach((r, i) => {
    const y = 175 + i * 52;
    ctx.font = `800 36px ${FONT}`;
    ctx.fillStyle = i === 0 ? SEAL_GOLD : '#7fe3ff';
    ctx.fillText(`${i + 1}`, 90, y);
    ctx.font = `600 36px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    const name = r.username.length > 20 ? `${r.username.slice(0, 19)}…` : r.username;
    ctx.fillText(`@${name}`, 150, y);
    ctx.textAlign = 'right';
    ctx.font = `800 36px ${FONT}`;
    ctx.fillStyle = i === 0 ? SEAL_GOLD : '#ffffff';
    ctx.fillText(String(r.score), W - 90, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.font = `600 28px ${FONT}`;
  if (board.champion) {
    glowText(ctx, `★ Last week's champion: @${board.champion.username} (${board.champion.score})`, W / 2, H - 50, SEAL_GOLD, 12);
  } else {
    ctx.fillStyle = '#c9b99a';
    ctx.fillText('The week ends Friday at 7 PM Pacific. Top score is crowned champion.', W / 2, H - 50);
  }
}

export function Leaderboard({ board }: { board: Board }) {
  const tex = useMemo(() => {
    const [c, ctx] = canvas(1024, 512);
    return { c, ctx, t: clampTexture(c) };
  }, []);
  useEffect(() => {
    if (!tex.ctx) return;
    drawBoard(tex.ctx, board);
    markDirty(tex.t);
  }, [tex, board]);
  const mats = useMemo(() => ({
    face: new THREE.MeshBasicMaterial({ map: tex.t, toneMapped: false }),
    frame: new THREE.MeshStandardMaterial({ color: '#141018', metalness: 0.6, roughness: 0.35 }),
    cable: new THREE.MeshStandardMaterial({ color: '#2a2a30', metalness: 0.8, roughness: 0.4 }),
  }), [tex]);
  useEffect(() => () => { tex.t.dispose(); disposeAll(Object.values(mats)); }, [tex, mats]);
  const { x, y, z, w, h } = BOARD_SPOT;
  const cableLen = Math.max(0.04, BOARD_HANG_FROM - (y + h / 2));
  return (
    <group position={[x, y, z]}>
      <mesh material={mats.frame}>
        <boxGeometry args={[w + 0.08, h + 0.08, 0.06]} />
      </mesh>
      <mesh position={[0, 0, 0.032]} material={mats.face}>
        <planeGeometry args={[w, h]} />
      </mesh>
      {[-w / 2 + 0.2, w / 2 - 0.2].map((cx) => (
        <mesh key={cx} position={[cx, h / 2 + cableLen / 2, 0]} material={mats.cable}>
          <cylinderGeometry args={[0.006, 0.006, cableLen, 6]} />
        </mesh>
      ))}
    </group>
  );
}

// --- trivia board ---------------------------------------------------------------------------

/** What the trivia board shows; drawn by TriviaBoard. */
export interface TriviaView {
  title: string;
  /** Big centre text (a question, or a countdown). */
  body: string;
  options: string[];
  /** Highlight this option as the right answer (reveal), or -1. */
  correct: number;
  /** 0 to 1, the time left (or -1 for no bar). */
  timer: number;
  /** Scores to list (results, or the leaders during a round). */
  scores: Array<{ name: string; points: number }>;
}

export const TRIVIA_BOARD = { x: 0, y: 3.55, z: -8.8, w: 7.2, h: 3.0 } as const;

function drawTrivia(ctx: CanvasRenderingContext2D, v: TriviaView) {
  const W = 1440;
  const H = 600;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(8, 6, 12, 0.92)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = SEAL_GOLD;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, W - 16, H - 16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 40px ${FONT}`;
  glowText(ctx, v.title, W / 2, 52, SEAL_GREEN, 14);
  const hasOptions = v.options.length === 4;
  const hasScores = v.scores.length > 0 && !hasOptions;
  ctx.font = `700 ${hasOptions ? 46 : 64}px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  const lines = wrap(ctx, v.body, W - 160, hasOptions ? 2 : 3);
  const top = hasOptions ? 130 : hasScores ? 125 : 250 - (lines.length - 1) * 38;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * (hasOptions ? 56 : 76)));
  if (hasOptions) {
    const letters = ['A', 'B', 'C', 'D'];
    v.options.forEach((o, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 70 + col * 660;
      const y = 270 + row * 120;
      const right = v.correct === i;
      const dim = v.correct >= 0 && !right;
      ctx.globalAlpha = dim ? 0.35 : 1;
      ctx.fillStyle = right ? 'rgba(58, 168, 108, 0.9)' : 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(x, y, 640, 96);
      ctx.strokeStyle = right ? '#3dff9b' : SEAL_GOLD;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, 640, 96);
      ctx.textAlign = 'left';
      ctx.font = `800 40px ${FONT}`;
      ctx.fillStyle = SEAL_GOLD;
      ctx.fillText(letters[i], x + 24, y + 48);
      ctx.font = `600 ${o.length > 30 ? 28 : 36}px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(wrap(ctx, o, 560, 1)[0] ?? '', x + 74, y + 48);
      ctx.globalAlpha = 1;
    });
  }
  if (hasScores) {
    ctx.textAlign = 'left';
    v.scores.slice(0, 5).forEach((s, i) => {
      const y = 220 + i * 64;
      ctx.font = `800 40px ${FONT}`;
      ctx.fillStyle = i === 0 ? SEAL_GOLD : '#7fe3ff';
      ctx.fillText(`${i + 1}`, 380, y);
      ctx.font = `600 40px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(s.name, 440, y);
      ctx.textAlign = 'right';
      ctx.fillText(String(s.points), 1060, y);
      ctx.textAlign = 'left';
    });
  }
  if (v.timer >= 0) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(70, H - 44, W - 140, 14);
    ctx.fillStyle = v.timer > 0.3 ? SEAL_GREEN : '#ff2e8f';
    ctx.fillRect(70, H - 44, (W - 140) * Math.max(0, Math.min(1, v.timer)), 14);
  }
}

export function TriviaBoard({ view }: { view: TriviaView | null }) {
  const tex = useMemo(() => {
    const [c, ctx] = canvas(1440, 600);
    return { c, ctx, t: clampTexture(c) };
  }, []);
  useEffect(() => {
    if (!tex.ctx || !view) return;
    drawTrivia(tex.ctx, view);
    markDirty(tex.t);
  }, [tex, view]);
  useEffect(() => () => tex.t.dispose(), [tex]);
  const { x, y, z, w, h } = TRIVIA_BOARD;
  return (
    <mesh position={[x, y, z]} visible={!!view} renderOrder={3}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={tex.t} transparent toneMapped={false} />
    </mesh>
  );
}

// --- first visit guide --------------------------------------------------------------------------

function labelTexture(text: string): { t: THREE.CanvasTexture; aspect: number } {
  const [c, ctx] = canvas(512, 128);
  if (ctx) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 64px ${FONT}`;
    glowText(ctx, text, 256, 64, SEAL_GOLD, 24);
  }
  return { t: clampTexture(c), aspect: 4 };
}

function chevronTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 128);
  if (ctx) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = SEAL_GOLD;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(24, 84);
    ctx.lineTo(64, 40);
    ctx.lineTo(104, 84);
    ctx.stroke();
  }
  return clampTexture(c);
}

/**
 * Glowing beacons at the bar, the stage and the games, with a trail of
 * chevrons on the floor from where the member walked in. Each beacon fades
 * once they reach it.
 */
export function FirstVisitGuide({ from, selfRef }: { from: [number, number]; selfRef: MutableRefObject<SelfState> }) {
  const labels = useMemo(() => GUIDE_SPOTS.map((s) => labelTexture(s.label)), []);
  const chevron = useMemo(() => chevronTexture(), []);
  const trails = useMemo(() => GUIDE_SPOTS.map((s) => guideTrail(from[0], from[1], s.x, s.z, 1.1, 6.5)), [from]);
  const mats = useMemo(() => ({
    beam: new THREE.MeshBasicMaterial({ color: new THREE.Color(SEAL_GOLD).multiplyScalar(1.4), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    ring: new THREE.MeshBasicMaterial({ color: new THREE.Color(SEAL_GOLD).multiplyScalar(2), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
    chevron: new THREE.MeshBasicMaterial({ map: chevron, color: new THREE.Color(SEAL_GOLD).multiplyScalar(1.6), transparent: true, depthWrite: false, toneMapped: false }),
  }), [chevron]);
  useEffect(() => () => { disposeAll([...labels.map((l) => l.t), chevron, ...Object.values(mats)]); }, [labels, chevron, mats]);
  const groups = useRef<Array<THREE.Group | null>>([]);
  const reached = useRef(GUIDE_SPOTS.map(() => false));
  const fade = useRef(GUIDE_SPOTS.map(() => 1));

  useFrame(({ clock }, dt) => {
    const me = selfRef.current;
    const pulse = 0.75 + 0.25 * Math.sin(clock.elapsedTime * 3);
    GUIDE_SPOTS.forEach((s, i) => {
      if (!reached.current[i] && Math.hypot(me.x - s.x, me.z - s.z) < GUIDE_REACHED) reached.current[i] = true;
      if (reached.current[i]) fade.current[i] = Math.max(0, fade.current[i] - dt * 1.5);
      const g = groups.current[i];
      if (!g) return;
      g.visible = fade.current[i] > 0.01;
      g.scale.setScalar(0.85 + 0.15 * fade.current[i]);
    });
    setOpacity(mats.ring, 0.9 * pulse);
    setOpacity(mats.beam, 0.07 * pulse);
  });

  return (
    <group>
      {GUIDE_SPOTS.map((s, i) => (
        <group key={s.key} ref={(g) => { groups.current[i] = g; }}>
          <group position={[s.x, 0, s.z]}>
            <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.ring} renderOrder={9}>
              <ringGeometry args={[0.7, 0.85, 48]} />
            </mesh>
            <mesh position={[0, 1.6, 0]} material={mats.beam}>
              <cylinderGeometry args={[0.2, 0.32, 3.2, 24, 1, true]} />
            </mesh>
            <sprite position={[0, 3.45, 0]} scale={[labels[i].aspect * 0.5, 0.5, 1]} renderOrder={11}>
              <spriteMaterial map={labels[i].t} transparent depthWrite={false} toneMapped={false} />
            </sprite>
          </group>
          {trails[i].map((p, k) => (
            <mesh key={k} position={[p.x, 0.025, p.z]} rotation={[-Math.PI / 2, 0, p.r + Math.PI]} material={mats.chevron} renderOrder={9}>
              <planeGeometry args={[0.5, 0.5]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
