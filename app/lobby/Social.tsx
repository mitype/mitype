'use client';
// Talking to people in the lobby: glowing name tags, speech bubbles, the chat
// bar and log, and the microphone button.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import * as THREE from 'three';
import { CHAT_MAX, isOutside } from './lobbyMath';
import type { LobbyVoice, MicState } from './lobbyVoice';

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

// --- name tags ------------------------------------------------------------------

const TAG_PX = 96;

/** A neon name tag: glowing @username on a dark glass pill, with a glowing edge. */
/** Earned name tag colours (Seven Oaks perks), and the weekly bowling champion's gold. */
export type TagStyle = 'gold' | 'green' | 'champion' | undefined;
const TAG_EDGE: Record<string, string> = { gold: '#ffc94d', green: '#3dff9b', champion: '#ffc94d' };

function glowTagTexture(text: string, speaking: boolean, style?: TagStyle): { texture: THREE.CanvasTexture; aspect: number } {
  if (style === 'champion') text = `\u2605 ${text}`;
  const probe = document.createElement('canvas').getContext('2d');
  const font = `700 ${Math.round(TAG_PX * 0.42)}px ${FONT}`;
  let textW = 200;
  if (probe) {
    probe.font = font;
    textW = Math.ceil(probe.measureText(text).width);
  }
  const pad = TAG_PX * 0.55;
  const glow = TAG_PX * 0.3;
  const w = textW + pad * 2 + glow * 2;
  const h = TAG_PX + glow * 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const edge = speaking ? '#ff2e8f' : (style && TAG_EDGE[style]) || '#38d6ff';
    const x0 = glow;
    const y0 = glow;
    const pw = w - glow * 2;
    const r = TAG_PX / 2;
    const pill = () => {
      ctx.beginPath();
      ctx.moveTo(x0 + r, y0);
      ctx.lineTo(x0 + pw - r, y0);
      ctx.arc(x0 + pw - r, y0 + r, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(x0 + r, y0 + TAG_PX);
      ctx.arc(x0 + r, y0 + r, r, Math.PI / 2, (Math.PI * 3) / 2);
      ctx.closePath();
    };
    // outer glow
    ctx.shadowColor = edge;
    ctx.shadowBlur = glow * 0.9;
    ctx.fillStyle = 'rgba(10, 8, 20, 0.72)';
    pill();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 4;
    ctx.strokeStyle = edge;
    pill();
    ctx.stroke();
    // glowing text
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = edge;
    ctx.shadowBlur = TAG_PX * 0.25;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, w / 2, h / 2 + 2);
    ctx.shadowBlur = 0;
    ctx.fillText(text, w / 2, h / 2 + 2);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: w / h };
}

/** Height of a tag in metres at normal distance (it grows a little when far away). */
export const GLOW_TAG_HEIGHT = 0.22;
const TAG_BRIGHT = new THREE.Color(1.25, 1.25, 1.25);

/**
 * Tags show over furniture, but not through the club's walls: with one of you
 * inside and the other out on the terrace, a wall between you hides the tag.
 */
function hideBehindWalls(this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera, _g: THREE.BufferGeometry, material: THREE.Material) {
  material.depthTest = isOutside(camera.matrixWorld.elements[12]) !== isOutside(this.matrixWorld.elements[12]);
}

export function GlowTag({ text, speaking, style }: { text: string; speaking: boolean; style?: TagStyle }) {
  const tag = useMemo(() => glowTagTexture(text, speaking, style), [text, speaking, style]);
  useEffect(() => () => tag.texture.dispose(), [tag]);
  return (
    <sprite scale={[GLOW_TAG_HEIGHT * tag.aspect, GLOW_TAG_HEIGHT, 1]} renderOrder={10} onBeforeRender={hideBehindWalls}>
      {/* brighter than white, so the bloom makes it glow */}
      <spriteMaterial map={tag.texture} color={TAG_BRIGHT} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
    </sprite>
  );
}

