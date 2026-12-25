'use client';
// Other members as Mixamo characters (public/lobby/characters), animated with
// Mixamo motion clips (public/lobby/anims). Every character shares one rig
// layout, so the same clips drive all ten.
//
// Full body moves (idle, walk, run, sit, the dances, and gestures or a drink
// while standing still) crossfade into each other. Gestures while sitting or
// walking, and holding a drink, are layered on the upper body only, so a
// seated person can wave without standing up.
//
// While a character or the clips are loading, or if they fail to load, the
// simple jointed figure from Avatar.tsx stands in.

import { Component, Suspense, useEffect, useMemo, useState, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { HumanFigure, type FigureState } from './Avatar';
import { DANCES, GESTURES, characterFor, damp } from './lobbyMath';
import { BODY_MESH, CHARACTER_PARTS, LOOK_SLOTS, lookKey, NATURAL, WOMEN, type Look } from './avatarLook';
import { makeDrink, makeMug } from './houseDrink';
import { Hands, type Posture } from './handPose';
import { hairEdge, litAsHair } from './hairEdges';
import { flatRelief } from './oneSurface';
import { teachSmile } from './smile';
import { addLookGear, disposeGear } from './lookGear';

const FULL_GESTURES = ['wave', 'clap', 'cheer', 'talk'] as const;
/** Gestures whose clips were recorded seated: used on the upper body only, never as a whole body move. */
const UPPER_ONLY: ReadonlySet<string> = new Set(['talk', 'peace']);
const CLIP_NAMES = ['idle', 'walk', 'run', 'sit', ...DANCES, ...FULL_GESTURES, 'drink'] as const;
const ANIM_URLS = CLIP_NAMES.map((n) => `/lobby/anims/${n}.glb`);
const characterUrl = (name: string) => `/lobby/characters/${name}.glb`;

/** Bones above the waist, for upper body layers. */
const UPPER_BODY = /^(Spine|Neck|Head|LeftShoulder|LeftArm|LeftForeArm|LeftHand|RightShoulder|RightArm|RightForeArm|RightHand)/;
/** How far the hips bone sits above a seat cushion. */
const HIPS_ABOVE_SEAT = 0.1;
/** Natural speeds of the walk and run clips, metres a second, to match steps to movement. */
const WALK_SPEED = 1.45;
const RUN_SPEED = 3.6;
const FADE = 0.3;

interface ClipSet {
  /** Full body clips by name. */
  full: Map<string, THREE.AnimationClip>;
  /** Upper body additive layers by name (wave, clap, cheer, drink). */
  layers: Map<string, THREE.AnimationClip>;
  /**
   * For gestures made while sitting: the arm (or arms) that actually move in
   * the clip, taken as they are (not added on top of the seated pose, which
   * would swing a raised hand in front of the face).
   */
  arms: Map<string, THREE.QuaternionKeyframeTrack[]>;
}

/** Gestures that use the clip's own arm movement while seated. */
const SEATED_ARMS = ['wave', 'clap', 'cheer'] as const;
const ARM_BONES = /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/;

/** Largest angle (radians) a quaternion track turns away from a reference rotation. */
function maxTurn(track: THREE.KeyframeTrack | undefined, ref: THREE.Quaternion): number {
  if (!track) return 0;
  const q = new THREE.Quaternion();
  let most = 0;
  for (let i = 0; i < track.values.length; i += 4) {
    q.fromArray(track.values, i);
    most = Math.max(most, q.angleTo(ref));
  }
  return most;
}

/** The arm tracks of a gesture, keeping only the arms that really move (a wave moves one). */
function movingArms(clip: THREE.AnimationClip, rest: THREE.AnimationClip): THREE.QuaternionKeyframeTrack[] {
  const out: THREE.QuaternionKeyframeTrack[] = [];
  for (const side of ['Left', 'Right']) {
    const restOf = (bone: string) => {
      const t = rest.tracks.find((tr) => tr.name === `${bone}.quaternion`);
      return t ? new THREE.Quaternion().fromArray(t.values, 0) : new THREE.Quaternion();
    };
    const find = (bone: string) => clip.tracks.find((tr) => tr.name === `${bone}.quaternion`);
    const turn = Math.max(maxTurn(find(`${side}Arm`), restOf(`${side}Arm`)), maxTurn(find(`${side}ForeArm`), restOf(`${side}ForeArm`)));
    if (turn < 0.6) continue; // about 35 degrees: this arm stays down
    for (const tr of clip.tracks) {
      const bone = tr.name.split('.')[0];
      if (tr.name.endsWith('.quaternion') && ARM_BONES.test(bone) && bone.startsWith(side)) out.push(tr as THREE.QuaternionKeyframeTrack);
    }
  }
  return out;
}

/** Height of the Hips bone in a scene's rest pose. */
function restHipsY(scene: THREE.Object3D): number {
  const hips = scene.getObjectByName('Hips');
  return hips ? hips.position.y : 0.94;
}

/**
 * Removes travel from the hips (dances drift around the floor) while keeping
 * the sway, and scales hip height to this character's leg length.
 */
function fitHips(clip: THREE.AnimationClip, scale: number): THREE.AnimationClip {
  const out = clip.clone();
  for (const track of out.tracks) {
    if (track.name !== 'Hips.position') continue;
    track.values = track.values.slice();
    const v = track.values;
    const n = v.length / 3;
    if (n < 1) continue;
    const t = track.times;
    const span = t[n - 1] - t[0] || 1;
    const dx = v[(n - 1) * 3] - v[0];
    const dz = v[(n - 1) * 3 + 2] - v[2];
    for (let i = 0; i < n; i++) {
      const f = (t[i] - t[0]) / span;
      v[i * 3] = (v[i * 3] - v[0] - dx * f) * scale;
      v[i * 3 + 1] *= scale;
      v[i * 3 + 2] = (v[i * 3 + 2] - v[2] - dz * f) * scale;
    }
  }
  return out;
}

function upperBody(clip: THREE.AnimationClip, name: string): THREE.AnimationClip {
  const tracks = clip.tracks.filter((tr) => UPPER_BODY.test(tr.name) && tr.name.endsWith('.quaternion'));
  return new THREE.AnimationClip(name, clip.duration, tracks.map((tr) => tr.clone()));
}

/**
 * An upper body layer that adds its motion on top of whatever the legs are
 * doing. Measured against the relaxed idle pose (arms down), because some
 * gestures start with the arm already raised.
 */
function upperBodyLayer(clip: THREE.AnimationClip, rest: THREE.AnimationClip): THREE.AnimationClip {
  return THREE.AnimationUtils.makeClipAdditive(upperBody(clip, `${clip.name}-layer`), 0, upperBody(rest, 'rest'), 0);
}

function buildClips(anims: ReadonlyArray<{ animations: THREE.AnimationClip[]; scene: THREE.Object3D }>, character: THREE.Object3D): ClipSet {
  const scale = restHipsY(character) / restHipsY(anims[0].scene);
  const full = new Map<string, THREE.AnimationClip>();
  const layers = new Map<string, THREE.AnimationClip>();
  CLIP_NAMES.forEach((name, i) => {
    const src = anims[i]?.animations[0];
    if (!src) return;
    const fitted = fitHips(src, scale);
    fitted.name = name;
    full.set(name, fitted);
  });
  const rest = anims[0]?.animations[0];
  if (rest) {
    for (const name of ['drink', ...FULL_GESTURES]) {
      const src = anims[CLIP_NAMES.indexOf(name as (typeof CLIP_NAMES)[number])]?.animations[0];
      if (src) layers.set(name, upperBodyLayer(src, rest));
    }
  }
  const arms = new Map<string, THREE.QuaternionKeyframeTrack[]>();
  if (rest) {
    for (const name of SEATED_ARMS) {
      const src = anims[CLIP_NAMES.indexOf(name)]?.animations[0];
      if (src) arms.set(name, movingArms(src, rest));
    }
  }
  return { full, layers, arms };
}

const scratchPos = new THREE.Vector3();

const clipCache = new WeakMap<THREE.Object3D, ClipSet>();

/** Clips fitted to one character, built once and shared by everyone who looks like them. */
function clipsFor(character: THREE.Object3D, anims: ReadonlyArray<{ animations: THREE.AnimationClip[]; scene: THREE.Object3D }>): ClipSet {
  let set = clipCache.get(character);
  if (!set) {
    set = buildClips(anims, character);
    clipCache.set(character, set);
  }
  return set;
}

/** Hair and lashes with cut out edges draw cleanly without sorting problems. */
function tidyMaterials(scene: THREE.Object3D) {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      const std = m as THREE.MeshStandardMaterial;
      if (std.transparent) {
        std.transparent = false;
        std.alphaTest = 0.45;
        std.depthWrite = true;
      }
      if ('metalness' in std) std.metalness = Math.min(std.metalness, 0.1);
      std.needsUpdate = true;
    }
  });
}

