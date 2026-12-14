'use client';
// The Seven Oaks staff:
//   DJ Neo     the robot DJ on the stage
//   Bunny      the bartender, who greets you at the bar and takes your order
//   the host   in a black tuxedo just inside the door, who welcomes everyone
//
// Their lines show as speech bubbles over their heads (and are spoken out
// loud, see clubVoice.ts). Bunny and the host are regular club characters,
// dressed and recoloured here.

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Character, paintPart, type FigureExtras } from './Character';
import { RobotDj, type DeckTargets } from './RobotDj';
import { GlowTag, SpeechBubble } from './Social';
import { TAG_HEIGHT, type FigureState } from './Avatar';
import { BARTENDER_SPOT, DJ_SPOT, STAGE, type Spot } from './clubLayout';

export type StaffMember = 'host' | 'bunny';

/** A few steps inside the door, a little to the right, so you see him as you walk in; he faces the doorway. */
export const HOST_SPOT: Spot = { x: 2.3, z: 16.5, r: Math.atan2(-2.3, 3.0) };
export const HOST_RADIUS = 0.35;

// --- cues: waves and lines, asked for from anywhere ------------------------------------

const cues: Record<StaffMember, { waveUntil: number; serveUntil: number; line: string; lineUntil: number; seq: number }> = {
  host: { waveUntil: 0, serveUntil: 0, line: '', lineUntil: 0, seq: 0 },
  bunny: { waveUntil: 0, serveUntil: 0, line: '', lineUntil: 0, seq: 0 },
};

/** Holds up a drink for `ms` milliseconds (Bunny serving). */
export function staffServe(who: StaffMember, ms = 1400) {
  cues[who].serveUntil = performance.now() + ms;
}

/** A wave hello, for `ms` milliseconds. */
export function staffWave(who: StaffMember, ms = 3500) {
  cues[who].waveUntil = performance.now() + ms;
}

/** A speech bubble over their head, for `ms` milliseconds. */
export function staffSay(who: StaffMember, text: string, ms = 6000) {
  const c = cues[who];
  c.line = text;
  c.lineUntil = performance.now() + ms;
  c.seq++;
}

// --- dressing the staff ------------------------------------------------------------------

/** Bunny: warm Latina skin, dark hair, a wine bartender jacket over black. */
const BUNNY_COLOURS: Record<string, string> = {
  Ch07_Body: '#d29a72',
  Ch07_Hair: '#070605',
  Ch07_Suit: '#7a1d2c',
  Ch07_Shirt: '#16121a',
  Ch07_Pants: '#16121a',
  Ch07_Heels: '#1a1416',
};

/** The host: black tuxedo, white shirt. */
const HOST_COLOURS: Record<string, string> = {
  Ch23_Suit: '#121216',
  Ch23_Pants: '#121216',
  Ch23_Belt: '#0c0c0e',
  Ch23_Shoes: '#0a0a0c',
  Ch23_Shirt: '#f4f2ee',
  Ch23_Hair: '#1a1410',
};

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/** 1 at the centre, easing to 0 at centre plus or minus width. */
const bump = (x: number, centre: number, width: number) => {
  const d = Math.abs(x - centre) / width;
  return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d);
};

/**
 * A curvier figure: fuller hips and seat, a slightly narrower waist, a fuller
 * bust. Every part (body and clothes) is moved by the same rule, in the rest
 * pose, so the clothes still fit. Works on the figure's own copy of the meshes.
 */