// --- speech bubbles -----------------------------------------------------------------

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test;
    } else {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+\S*$/, '')}...`;
  }
  return lines;
}

function bubbleTexture(text: string): { texture: THREE.CanvasTexture; aspect: number } {
  const size = 40;
  const font = `500 ${size}px ${FONT}`;
  const maxW = 560;
  const probe = document.createElement('canvas').getContext('2d');
  let lines = [text];
  let widest = 300;
  if (probe) {
    probe.font = font;
    lines = wrapLines(probe, text, maxW, 4);
    widest = Math.max(...lines.map((l) => probe.measureText(l).width));
  }
  const pad = 28;
  const tail = 22;
  const w = Math.ceil(Math.min(maxW, widest) + pad * 2);
  const h = Math.ceil(lines.length * size * 1.25 + pad * 2 + tail);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const bh = h - tail;
    const r = 26;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, bh - r);
    ctx.quadraticCurveTo(w, bh, w - r, bh);
    ctx.lineTo(w / 2 + tail, bh);
    ctx.lineTo(w / 2, h);
    ctx.lineTo(w / 2 - tail, bh);
    ctx.lineTo(r, bh);
    ctx.quadraticCurveTo(0, bh, 0, bh - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#16121f';
    ctx.font = font;
    ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, pad, pad + i * size * 1.25));
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, aspect: w / h };
}

export function SpeechBubble({ text }: { text: string }) {
  const b = useMemo(() => bubbleTexture(text), [text]);
  useEffect(() => () => b.texture.dispose(), [b]);
  const height = 0.22 + 0.12 * (b.aspect < 2 ? 1 : 0);
  return (
    <sprite position={[0, 0.34, 0]} scale={[height * 1.25 * b.aspect, height * 1.25, 1]} renderOrder={11} onBeforeRender={hideBehindWalls}>
      <spriteMaterial map={b.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
    </sprite>
  );
}

// --- chat bar and log ------------------------------------------------------------------

export interface ChatLine { key: string; from: string; name: string; text: string; mine: boolean; at: number }

/** Keeps key presses inside the chat box (so typing never walks your character). */
function keepKeys(e: ReactKeyboardEvent) {
  e.stopPropagation();
}

export function ChatBar({ onSend, onClose, top = false }: { onSend: (text: string) => boolean; onClose: () => void; top?: boolean }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [lift, setLift] = useState(0);

  useEffect(() => {
    input.current?.focus();
    // Leave mouse look so the cursor can type.
    if (document.pointerLockElement) document.exitPointerLock();
    // Sit above the on screen keyboard on phones.
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setLift(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    vv.addEventListener('resize', onResize);
    vv.addEventListener('scroll', onResize);
    return () => {
      vv.removeEventListener('resize', onResize);
      vv.removeEventListener('scroll', onResize);
    };
  }, []);

  const submit = () => {
    if (onSend(text)) setText('');
  };

  return (
    <form
      className={top ? 'lb-chatbar lb-chatbar-top' : 'lb-chatbar'}
      style={top ? undefined : { bottom: `calc(env(safe-area-inset-bottom) + 12px + ${lift}px)` }}
      onSubmit={(e) => { e.preventDefault(); submit(); }}
    >
      <input
        ref={input}
        className="lb-chatinput"
        value={text}
        maxLength={CHAT_MAX}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          keepKeys(e);
          if (e.key === 'Escape') onClose();
        }}
        onKeyUp={keepKeys}
        placeholder="Say something to people nearby"
        aria-label="Message people nearby"
        enterKeyHint="send"
        autoComplete="off"
      />
      <button type="submit" className="lb-chatsend" disabled={!text.trim()}>Send</button>
      <button type="button" className="lb-chatclose" onClick={onClose} aria-label="Close chat">×</button>
    </form>
  );
}

export function ChatLog({ lines }: { lines: ChatLine[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(t);
  }, []);
  // Recent lines stay; older ones fade out of the way.
  const shown = lines.filter((l) => now - l.at < 45000).slice(-6);
  if (!shown.length) return null;
  return (
    <ul className="lb-chatlog" aria-live="polite" aria-label="Chat nearby">
      {shown.map((l) => (
        <li key={l.key} className={l.mine ? 'lb-chat-mine' : undefined} style={{ opacity: now - l.at > 30000 ? 0.45 : 1 }}>
          <b>{l.mine ? 'You' : l.name}</b> {l.text}
        </li>
      ))}
    </ul>
  );
}

// --- microphone -----------------------------------------------------------------------

export function MicButton({ voice, state }: { voice: LobbyVoice; state: MicState }) {
  const ring = useRef<HTMLSpanElement>(null);
  // Show how loud you are as a ring around the button.
  useEffect(() => {
    if (state !== 'on') return;
    let raf = 0;
    const tick = () => {
      const level = Math.min(1, voice.micLevel() * 6);
      if (ring.current) ring.current.style.transform = `scale(${1 + level * 0.35})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [voice, state]);

  const on = state === 'on';
  const label = state === 'on' ? 'Mic on' : state === 'starting' ? 'Starting' : state === 'blocked' ? 'Mic blocked' : state === 'unsupported' ? 'No voice' : 'Mic off';
  return (
    <button
      type="button"
      className={`lb-mic${on ? ' lb-mic-on' : ''}`}
      onClick={() => (on ? voice.stopMic() : void voice.startMic())}
      aria-pressed={on}
      disabled={state === 'unsupported' || state === 'starting'}
      title={state === 'blocked' ? 'Allow the microphone for this site in your browser settings, then try again' : undefined}
    >
      <span ref={ring} className="lb-mic-ring" aria-hidden="true" />
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z" />
        {!on && <path stroke="currentColor" strokeWidth="2" d="M4 4l16 16" />}
      </svg>
      <span className="lb-mic-label">{label}</span>
    </button>
  );
}
