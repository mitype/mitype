'use client';
// First-person looking, over the whole screen.
//
// Phone and tablet: drag anywhere to look around. A quick tap (no drag)
// walks to that spot on the floor.
// Computer: click once to capture the mouse, then move it to look. Esc
// releases it (the browser handles that). Dragging also works without
// capturing, for browsers that do not support it.
//
// The joystick and buttons sit above this layer, so touches on them never
// turn the camera.

import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { clamp } from './lobbyMath';

export interface LookState {
  yaw: number;
  pitch: number;
  /**
   * A tap waiting to be handled (screen coordinates): a tap on a person opens
   * their card, anywhere else walks there. `aim` is a click while the mouse
   * is captured: it only picks the person under the crosshair.
   */
  tap: { x: number; y: number; aim?: boolean } | null;
}

const PITCH_LIMIT = 1.38;
const TAP_MOVE_PX = 8;
const TAP_MS = 350;

/** While `disabled` (playing a game), the layer steps aside so taps reach the 3D scene. */
export function LookLayer({ lookRef, disabled = false }: { lookRef: MutableRefObject<LookState>; disabled?: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const node = layer.current;
    if (!node) return;
    const canLock = typeof node.requestPointerLock === 'function';
    let active: { id: number; x: number; y: number; sx: number; sy: number; t: number; moved: boolean } | null = null;

    const turn = (dx: number, dy: number, k: number) => {
      const look = lookRef.current;
      look.yaw -= dx * k;
      look.pitch = clamp(look.pitch - dy * k, -PITCH_LIMIT, PITCH_LIMIT);
    };

    const onDown = (e: PointerEvent) => {
      if (document.pointerLockElement === node) {
        // Captured mouse: a click picks whoever is under the crosshair.
        if (e.button === 0) {
          const r = node.getBoundingClientRect();
          lookRef.current.tap = { x: r.left + r.width / 2, y: r.top + r.height / 2, aim: true };
        }
        return;
      }
      if (active) return;
      active = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp, moved: false };
      try { node.setPointerCapture(e.pointerId); } catch { /* not critical */ }
    };
    const onMove = (e: PointerEvent) => {
      if (document.pointerLockElement === node) {
        turn(e.movementX, e.movementY, 0.0022);
        return;
      }
      if (!active || e.pointerId !== active.id) return;
      const dx = e.clientX - active.x;
      const dy = e.clientY - active.y;
      active.x = e.clientX;
      active.y = e.clientY;
      if (Math.hypot(e.clientX - active.sx, e.clientY - active.sy) > TAP_MOVE_PX) active.moved = true;
      turn(dx, dy, e.pointerType === 'mouse' ? 0.004 : 0.0055);
    };
    const onUp = (e: PointerEvent) => {
      if (!active || e.pointerId !== active.id) return;
      const isTap = !active.moved && e.timeStamp - active.t < TAP_MS;
      active = null;
      if (!isTap) return;
      if (e.pointerType === 'mouse' && canLock) {
        const p = node.requestPointerLock() as unknown;
        if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => {});
        return;
      }
      lookRef.current.tap = { x: e.clientX, y: e.clientY };
    };
    const onCancel = (e: PointerEvent) => {
      if (active && e.pointerId === active.id) active = null;
    };
    const onLockChange = () => setLocked(document.pointerLockElement === node);

    node.addEventListener('pointerdown', onDown);
    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerup', onUp);
    node.addEventListener('pointercancel', onCancel);
    document.addEventListener('pointerlockchange', onLockChange);
    return () => {
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('pointerlockchange', onLockChange);
      if (document.pointerLockElement === node) document.exitPointerLock();
    };
  }, [lookRef, disabled]);

  if (disabled) return null;
  return (
    <>
      <div ref={layer} className={`lb-look${locked ? ' locked' : ''}`} aria-hidden="true" />
      {locked && <div className="lb-crosshair" aria-hidden="true" />}
    </>
  );
}