function curvier(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  const body = meshes.find((m) => /Body$/.test(m.name));
  if (!body) return;
  const v = new THREE.Vector3();

  // The figure's height and centre line, from the body in its rest pose.
  const box = new THREE.Box3();
  const bodyPos = body.geometry.getAttribute('position');
  for (let i = 0; i < bodyPos.count; i++) box.expandByPoint(body.getVertexPosition(i, v));
  const minY = box.min.y;
  const H = box.max.y - box.min.y;
  if (!(H > 0)) return;
  let cz = 0;
  let n = 0;
  for (let i = 0; i < bodyPos.count; i += 3) {
    body.getVertexPosition(i, v);
    const t = (v.y - minY) / H;
    if (t > 0.48 && t < 0.56) { cz += v.z; n++; }
  }
  cz = n ? cz / n : (box.min.z + box.max.z) / 2;
  const cx = (box.min.x + box.max.x) / 2;

  const target = new THREE.Vector3();
  const sum = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const linear = new THREE.Matrix3();
  const delta = new THREE.Vector3();

  for (const mesh of meshes) {
    const geo = mesh.geometry.clone();
    const src = geo.getAttribute('position');
    // Plain floats, so moved points are not squeezed back into the stored range.
    const pos = new THREE.Float32BufferAttribute(src.count * 3, 3);
    for (let i = 0; i < src.count; i++) pos.setXYZ(i, src.getX(i), src.getY(i), src.getZ(i));
    geo.setAttribute('position', pos);
    mesh.geometry = geo;
    const skin = geo.getAttribute('skinIndex');
    const weight = geo.getAttribute('skinWeight');
    const bones = mesh.skeleton.bones;
    const inverses = mesh.skeleton.boneInverses;

    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, v);
      const t = (v.y - minY) / H;
      const dx = v.x - cx;
      const dz = v.z - cz;
      if (Math.abs(dx) > 0.24 * H) continue;
      const hips = bump(t, 0.5, 0.1) * (1 - smooth(0.16 * H, 0.24 * H, Math.abs(dx)));
      const waist = bump(t, 0.63, 0.035);
      const bust = bump(t, 0.735, 0.045) * (1 - smooth(0.07 * H, 0.12 * H, Math.abs(dx)));
      if (hips < 0.001 && waist < 0.001 && bust < 0.001) continue;
      const sx = 1 + 0.12 * hips - 0.05 * waist;
      const sz = dz < 0 ? 1 + 0.16 * hips - 0.04 * waist : 1 + 0.04 * hips - 0.04 * waist + 0.14 * bust;
      target.set(cx + dx * sx, v.y, cz + dz * sz);
      delta.subVectors(target, v);
      if (delta.lengthSq() === 0) continue;

      // Move the stored point so that, once skinned, it lands on the target:
      // stored change = bindInverse * (weighted bone matrices)^-1 * bind * change.
      sum.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = weight.getComponent(i, k);
        if (w === 0) continue;
        const b = skin.getComponent(i, k);
        m.multiplyMatrices(bones[b].matrixWorld, inverses[b]);
        for (let e = 0; e < 16; e++) sum.elements[e] += m.elements[e] * w;
      }
      m.copy(mesh.bindMatrixInverse).multiply(sum.invert()).multiply(mesh.bindMatrix);
      linear.setFromMatrix4(m);
      delta.applyMatrix3(linear);
      pos.setXYZ(i, pos.getX(i) + delta.x, pos.getY(i) + delta.y, pos.getZ(i) + delta.z);
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
}

// --- Bunny's long hair ---------------------------------------------------------------------

/** Dark hair strands with soft, uneven ends, drawn once. */
let hairTex: THREE.CanvasTexture | null = null;
function hairTexture(): THREE.CanvasTexture {
  if (hairTex) return hairTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 512);
    // strands: long thin streaks of slightly different darkness, with ragged ends
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 520; i++) {
      const x = rand() * 256;
      const end = 380 + rand() * 132;
      const v = 150 + Math.floor(rand() * 105);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.lineWidth = 0.8 + rand() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (rand() - 0.5) * 10, end * 0.4, x + (rand() - 0.5) * 16, end * 0.8, x + (rand() - 0.5) * 18, end);
      ctx.stroke();
    }
  }
  hairTex = new THREE.CanvasTexture(c);
  hairTex.colorSpace = THREE.NoColorSpace;
  return hairTex;
}

/**
 * Long hair: a rounded crown over the top and back of the head that flows
 * into a curtain falling past the shoulder blades. Built in the figure's own
 * space around its short hair, then hung on the head bone so it moves with
 * the head. `top` is the top of the head, `half` its half width.
 */