// --- recolouring clothes and hair -------------------------------------------
// A part keeps its texture's detail (folds, seams, prints) as light and dark
// around the chosen colour: each pixel's brightness is compared with the
// part's average brightness, and that ratio shades the new colour.

const pixelCache = new Map<string, { data: Uint8ClampedArray; w: number; h: number } | null>();

function texturePixels(tex: THREE.Texture): { data: Uint8ClampedArray; w: number; h: number } | null {
  if (pixelCache.has(tex.uuid)) return pixelCache.get(tex.uuid) ?? null;
  let out: { data: Uint8ClampedArray; w: number; h: number } | null = null;
  try {
    const img = tex.image as CanvasImageSource & { width?: number; height?: number } | undefined;
    if (img && img.width && img.height) {
      const w = 256;
      const h = 256;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        out = { data: ctx.getImageData(0, 0, w, h).data, w, h };
      }
    }
  } catch {
    out = null;
  }
  pixelCache.set(tex.uuid, out);
  return out;
}

/** Average brightness (linear) of the texture where this mesh's UVs land. */
function partBrightness(mesh: THREE.Mesh, tex: THREE.Texture): number {
  const px = texturePixels(tex);
  const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!px || !uv) return 0.5;
  const step = Math.max(1, Math.floor(uv.count / 600));
  let sum = 0;
  let n = 0;
  for (let i = 0; i < uv.count; i += step) {
    let u = uv.getX(i) % 1;
    let v = uv.getY(i) % 1;
    if (u < 0) u += 1;
    if (v < 0) v += 1;
    if (tex.flipY) v = 1 - v;
    const x = Math.min(px.w - 1, Math.floor(u * px.w));
    const y = Math.min(px.h - 1, Math.floor(v * px.h));
    const o = (y * px.w + x) * 4;
    const lin = (c: number) => Math.pow(c / 255, 2.2);
    sum += 0.2126 * lin(px.data[o]) + 0.7152 * lin(px.data[o + 1]) + 0.0722 * lin(px.data[o + 2]);
    n++;
  }
  return n ? Math.max(0.02, sum / n) : 0.5;
}

