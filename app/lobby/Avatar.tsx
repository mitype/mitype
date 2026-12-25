'use client';
// What other people look like, until the Mixamo characters arrive: a jointed
// human figure at real scale (about 1.8 m), feet on the floor, facing its
// local +z. It walks with swinging arms and legs, sits with bent knees,
// waves, and can hold a drink. Each member gets a stable look (skin, shirt,
// trousers, hair) picked from their id, so everyone sees the same person.
//
// Name tags are drawn onto a small canvas and shown as a 3D sprite, which
// keeps them inside the WebGL scene (no extra React roots or DOM nodes).

import type { Thrower } from './throwers';
import type { Posture } from './handPose';
import { useEffect, useMemo, useRef, type MutableRefObject, type Ref } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { damp, lookFor, type AnimCode } from './lobbyMath';

// The local player's collision capsule (BVHEcctrl): radius, straight part.
export const PLAYER_CAPSULE: [number, number, number, number] = [0.3, 1.0, 4, 8];
// Height of the capsule centre above the floor (radius + half length + float height 0.2).
export const PLAYER_CENTER_Y = 0.3 + 0.5 + 0.2;
// Eye height above the floor, for the first-person camera.
export const EYE_HEIGHT = 1.62;
/** Eye height above the seat cushion when sitting. */
export const SEATED_EYE = 0.74;
export const TAG_HEIGHT = 2.08;

const HIP_Y = 0.92;

const SKIN = ['#f1d3bd', '#e0b394', '#c68e68', '#a56f4b', '#7c4f33', '#5a3825'];
const SHIRT = ['#c8956c', '#2f4a6b', '#e8e2d6', '#7a2e3a', '#2f5d4a', '#1f1f24', '#8a5cff', '#d9a441', '#4f7fae', '#b8505a'];
const PANTS = ['#2b2b33', '#3a4a66', '#5a4636', '#1d2a3a', '#6b6258', '#151515'];
const HAIR = ['#1a1410', '#3b2618', '#6b4426', '#a87a4a', '#d6c09a', '#7a2a1e'];

/** What a figure is doing, written by its owner every frame. */
export interface FigureState {
  a: AnimCode; d: boolean; e: boolean; m: boolean; h: number;
  /** Gesture (index into GESTURES) and dance move (index into DANCES). */
  g: number; k: number;
  /** Set while a selfie is being taken: exactly how this person sits in it. */
  pose?: Posture | null;
  /** Smiling (in a selfie). */
  smile?: boolean;
  kiss?: boolean;
  /** Playing a throwing game on the terrace. */
  thrower?: Thrower | null;
}

type JointRef = MutableRefObject<THREE.Group | null>;

/** Eases a joint angle toward its target. */
function ease(g: THREE.Group | null, axis: 'x' | 'z', target: number, k: number) {
  if (!g) return;
  g.rotation[axis] += (target - g.rotation[axis]) * k;
}