function longHairMesh(cx: number, top: number, cz: number, half: number, length: number): THREE.Mesh {
  const cols = 32;
  const capRows = 10;
  const fallRows = 20;
  const R = half * 1.06;
  // the centre of the head: the crown sits one radius above it
  const cy = top - R;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const capShare = 0.18; // of the texture's height
  const fall = length - R; // from the middle of the head down to the ends

  const ring = (v: number, y: number, radius: number, span: number, depth: number) => {
    for (let col = 0; col <= cols; col++) {
      const u = col / cols;
      const a = Math.PI + (u - 0.5) * span; // a = PI is straight behind the head
      positions.push(cx + Math.sin(a) * radius, y, cz + Math.cos(a) * radius * depth);
      uvs.push(u * 2, 1 - v);
    }
  };
  // the crown: from the top of the head to its middle, covering all but the face
  for (let r = 0; r <= capRows; r++) {
    const t = r / capRows;
    const polar = t * Math.PI * 0.5;
    const span = Math.PI * (1.9 - 0.65 * t); // nearly all the way round on top, opening for the face
    ring(t * capShare, cy + Math.cos(polar) * R, Math.sin(polar) * R + 0.002, span, 0.95);
  }
  // the fall: down the back and over the shoulders
  for (let r = 1; r <= fallRows; r++) {
    const t = r / fallRows;
    const y = cy - t * fall;
    // fuller over the shoulders, then falling straight
    const radius = R * (1 + 0.38 * Math.min(1, Math.max(0, (t - 0.12) / 0.3)));
    const span = Math.PI * 1.25 * (1 - 0.1 * t);
    ring(capShare + t * (1 - capShare), y, radius, span, 0.92 * (1 - 0.15 * t));
  }
  const rows = capRows + fallRows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const a = r * (cols + 1) + col;
      const b = a + cols + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const tex = hairTexture();
  tex.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({
    color: '#0b0908', roughness: 0.8, metalness: 0, envMapIntensity: 0.15,
    alphaMap: tex, alphaTest: 0.35, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BunnyLongHair';
  return mesh;
}

/** Adds long hair to a figure, hung on its head bone. */
function addLongHair(model: THREE.Object3D) {
  const hair = model.getObjectByName('Ch07_Hair') as THREE.SkinnedMesh | undefined;
  const head = model.getObjectByName('Head') ?? model.getObjectByName('mixamorigHead');
  if (!hair?.isSkinnedMesh || !head) return;
  model.updateMatrixWorld(true);
  // the short hair's shape, in the figure's own space
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  const pos = hair.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    hair.getVertexPosition(i, v);
    v.applyMatrix4(hair.matrixWorld);
    model.worldToLocal(v);
    box.expandByPoint(v);
  }
  const height = box.max.y - box.min.y;
  if (!(height > 0)) return;
  const half = (box.max.x - box.min.x) / 2;
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2 - half * 0.08;
  // about 55 cm of hair: a head is roughly 1.3 times its hair cap's height
  const length = height * 2.6;
  const mesh = longHairMesh(cx, box.max.y + height * 0.02, cz, half, length);
  // hang it on the head, keeping its place: head space = head^-1 * model space
  const toHead = new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(model.matrixWorld);
  toHead.decompose(mesh.position, mesh.quaternion, mesh.scale);
  head.add(mesh);
}

/** Matte hair: glossy black hair picks up the pink bar lights and reads as red. */
function matteHair(model: THREE.Object3D) {
  const hair = model.getObjectByName('Ch07_Hair') as THREE.Mesh | undefined;
  const mat = hair?.material as THREE.MeshStandardMaterial | undefined;
  if (!mat?.isMeshStandardMaterial) return;
  mat.roughness = 0.85;
  mat.metalness = 0;
  mat.envMapIntensity = 0.15;
}

const BUNNY_EXTRAS: FigureExtras = {
  dress(model) {
    // skin keeps its darkest detail (the hair painted on the scalp, brows, lashes)
    for (const [part, hex] of Object.entries(BUNNY_COLOURS)) paintPart(model, part, hex, part === 'Ch07_Body' ? 0.02 : 0.3);
    matteHair(model);
    curvier(model);
    addLongHair(model);
  },
};

const HOST_EXTRAS: FigureExtras = {
  dress(model) {
    for (const [part, hex] of Object.entries(HOST_COLOURS)) paintPart(model, part, hex);
  },
};

// --- the staff in the room ---------------------------------------------------------------

/** Sets the wave gesture on a figure (a module function, so components never write to refs they were given). */
function setGesture(fig: FigureState, g: number) { fig.g = g; }

function StaffMemberFigure({ who, id, name, label, spot, extras }: {
  who: StaffMember; id: string; name: string; label: string; spot: Spot; extras: FigureExtras;
}) {
  const fig = useRef<FigureState>({ a: 'i', d: false, e: false, m: false, h: 0, g: 0, k: 0 });
  const [line, setLine] = useState('');
  const shown = useRef({ seq: -1, on: false });
  // Waves and speech bubbles, read every frame from the cues.
  useFrame(() => {
    const c = cues[who];
    const now = performance.now();
    setGesture(fig.current, now < c.waveUntil ? 1 : 0);
    // pouring: she talks with her hands (no mug, whatever the drink)
    if (now < c.serveUntil && now >= c.waveUntil) setGesture(fig.current, 4);
    const on = now < c.lineUntil;
    if (on !== shown.current.on || (on && c.seq !== shown.current.seq)) {
      shown.current = { seq: c.seq, on };
      setLine(on ? c.line : '');
    }
  });
  return (
    <group position={[spot.x, 0, spot.z]} rotation={[0, spot.r, 0]}>
      <Character id={id} name={name} stateRef={fig} extras={extras} />
      <group position={[0, TAG_HEIGHT, 0]}>
        <GlowTag text={label} speaking={false} style="green" />
        {line && <SpeechBubble text={line} />}
      </group>
    </group>
  );
}

// DJ Neo's name tag steps aside while the trivia board is up (it would sit in front of it).
const djTag = { hidden: false };

function DjTag() {
  const [hidden, setHidden] = useState(false);
  useFrame(() => { if (djTag.hidden !== hidden) setHidden(djTag.hidden); });
  return hidden ? null : <GlowTag text="DJ Neo" speaking={false} style="green" />;
}

/** Hides DJ Neo's tag while `hidden` (rendered inside the scene). */
export function DjTagSwitch({ hidden }: { hidden: boolean }) {
  useEffect(() => {
    djTag.hidden = hidden;
    return () => { djTag.hidden = false; };
  }, [hidden]);
  return null;
}

export function Staff({ decks, pulse }: { decks: DeckTargets; pulse: (t: number) => number }) {
  const dj = useRef<FigureState>({ a: 'i', d: false, e: false, m: false, h: 0, g: 0, k: 0 });
  return (
    <>
      <group position={[DJ_SPOT.x, STAGE.height, DJ_SPOT.z]} rotation={[0, DJ_SPOT.r, 0]}>
        <RobotDj decks={decks} pulse={pulse} stateRef={dj} />
        <group position={[0, 2.45, 0]}>
          <DjTag />
        </group>
      </group>
      <StaffMemberFigure who="bunny" id="staff-bar" name="louise" label="Bunny" spot={BARTENDER_SPOT} extras={BUNNY_EXTRAS} />
      <StaffMemberFigure who="host" id="staff-host" name="josh" label="Your host" spot={HOST_SPOT} extras={HOST_EXTRAS} />
    </>
  );
}

/** Keeps the staff quiet and still after the club closes (no stale waves on the next visit). */
export function useResetStaff() {
  useEffect(() => () => {
    for (const c of Object.values(cues)) { c.waveUntil = 0; c.lineUntil = 0; }
  }, []);
}