/** The average colour of the texture where this mesh's UVs land, as a hex string (for hair styles that match). */
function partColour(mesh: THREE.Mesh, fallback: string): string {
  const base = mesh.material as THREE.MeshStandardMaterial;
  const tex = base?.map;
  const px = tex ? texturePixels(tex) : null;
  const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!tex || !px || !uv) return fallback;
  const step = Math.max(1, Math.floor(uv.count / 800));
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < uv.count; i += step) {
    let u = uv.getX(i) % 1;
    let v = uv.getY(i) % 1;
    if (u < 0) u += 1;
    if (v < 0) v += 1;
    if (tex.flipY) v = 1 - v;
    const x = Math.min(px.w - 1, Math.floor(u * px.w));
    const y = Math.min(px.h - 1, Math.floor(v * px.h));
    const o = (y * px.w + x) * 4;
    if (px.data[o + 3] < 128) continue;
    r += px.data[o]; g += px.data[o + 1]; b += px.data[o + 2]; n++;
  }
  if (!n) return fallback;
  const hex = (c: number) => Math.round(Math.min(255, c / n)).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Every part of every character is drawn by one program, painted in a colour
 * (`paint`) or as its artist made it (none), so the graphics card has one kind
 * to prepare for bodies and one for hair, not one for each combination.
 */
