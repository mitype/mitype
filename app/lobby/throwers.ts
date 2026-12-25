// Who is throwing right now. The game (games/Yard3D.tsx) writes what each
// player is doing here, and every figure of that person, on every screen,
// reads it (Character.tsx). The figure tells back where its hands are, so what
// it throws sits in the hand and leaves it at the right moment.

import type * as THREE from 'three';
import type { ThrowPose } from './throwPose';

export interface Thrower {
  pose: ThrowPose;
  /** 0 to 1: how much of the pose is taken up. */
  k: number;
  /** Where their eyes are, in the world. */
  eyes: { x: number; y: number; z: number };
  /** Celebrating (index into GESTURES), or 0. */
  gesture: number;
  /** Called after the figure has moved: the grips of the throwing and the other hand. */
  held: ((right: THREE.Vector3, rightQ: THREE.Quaternion, left: THREE.Vector3, leftQ: THREE.Quaternion) => void) | null;
}

const all = new Map<string, Thrower>();
export const throwerOf = (id: string): Thrower | null => all.get(id) ?? null;
export function setThrower(id: string, t: Thrower | null) { if (t) all.set(id, t); else all.delete(id); }