export function HumanFigure({ id, stateRef }: { id: string; stateRef: MutableRefObject<FigureState> }) {
  const look = useMemo(() => lookFor(id), [id]);
  const mats = useMemo(() => ({
    skin: new THREE.MeshStandardMaterial({ color: SKIN[look.skin], roughness: 0.55 }),
    shirt: new THREE.MeshPhysicalMaterial({ color: SHIRT[look.shirt], roughness: 0.8, sheen: 0.6, sheenRoughness: 0.6 }),
    pants: new THREE.MeshStandardMaterial({ color: PANTS[look.pants], roughness: 0.85 }),
    shoes: new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.4, metalness: 0.1 }),
    hair: new THREE.MeshStandardMaterial({ color: HAIR[look.hair], roughness: 0.7 }),
    eyes: new THREE.MeshStandardMaterial({ color: '#15100c', roughness: 0.2 }),
    mug: new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.3 }),
    coffee: new THREE.MeshStandardMaterial({ color: '#3a2214', roughness: 0.2 }),
  }), [look]);
  useEffect(() => () => { for (const m of Object.values(mats)) m.dispose(); }, [mats]);

  const hips = useRef<THREE.Group | null>(null);
  const thighL = useRef<THREE.Group | null>(null);
  const thighR = useRef<THREE.Group | null>(null);
  const kneeL = useRef<THREE.Group | null>(null);
  const kneeR = useRef<THREE.Group | null>(null);
  const spine = useRef<THREE.Group | null>(null);
  const armL = useRef<THREE.Group | null>(null);
  const armR = useRef<THREE.Group | null>(null);
  const elbowL = useRef<THREE.Group | null>(null);
  const elbowR = useRef<THREE.Group | null>(null);
  const head = useRef<THREE.Group | null>(null);
  const mug = useRef<THREE.Group | null>(null);
  const phase = useRef(0);

  useFrame(({ clock }, dt) => {
    const s = stateRef.current;
    const k = damp(10, dt);
    const t = clock.elapsedTime;
    const walking = s.a === 'w' || s.a === 'r';
    const sitting = s.a === 's';
    const dancing = s.m && !sitting && !walking;
    const beat = t * 7.6; // about 120 beats a minute
    const bounce = Math.abs(Math.sin(beat / 2));
    phase.current = walking ? phase.current + dt * 8.5 : phase.current * 0.9;
    const p = phase.current;
    const sw = walking ? 1 : 0;

    // hips: walking bob, or down onto the seat
    if (hips.current) {
      const target = sitting ? s.h + 0.07 : dancing ? HIP_Y - 0.06 + bounce * 0.07 : HIP_Y + Math.abs(Math.sin(p)) * 0.03 * sw;
      hips.current.position.y += (target - hips.current.position.y) * k;
    }
    // legs
    const dk = dancing ? 0.25 + (1 - bounce) * 0.2 : 0;
    ease(thighL.current, 'x', sitting ? -1.5 : dancing ? -dk : -Math.sin(p) * 0.5 * sw, k);
    ease(thighR.current, 'x', sitting ? -1.5 : dancing ? -dk : Math.sin(p) * 0.5 * sw, k);
    ease(kneeL.current, 'x', sitting ? 1.45 : dancing ? dk * 2 : Math.max(0, Math.sin(p + 1.4)) * 0.8 * sw, k);
    ease(kneeR.current, 'x', sitting ? 1.45 : dancing ? dk * 2 : Math.max(0, Math.sin(p + 1.4 + Math.PI)) * 0.8 * sw, k);
    // a slight lean while walking, breathing when still
    ease(spine.current, 'x', walking ? 0.06 : sitting ? -0.04 : dancing ? 0.05 : 0, k);
    ease(spine.current, 'z', dancing ? Math.sin(beat / 2) * 0.12 : 0, k);
    if (spine.current) spine.current.scale.y = 1 + Math.sin(t * 1.6) * 0.008;

    // left arm: swings, rests on lap, or holds the drink
    if (s.d) {
      const sip = Math.sin(t * 0.9) > 0.92 ? 0.5 : 0;
      ease(armL.current, 'x', -0.35 - sip * 0.6, k);
      ease(armL.current, 'z', 0.12, k);
      ease(elbowL.current, 'x', -1.55 - sip, k);
    } else if (dancing) {
      // hands up, pumping on the beat
      ease(armL.current, 'x', -0.3, k);
      ease(armL.current, 'z', 2.3 + Math.sin(beat) * 0.35, k);
      ease(elbowL.current, 'x', -0.7, k);
    } else {
      // seated: upper arm hangs, forearm rests along the thigh
      ease(armL.current, 'x', sitting ? -0.12 : Math.sin(p) * 0.45 * sw, k);
      ease(armL.current, 'z', sitting ? -0.1 : 0.06, k);
      ease(elbowL.current, 'x', sitting ? -1.05 : -0.18 - 0.2 * sw, k);
    }
    // right arm: swings, rests, or waves
    if (s.e) {
      ease(armR.current, 'x', -0.2, k);
      ease(armR.current, 'z', -2.55, k);
      if (elbowR.current) {
        elbowR.current.rotation.x += (0 - elbowR.current.rotation.x) * k;
        elbowR.current.rotation.z = Math.sin(t * 11) * 0.45;
      }
    } else if (dancing) {
      ease(armR.current, 'x', -0.3, k);
      ease(armR.current, 'z', -2.3 - Math.sin(beat + Math.PI) * 0.35, k);
      ease(elbowR.current, 'x', -0.7, k);
      ease(elbowR.current, 'z', 0, k);
    } else {
      ease(armR.current, 'x', sitting ? -0.12 : -Math.sin(p) * 0.45 * sw, k);
      ease(armR.current, 'z', sitting ? 0.1 : -0.06, k);
      ease(elbowR.current, 'x', sitting ? -1.05 : -0.18 - 0.2 * sw, k);
      ease(elbowR.current, 'z', 0, k);
    }
    if (mug.current) mug.current.visible = s.d;
    // head: a little life
    ease(head.current, 'x', Math.sin(t * 0.7) * 0.04, k);
  });

  const leg = (side: 1 | -1, thigh: JointRef, knee: JointRef) => (
    <group position={[0.1 * side, 0, 0]} ref={thigh}>
      <mesh position={[0, -0.2, 0]} material={mats.pants}>
        <capsuleGeometry args={[0.072, 0.3, 4, 10]} />
      </mesh>
      <group position={[0, -0.42, 0]} ref={knee}>
        <mesh position={[0, -0.18, 0]} material={mats.pants}>
          <capsuleGeometry args={[0.058, 0.3, 4, 10]} />
        </mesh>
        <mesh position={[0, -0.43, 0.05]} material={mats.shoes}>
          <boxGeometry args={[0.1, 0.075, 0.25]} />
        </mesh>
      </group>
    </group>
  );

  const arm = (side: 1 | -1, shoulder: JointRef, elbow: JointRef, withMug: boolean) => (
    <group position={[0.215 * side, 0.5, 0]} ref={shoulder}>
      <mesh position={[0, -0.13, 0]} material={mats.shirt}>
        <capsuleGeometry args={[0.052, 0.2, 4, 10]} />
      </mesh>
      <group position={[0, -0.28, 0]} ref={elbow}>
        <mesh position={[0, -0.12, 0]} material={mats.skin}>
          <capsuleGeometry args={[0.042, 0.19, 4, 10]} />
        </mesh>
        <mesh position={[0, -0.26, 0]} material={mats.skin}>
          <sphereGeometry args={[0.045, 10, 8]} />
        </mesh>
        {withMug && (
          <group position={[0, -0.27, 0.06]} ref={mug} visible={false}>
            <mesh material={mats.mug}>
              <cylinderGeometry args={[0.042, 0.037, 0.1, 14]} />
            </mesh>
            <mesh position={[0, 0.046, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.coffee}>
              <circleGeometry args={[0.036, 14]} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );

  return (
    <group>
      <group position={[0, HIP_Y, 0]} ref={hips}>
        {/* pelvis */}
        <mesh position={[0, 0.04, 0]} scale={[1.25, 1, 0.82]} material={mats.pants}>
          <capsuleGeometry args={[0.13, 0.06, 4, 12]} />
        </mesh>
        {leg(1, thighL, kneeL)}
        {leg(-1, thighR, kneeR)}
        <group ref={spine}>
          {/* torso */}
          <mesh position={[0, 0.3, 0]} scale={[1.18, 1, 0.74]} material={mats.shirt}>
            <capsuleGeometry args={[0.16, 0.3, 6, 14]} />
          </mesh>
          {arm(1, armL, elbowL, true)}
          {arm(-1, armR, elbowR, false)}
          {/* neck and head */}
          <mesh position={[0, 0.62, 0]} material={mats.skin}>
            <cylinderGeometry args={[0.05, 0.055, 0.1, 12]} />
          </mesh>
          <group position={[0, 0.78, 0]} ref={head}>
            <mesh scale={[0.9, 1.05, 0.95]} material={mats.skin}>
              <sphereGeometry args={[0.112, 20, 16]} />
            </mesh>
            {[-0.036, 0.036].map((x) => (
              <mesh key={x} position={[x, 0.012, 0.098]} material={mats.eyes}>
                <sphereGeometry args={[0.012, 8, 6]} />
              </mesh>
            ))}
            <Hair style={look.style} material={mats.hair} />
          </group>
        </group>
      </group>
    </group>
  );
}

function Hair({ style, material }: { style: number; material: THREE.Material }) {
  return (
    <group>
      {/* a cap of hair over the top and back of the head */}
      <mesh position={[0, 0.025, -0.012]} scale={[0.95, 0.98, 1.0]} material={material}>
        <sphereGeometry args={[0.118, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
      </mesh>
      {style === 1 && (
        <mesh position={[0, -0.1, -0.06]} scale={[1, 1, 0.55]} material={material}>
          <capsuleGeometry args={[0.1, 0.16, 4, 12]} />
        </mesh>
      )}
      {style === 2 && (
        <mesh position={[0, 0.09, -0.09]} material={material}>
          <sphereGeometry args={[0.055, 12, 10]} />
        </mesh>
      )}
    </group>
  );
}

const TAG_PX_HEIGHT = 64;      // canvas pixels (drawn at 2x for sharpness)
const TAG_WORLD_HEIGHT = 0.24; // metres

function makeTagTexture(text: string, background: string): { texture: THREE.CanvasTexture; aspect: number } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `600 ${Math.round(TAG_PX_HEIGHT * 0.46)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  let width = 200;
  if (ctx) {
    ctx.font = font;
    width = Math.ceil(ctx.measureText(text).width) + TAG_PX_HEIGHT; // padding equal to the height
  }
  canvas.width = width;
  canvas.height = TAG_PX_HEIGHT;
  if (ctx) {
    const r = TAG_PX_HEIGHT / 2;
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(width - r, 0);
    ctx.arc(width - r, r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(r, TAG_PX_HEIGHT);
    ctx.arc(r, r, r, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
    ctx.fill();
    ctx.font = font;
    ctx.fillStyle = '#f2ece4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, TAG_PX_HEIGHT / 2 + 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: width / TAG_PX_HEIGHT };
}

export function NameTag({ text, highlight, tagRef }: { text: string; highlight?: boolean; tagRef?: Ref<THREE.Sprite> }) {
  const background = highlight ? 'rgba(160, 122, 77, 0.95)' : 'rgba(26, 18, 8, 0.78)';
  const tag = useMemo(() => makeTagTexture(text, background), [text, background]);

  useEffect(() => () => tag.texture.dispose(), [tag]);

  return (
    <sprite
      ref={tagRef}
      position={[0, TAG_HEIGHT, 0]}
      scale={[TAG_WORLD_HEIGHT * tag.aspect, TAG_WORLD_HEIGHT, 1]}
      renderOrder={10}
    >
      <spriteMaterial map={tag.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
    </sprite>
  );
}