function paintable(mat: THREE.MeshStandardMaterial, hair: boolean, paint?: { tint: THREE.Color; mean: number; floor: number; keep: number }) {
  if (hair && !mat.normalMap) mat.normalMap = flatRelief();
  mat.onBeforeCompile = (shader) => {
    if (hair) litAsHair(shader);
    shader.uniforms.uTint = { value: paint?.tint ?? new THREE.Color(1, 1, 1) };
    shader.uniforms.uMean = { value: paint?.mean ?? 1 };
    shader.uniforms.uFloor = { value: paint?.floor ?? 0 };
    shader.uniforms.uKeep = { value: paint?.keep ?? 0 };
    shader.uniforms.uPaint = { value: paint ? 1 : 0 };
    shader.fragmentShader = 'uniform vec3 uTint;\nuniform float uMean;\nuniform float uFloor;\nuniform float uKeep;\nuniform float uPaint;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  float lum = dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  float shade = clamp( mix( 1.0, lum / uMean, uKeep ), uFloor, 1.7 );
  diffuseColor *= vec4( mix( sampledDiffuseColor.rgb, uTint * shade, uPaint ), sampledDiffuseColor.a );
#else
  diffuseColor.rgb *= uTint;
#endif`,
    );
  };
  mat.customProgramCacheKey = () => (hair ? 'lobby-hair' : 'lobby-body');
}

const tintCache = new Map<string, THREE.Material>();

/** A copy of a part's material that paints it in `hex`, keeping the texture's detail. */
function tintedMaterial(mesh: THREE.Mesh, hex: string, floor = 0.3): THREE.Material | null {
  const base = mesh.material as THREE.MeshStandardMaterial;
  if (Array.isArray(base) || !base?.isMeshStandardMaterial) return null;
  const key = `${base.uuid}|${mesh.geometry.uuid}|${hex}|${floor}`;
  const hit = tintCache.get(key);
  if (hit) return hit;
  const mean = base.map ? partBrightness(mesh, base.map) : 0.5;
  const mat = base.clone();
  if (base.alphaTest > 0) hairEdge(mat);
  const tint = new THREE.Color(hex);
  const hair = base.alphaTest > 0;
  // how much of the texture's light and dark to keep: all of it when dark detail must stay dark
  paintable(mat, hair, { tint, mean, floor, keep: floor < 0.1 ? 1 : 0.75 });
  tintCache.set(key, mat);
  return mat;
}

/**
 * Paints one named part of a model (for the club's staff: skin, shirt, and so
 * on). `floor` is how dark the darkest detail may get, as a share of the
 * colour: low keeps dark detail dark (painted hair on a scalp, eyebrows).
 */
export function paintPart(model: THREE.Object3D, meshName: string, hex: string, floor = 0.3) {
  const mesh = model.getObjectByName(meshName) as THREE.Mesh | undefined;
  if (!mesh?.isMesh) return;
  const mat = tintedMaterial(mesh, hex, floor);
  if (mat) mesh.material = mat;
}

/**
 * The hair and lashes in the character files were saved fully see-through, so
 * nobody ever saw them. This gives them back: real strands, with crisp gaps.
 */
function wakeHair(source: THREE.Object3D) {
  if (source.userData.hairAwake) return;
  source.userData.hairAwake = true;
  source.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!mat?.isMeshStandardMaterial) return;
    if (!/hair|lash/i.test(mat.name)) { if (mat.map && !mat.transparent && !(mat.alphaTest > 0)) { paintable(mat, false); mat.needsUpdate = true; } return; }
    // (his are a solid black band: better without)
    if (mat.name === 'Eyelashmat') { o.visible = false; return; }
    if (mat.opacity < 0.01) { mat.opacity = 1; mat.color.set('#ffffff'); }
    const lash = /lash/i.test(mat.name);
    mat.transparent = false; mat.alphaTest = lash ? 0.4 : 0.34; hairEdge(mat); paintable(mat, true); mat.depthWrite = true;
    mat.metalness = 0; mat.roughness = Math.max(0.55, mat.roughness); mat.side = THREE.DoubleSide;
    if (mat.map) mat.map.anisotropy = 8;
    mat.needsUpdate = true;
  });
}

/**
 * Paints a character's skin, clothes and hair in the look's colours, and adds
 * its hair style, hat, glasses and neckwear. Returns what it added.
 */
function applyLook(model: THREE.Object3D, look: Look): THREE.Object3D[] {
  const parts = CHARACTER_PARTS[look.c];
  // the hair's colour before it is painted, so a hair style matches it when no colour is chosen
  const hairMesh = parts.hair ? (model.getObjectByName(parts.hair) as THREE.Mesh | undefined) : undefined;
  const hairHex = look.hair ?? NATURAL[look.c] ?? (hairMesh?.isMesh ? partColour(hairMesh, '#2a1b12') : '#2a1b12');
  for (const slot of LOOK_SLOTS) {
    const hex = look[slot];
    const name = parts[slot];
    if (!hex || !name) continue;
    const mesh = model.getObjectByName(name) as THREE.Mesh | undefined;
    if (!mesh?.isMesh) continue;
    // skin keeps its darkest detail (brows, lashes, lips), like the club's staff
    const mat = tintedMaterial(mesh, hex, slot === 'skin' ? 0.02 : 0.3);
    if (mat) mesh.material = mat;
  }
  return addLookGear(model, look, hairHex);
}

/** Optional changes for a special figure (the robot DJ). */
export interface FigureExtras {
  /** Changes the figure's own copy of the model once, in its rest pose. */
  dress?: (model: THREE.Object3D) => void;
  /** Runs after each animation step, to adjust the pose (aim hands, nod). */
  after?: (model: THREE.Object3D, dt: number, time: number) => void;
}

const scratchHips = new THREE.Vector3();
/** The peace sign from the Moves menu. */
const PEACE: Posture = { peace: 'Right', hold: null, lens: null, lean: 0, tilt: 0 };

/** One animated character: its own copy of the model, mixer and actions. */
class Rig {
  readonly root: THREE.Group;
  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly full = new Map<string, THREE.AnimationAction>();
  private readonly layers = new Map<string, THREE.AnimationAction>();
  private readonly mug: THREE.Group;
  private readonly sitHipsY: number;
  private current = '';
  private lastPos = new THREE.Vector3();
  private hasLast = false;
  private speed = 0;
  private lift = 0;
  private readonly tmp = new THREE.Vector3();

  private readonly hands: Hands;
  private handK = 0;
  private face: THREE.SkinnedMesh | null = null;
  private smileK = 0;
  private kissK = 0;
  private teeth: THREE.Mesh | null = null;
  private kisses = false;
  private hips: THREE.Object3D | null = null;
  private posture: Posture = { ...PEACE };
  private readonly after: FigureExtras['after'];
  /** Hair styles, hats, glasses and neckwear hung on this figure. */
  private gear: THREE.Object3D[] = [];
  private time = 0;
  /** Seated gestures: each moving arm bone with a sampler for its clip track. */
  private readonly arms = new Map<string, Array<{ bone: THREE.Object3D; sample: THREE.Interpolant }>>();
  private readonly armWeight = new Map<string, number>();
  private readonly lastWant = new Map<string, number>();
  private readonly tmpQ = new THREE.Quaternion();

  constructor(source: THREE.Object3D, clips: ClipSet, extras?: FigureExtras, look?: Look | null) {
    wakeHair(source);
    this.model = cloneSkinned(source);
    this.hands = new Hands(this.model);
    if (look) this.gear = applyLook(this.model, look);
    for (const n of ['Ch06_2', ...(look ? [BODY_MESH[look.c]] : Object.values(BODY_MESH))]) { const f = this.model.getObjectByName(n) as THREE.SkinnedMesh | undefined; if (f?.isSkinnedMesh) { this.face = f; break; } }
    this.kisses = !!look && WOMEN.has(look.c);
    this.after = extras?.after;
    if (extras?.dress) {
      this.model.updateMatrixWorld(true);
      extras.dress(this.model);
    }
    this.root = new THREE.Group();
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const [name, clip] of clips.full) {
      this.full.set(name, this.mixer.clipAction(clip));
    }
    for (const [name, clip] of clips.layers) {
      const a = this.mixer.clipAction(clip);
      a.blendMode = THREE.AdditiveAnimationBlendMode;
      a.setEffectiveWeight(0);
      a.play();
      this.layers.set(name, a);
    }
    for (const [name, tracks] of clips.arms) {
      const list: Array<{ bone: THREE.Object3D; sample: THREE.Interpolant }> = [];
      for (const tr of tracks) {
        const bone = this.model.getObjectByName(tr.name.split('.')[0]);
        if (bone) list.push({ bone, sample: new THREE.QuaternionLinearInterpolant(tr.times, tr.values, 4, new Float32Array(4)) });
      }
      if (list.length) {
        this.arms.set(name, list);
        this.armWeight.set(name, 0);
      }
    }
    const sit = clips.full.get('sit');
    const hips = sit?.tracks.find((t) => t.name === 'Hips.position');
    // The clip is in the file's own units; a file may scale its whole rig (remy does).
    this.model.updateMatrixWorld(true);
    const hipsBone = this.model.getObjectByName('Hips');
    this.hips = hipsBone ?? null;
    const unit = hipsBone?.parent ? hipsBone.parent.getWorldScale(this.tmp).y : 1;
    this.sitHipsY = hips ? hips.values[1] * unit : 0.53;
    this.mug = look?.drink ? makeDrink(look.drink) : makeMug();
    // The drinking clip lifts the left hand.
    const hand = this.model.getObjectByName('LeftHand');
    if (hand) {
      // Upright in the grip: the cup's axis runs across the hand, not along the fingers.
      this.mug.position.set(0.03 / unit, 0.08 / unit, 0.04 / unit);
      this.mug.rotation.set(0, 0, Math.PI / 2);
      this.mug.scale.setScalar(1 / unit);
      hand.add(this.mug);
    }
    this.play('idle', 0);
  }

  private play(name: string, fade: number) {
    if (name === this.current) return;
    const next = this.full.get(name) ?? this.full.get('idle');
    if (!next) return;
    const prev = this.full.get(this.current);
    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();
    if (prev && fade > 0) {
      next.crossFadeFrom(prev, fade, false);
    } else if (prev) {
      prev.stop();
    }
    this.current = name;
  }

  private pending = 0;
  private frame = 0;

  /**
   * Advances the figure. Far away figures (or very many of them) animate at
   * half rate, which is hard to notice and saves work on phones.
   */
  /** Smiles, blows a kiss, or stops. The face learns how the first time. */
  private smile(on: boolean, kiss: boolean, dt: number) {
    if (!on && this.smileK < 0.004 && this.kissK < 0.004) return;
    if (!this.face) return;
    if (on && !this.face.morphTargetInfluences?.length) {
      const learned = teachSmile(this.model, this.face);
      if (!learned) { this.face = null; return; }
      this.teeth = learned.teeth;
    }
    this.smileK += ((on && !kiss ? 1 : 0) - this.smileK) * damp(on ? 5 : 3, dt);
    this.kissK += ((on && kiss ? 1 : 0) - this.kissK) * damp(on ? 5 : 3, dt);
    const m = this.face.morphTargetInfluences;
    if (m) { m[0] = this.smileK; m[1] = this.kissK; }
    if (this.teeth) this.teeth.visible = this.smileK > 0.12;
  }

  update(dt: number, s: FigureState, distance: number) {
    this.frame++;
    const thrower = s.pose ? null : s.thrower ?? null;
    if (s.pose || (thrower && thrower.k > 0)) distance = 0;
    this.pending += dt;
    if (distance > 11 && this.frame % 2 === 1) return;
    dt = this.pending;
    this.pending = 0;
    // How fast this person is really moving, to pace their steps.
    const parent = this.root.parent;
    if (parent) {
      parent.getWorldPosition(this.tmp);
      if (this.hasLast && dt > 0) {
        const v = Math.hypot(this.tmp.x - this.lastPos.x, this.tmp.z - this.lastPos.z) / dt;
        this.speed += (Math.min(v, 8) - this.speed) * damp(6, dt);
      }
      this.lastPos.copy(this.tmp);
      this.hasLast = true;
    }

    const sitting = s.a === 's';
    const moving = s.a === 'w' || s.a === 'r';
    const gesture = GESTURES[s.g] ?? 'none';
    let base = 'idle';
    if (sitting) base = 'sit';
    else if (s.a === 'r') base = 'run';
    else if (s.a === 'w') base = 'walk';
    else if (s.m) base = DANCES[s.k] ?? DANCES[0];
    // The talking clip was recorded sitting down, so it only ever moves the
    // upper body; standing talkers keep their legs in the idle pose.
    else if (gesture !== 'none' && !UPPER_ONLY.has(gesture)) base = gesture;
    else if (s.d) base = 'drink';
    this.play(base, FADE);

    // Match step rate to speed so feet do not slide.
    const action = this.full.get(this.current);
    if (action && moving) {
      const natural = s.a === 'r' ? RUN_SPEED : WALK_SPEED;
      action.setEffectiveTimeScale(THREE.MathUtils.clamp(this.speed / natural, 0.6, 1.6));
    }

    // Upper body layers: gestures while sitting or walking, and the drink.
    // Seated waves, claps and cheers use the clip's own arm instead (below).
    const k = damp(8, dt);
    for (const [name, layer] of this.layers) {
      let want = 0;
      if (name === 'drink') want = s.d && (sitting || moving) ? 1 : 0;
      else if (name === gesture && (sitting || moving || UPPER_ONLY.has(name))) want = 1;
      // Start a gesture from its beginning, not wherever its loop happens to be.
      if (want > 0 && (this.lastWant.get(name) ?? 0) === 0) layer.time = 0;
      this.lastWant.set(name, want);
      const seatedArm = sitting && this.arms.has(name);
      const aw = this.armWeight.get(name);
      if (aw !== undefined) this.armWeight.set(name, aw + ((seatedArm ? want : 0) - aw) * k);
      const target = seatedArm ? 0 : want;
      const w = layer.getEffectiveWeight();
      layer.setEffectiveWeight(w + (target - w) * k);
    }
    this.mug.visible = s.d;

    // Lift or lower the whole body so the hips land on the seat.
    const lift = sitting ? s.h + HIPS_ABOVE_SEAT - this.sitHipsY : 0;
    this.lift += (lift - this.lift) * damp(8, dt);
    this.model.position.y = this.lift;
    this.model.position.x = 0; this.model.position.z = 0;

    this.mixer.update(dt);
    // Seated gestures: turn the moving arm towards the clip's own pose.
    for (const [name, list] of this.arms) {
      const w = this.armWeight.get(name) ?? 0;
      if (w < 0.002) continue;
      const t = this.layers.get(name)?.time ?? 0;
      for (const { bone, sample } of list) {
        this.tmpQ.fromArray(sample.evaluate(t) as unknown as number[]);
        bone.quaternion.slerp(this.tmpQ, w);
      }
    }
    // a peace sign, or a place in a selfie
    const wantHands = s.pose ? 1 : gesture === 'peace' ? 1 : 0;
    if (s.pose) this.posture = s.pose; else if (wantHands) this.posture = PEACE;
    this.handK += (wantHands - this.handK) * damp(7, dt);
    if (this.handK > 0.995 && wantHands) this.handK = 1;
    // standing about, people shift their weight from foot to foot: for a picture they hold still where they were placed
    if (s.pose && s.a !== 's' && this.hips && this.model.parent) {
      this.model.updateWorldMatrix(true, true);
      this.model.parent.worldToLocal(this.hips.getWorldPosition(scratchHips));
      this.model.position.x = -scratchHips.x * this.handK; this.model.position.z = -scratchHips.z * this.handK;
    }
    this.hands.apply(this.posture, this.model, this.handK);
    if (thrower && thrower.k > 0) {
      // a throw starts from where they stand: no shifting from foot to foot
      if (this.hips && this.model.parent) {
        this.model.updateWorldMatrix(true, true);
        this.model.parent.worldToLocal(this.hips.getWorldPosition(scratchHips));
        this.model.position.x = -scratchHips.x * thrower.k;
        this.model.position.z = (thrower.pose.fwd - scratchHips.z) * thrower.k;
        this.model.position.y += (this.hands.standing(this.model.parent) + thrower.pose.up) * thrower.k;
      }
      this.hands.throwing(thrower, this.model);
    }
    this.smile(!!s.smile || !!s.pose, this.kisses && (s.kiss || s.pose?.sign === 'kiss'), dt);
    this.time += dt;
    this.after?.(this.model, dt, this.time);
  }

  /** (Re)starts the moves; React may stop and start a figure again during development. */
  start() {
    const name = this.current || 'idle';
    this.current = '';
    this.play(name, 0);
    for (const layer of this.layers.values()) {
      layer.setEffectiveWeight(0);
      layer.play();
    }
  }

  /** Stops the moves and frees the mug. The shared model and clips stay cached for others. */
  stop() {
    this.mixer.stopAllAction();
    disposeGear(this.gear);
    this.gear = [];
    this.mug.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
  }
}

/** Figures are put together one at a time, a frame apart, so a room full of people arriving at once never stops the picture. */
const queue: Array<() => void> = [];
function nextInLine() {
  queue.shift()?.();
  if (queue.length) window.setTimeout(nextInLine, 30);
}
function useTurn(): boolean {
  const [mine, setMine] = useState(false);
  useEffect(() => {
    const go = () => setMine(true);
    queue.push(go);
    if (queue.length === 1) window.setTimeout(nextInLine, 0);
    return () => { const i = queue.indexOf(go); if (i >= 0) queue.splice(i, 1); };
  }, []);
  return mine;
}

function MixamoFigure(props: { name: string; stateRef: MutableRefObject<FigureState>; extras?: FigureExtras; look?: Look | null }) {
  // (loading first: the files arrive in any order)
  useGLTF(characterUrl(props.name)); useGLTF(ANIM_URLS);
  return useTurn() ? <Built {...props} /> : null;
}

function Built({ name, stateRef, extras, look }: { name: string; stateRef: MutableRefObject<FigureState>; extras?: FigureExtras; look?: Look | null }) {
  const character = useGLTF(characterUrl(name));
  const anims = useGLTF(ANIM_URLS);
  // useGLTF hands back a new list on every render, but the loaded files inside
  // it are cached, so the first one identifies the set.
  const firstAnim = anims[0];
  const key = lookKey(look);
  const rig = useMemo(() => {
    tidyMaterials(character.scene);
    return new Rig(character.scene, clipsFor(character.scene, anims), extras, look && look.c === name ? look : null);
    // `look` is represented by its key: a new object with the same colours keeps the figure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character, firstAnim, extras, key]);
  useEffect(() => {
    rig.start();
    return () => rig.stop();
  }, [rig]);
  useFrame(({ camera }, dt) => {
    rig.root.getWorldPosition(scratchPos);
    rig.update(Math.min(dt, 0.1), stateRef.current, scratchPos.distanceTo(camera.position));
  });
  return <primitive object={rig.root} />;
}

class FallbackOnError extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// A soft round shadow under each person, so they sit on the floor instead of floating.
let shadowTexture: THREE.CanvasTexture | null = null;
export function blobShadow(): THREE.CanvasTexture {
  if (shadowTexture) return shadowTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  shadowTexture = new THREE.CanvasTexture(c);
  return shadowTexture;
}

function FootShadow() {
  const map = useMemo(() => blobShadow(), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} renderOrder={1}>
      <planeGeometry args={[0.95, 0.95]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Someone in the room: their Mixamo character, or the simple figure while it loads. */
export function Character({ id, stateRef, name: chosen, extras, shadow = true, look }: {
  id: string; stateRef: MutableRefObject<FigureState>; name?: string;
  /** Their chosen character and colours (from the look studio). */
  look?: Look | null;
  /** Keep this object stable (module level): a new one rebuilds the figure. */
  extras?: FigureExtras;
  shadow?: boolean;
}) {
  const name = chosen ?? look?.c ?? characterFor(id);
  const fallback = <HumanFigure id={id} stateRef={stateRef} />;
  return (
    <>
      {shadow && <FootShadow />}
      <FallbackOnError fallback={fallback}>
        <Suspense fallback={fallback}>
          <MixamoFigure name={name} stateRef={stateRef} extras={extras} look={look} />
        </Suspense>
      </FallbackOnError>
    </>
  );
}

// Start fetching the shared clips as soon as the lobby loads, so the first
// person to arrive animates sooner.
useGLTF.preload(ANIM_URLS);
