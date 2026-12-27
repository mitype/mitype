'use client';
// The lobby room: a modern club. A long room with a raised stage in front of
// a huge animated screen, a DJ booth on the stage, a bar along the left wall,
// lounges along the right, glass side walls with neon, and a deep coffered
// ceiling.
//
// The screen shows slowly flowing, marbled liquid light, drawn by a shader
// into a small texture every frame. It reacts to the room: ripples spread
// from people near the stage, and it brightens and speeds up when people
// dance or cheer.
//
// Collisions use a separate set of plain hidden shapes (ClubColliders), built
// once, so they never depend on quality settings or on anything loading.

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Still, StillHome } from './Still';
import { Environment, Lightformer, MeshReflectorMaterial, RoundedBox, Sparkles } from '@react-three/drei';
import { StaticCollider } from 'bvhecctrl';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { ROOM, isOutside, seededRandom } from './lobbyMath';
import { staleMs } from './crowd';
import {
  BAR, BAR_STOOLS, BENCHES, BENCH_SIZE, DJ_BOOTH, DJ_GEAR, DJ_SPOT, LOUNGES, PILLARS, PIT_POUFS,
  PIT_TABLE, PLANTERS, POUF_SIZE, SCREEN, SOFA_SIZE, STAGE, STEP_DEPTH, floorHeightAt, type Box,
} from './clubLayout';
import { disposeAll, leafTexture, reliefFrom, signTexture } from './atriumTextures';
import { backBarTexture, barFrontTextures, djScreenTexture, floorTilesTexture, marbleTexture, neighbourRoomTexture, slatTexture, weaveTexture, welcomeScreenTexture } from './clubTextures';
import type { DeckTargets } from './RobotDj';
import { drawNeonSeal } from './sevenOaksLogo';
import { HIGH_TABLE, TOPIC_TABLES } from './socialMath';
import { BoothSigns, PlanterLights, TopicTables } from './ClubExtras';
import { HOST_SPOT, HOST_RADIUS, Staff } from './ClubStaff';
import { DART_PANEL, DART_WALL_X } from './games/stations';
import { GARDEN_DOOR } from './gardenLayout';
import { plainMap } from './oneSurface';
import { inForest } from './forestPath';
import { TerraceColliders } from './GardenColliders';
import { GameColliders } from './games/Games';
import type { RemoteSample } from './useLobbyChannel';
import { music } from './lobbyAudio';

export type Quality = 'high' | 'low';

/** The local player, as the screen sees them. Written by LocalPlayer every frame. */
export interface SelfState { x: number; z: number; dancing: boolean; gesture: number; /** Looking at yourself in My look. */ studio?: boolean }

export interface Crowd {
  self: MutableRefObject<SelfState>;
  samples: MutableRefObject<Map<string, RemoteSample>>;
}

// Lets the screen's rect area light shade standard materials. This module only
// loads in the browser (the scene is client only).
RectAreaLightUniformsLib.init();

const PINK = new THREE.Color('#ff2e8f');
const CYAN = new THREE.Color('#38d6ff');
const VIOLET = new THREE.Color('#8a5cff');
const BPM = 122;

const W = ROOM.halfWidth;
const Z0 = ROOM.back;
const Z1 = ROOM.front;
const DEPTH = Z1 - Z0;
const ZC = (Z0 + Z1) / 2;
const H = ROOM.ceiling;
/** Height of the glass side walls; the dropped ceiling (soffit) starts here. */
const GLASS_TOP = 4.2;
/** How far the side soffits reach in from the walls. */
const SOFFIT = 2.4;

/** A glowing line: bright enough to bloom. */
function neon(color: THREE.Color, strength: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(strength), toneMapped: false });
}

/** A steady beat, 1 on each kick and fading to 0 before the next. */
function beatAt(t: number): number {
  const f = (t * BPM) / 60;
  return Math.pow(1 - (f - Math.floor(f)), 3);
}

// The pulse is read by several things each frame; work it out once per frame.
let pulseTime = -1;
let pulseValue = 0;

/** How hard the music is hitting: from the real music when it plays, else a steady beat. */
function pulseAt(t: number): number {
  if (t !== pulseTime) {
    pulseTime = t;
    const live = music.player?.pulse() ?? -1;
    pulseValue = live >= 0 ? live : beatAt(t);
  }
  return pulseValue;
}

// ---------------------------------------------------------------------------
// Colliders: hidden, simple, built once.

function BoxCollider({ box }: { box: Box }) {
  return (
    <mesh position={[box.x, (box.y ?? 0) + box.h / 2, box.z]}>
      <boxGeometry args={[box.w, box.h, box.d]} />
    </mesh>
  );
}

export function ClubColliders() {
  const rampLength = Math.hypot(STEP_DEPTH * 2, STAGE.height);
  const rampAngle = Math.atan2(STAGE.height, STEP_DEPTH * 2);
  const stageW = STAGE.x1 - STAGE.x0;
  const stageD = STAGE.z1 - STAGE.z0;
  return (
    <StaticCollider>
      <group visible={false}>
        {/* floor: top at y = 0 */}
        <BoxCollider box={{ x: 0, z: ZC, w: W * 2 + 2, d: DEPTH + 2, h: 0.2, y: -0.2 }} />
        {/* walls */}
        <BoxCollider box={{ x: -W - 0.25, z: ZC, w: 0.5, d: DEPTH, h: 4 }} />
        {/* the right wall, either side of the garden door */}
        <BoxCollider box={{ x: W + 0.25, z: (Z0 + GARDEN_DOOR.z0) / 2, w: 0.5, d: GARDEN_DOOR.z0 - Z0, h: 4 }} />
        <BoxCollider box={{ x: W + 0.25, z: (GARDEN_DOOR.z1 + Z1) / 2, w: 0.5, d: Z1 - GARDEN_DOOR.z1, h: 4 }} />
        <TerraceColliders />
        <BoxCollider box={{ x: 0, z: Z0 - 0.25, w: W * 2, d: 0.5, h: 4 }} />
        <BoxCollider box={{ x: 0, z: Z1 + 0.25, w: W * 2, d: 0.5, h: 4 }} />
        {/* stage, and a gentle ramp over the steps so walking up is smooth */}
        <BoxCollider box={{ x: (STAGE.x0 + STAGE.x1) / 2, z: (STAGE.z0 + STAGE.z1) / 2, w: stageW, d: stageD, h: STAGE.height }} />
        <mesh position={[0, STAGE.height / 2 - 0.02, STAGE.z1 + STEP_DEPTH]} rotation={[rampAngle, 0, 0]}>
          <boxGeometry args={[stageW, 0.04, rampLength]} />
        </mesh>
        {/* DJ booth */}
        <BoxCollider box={{ x: DJ_BOOTH.x, z: DJ_BOOTH.z, w: DJ_BOOTH.w, d: DJ_BOOTH.d, h: DJ_BOOTH.h + 0.4, y: STAGE.height }} />
        {/* bar counter, and the cabinets that close off the space behind it */}
        <BoxCollider box={{ x: (BAR.x0 + BAR.x1) / 2, z: (BAR.z0 + BAR.z1) / 2, w: BAR.x1 - BAR.x0, d: BAR.z1 - BAR.z0, h: 1.3 }} />
        <BoxCollider box={{ x: (-W + BAR.x1) / 2, z: BAR.z0 - 0.2, w: W + BAR.x1, d: 0.4, h: 1.3 }} />
        <BoxCollider box={{ x: (-W + BAR.x1) / 2, z: BAR.z1 + 0.2, w: W + BAR.x1, d: 0.4, h: 1.3 }} />
        {BAR_STOOLS.map((s, i) => (
          <mesh key={`st${i}`} position={[s.x, 0.4, s.z]}>
            <cylinderGeometry args={[0.24, 0.24, 0.8, 12]} />
          </mesh>
        ))}
        {/* the host by the door */}
        <mesh position={[HOST_SPOT.x, 0.9, HOST_SPOT.z]}>
          <cylinderGeometry args={[HOST_RADIUS, HOST_RADIUS, 1.8, 12]} />
        </mesh>
        {/* Seven Oaks conversation tables (high tops) */}
        {TOPIC_TABLES.filter((t) => t.high).map((t) => (
          <mesh key={t.id} position={[t.x, HIGH_TABLE.h / 2, t.z]}>
            <cylinderGeometry args={[HIGH_TABLE.r, HIGH_TABLE.r, HIGH_TABLE.h, 16]} />
          </mesh>
        ))}
        {/* lounges */}
        {LOUNGES.map((l, i) => (
          <group key={`l${i}`}>
            <BoxCollider box={{ x: l.sofa.x, z: l.sofa.z, w: SOFA_SIZE.d, d: SOFA_SIZE.w, h: 0.9 }} />
            <BoxCollider box={{ ...l.table, h: 0.5 }} />
            {l.poufs.map((p, k) => <BoxCollider key={k} box={{ x: p.x, z: p.z, w: POUF_SIZE, d: POUF_SIZE, h: 0.5 }} />)}
          </group>
        ))}
        {BENCHES.map((b, i) => (
          <BoxCollider key={`b${i}`} box={{ x: b.x, z: b.z, w: BENCH_SIZE.d, d: BENCH_SIZE.w, h: 0.5, y: STAGE.height }} />
        ))}
        <BoxCollider box={{ ...PIT_TABLE, h: 0.5 }} />
        {PIT_POUFS.map((p, i) => <BoxCollider key={`p${i}`} box={{ x: p.x, z: p.z, w: POUF_SIZE, d: POUF_SIZE, h: 0.5 }} />)}
        {PLANTERS.map((p, i) => <BoxCollider key={`pl${i}`} box={{ ...p, h: 1 }} />)}
        {PILLARS.map((p, i) => <BoxCollider key={`pi${i}`} box={{ x: p.x, z: p.z, w: 0.7, d: 0.7, h: 4 }} />)}
        <GameColliders />
      </group>
    </StaticCollider>
  );
}

// ---------------------------------------------------------------------------
// The animated screen

const SCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const SCREEN_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uEnergy;
uniform float uBeat;
uniform float uAspect;
uniform vec4 uPeople[8];
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < OCTAVES; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 0.95;
  float t = uTime * (0.045 + 0.05 * uEnergy);

  // People near the stage push ripples through the liquid.
  float ripple = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 q = uPeople[i];
    if (q.y <= 0.0) continue;
    vec2 c = vec2(q.x * uAspect * 0.475, -0.55);
    vec2 dv = p - c;
    float d = length(dv);
    float wave = sin(d * 16.0 - uTime * (2.5 + q.z * 2.0)) * exp(-d * 2.4) * q.y;
    ripple += wave;
    p += (dv / (d + 0.001)) * wave * 0.05;
  }

  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p + 3.5 * q + vec2(1.7, 9.2) + 0.15 * t), fbm(p + 3.5 * q + vec2(8.3, 2.8) - 0.12 * t));
  float f = fbm(p + 3.5 * r);

  // Marbled veins of bright light through deep blue.
  float vein = 1.0 - abs(sin(f * 7.0 + r.x * 4.0));
  vein = pow(clamp(vein, 0.0, 1.0), 5.0);
  float wisp = smoothstep(0.5, 0.95, f * 1.15 + length(r) * 0.25);
  vec3 deep = vec3(0.006, 0.02, 0.09);
  vec3 blue = vec3(0.03, 0.22, 0.7);
  vec3 cyan = vec3(0.35, 0.82, 1.0);
  vec3 white = vec3(0.95, 0.98, 1.0);
  vec3 col = mix(deep, blue, smoothstep(0.2, 0.7, f));
  col = mix(col, cyan, smoothstep(0.5, 0.9, f * length(q) * 1.6));
  col = mix(col, white, wisp * 0.6);
  col += white * vein * smoothstep(0.3, 0.75, f) * 0.9;
  col += vec3(1.0, 0.18, 0.55) * smoothstep(0.78, 1.0, r.y) * 0.45;
  col += cyan * max(ripple, 0.0) * 0.22;
  // the lightest marbling stays a rich sky blue, so the stage and the name tags in front of it read
  float bright = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(col, col * vec3(0.42, 0.66, 0.98), smoothstep(0.25, 0.9, bright));
  col = col / (1.0 + 0.55 * max(bright - 0.25, 0.0));
  col *= 0.78 + 0.22 * uBeat * (0.4 + uEnergy) + 0.25 * uEnergy;

  // Seams between the LED tiles.
  vec2 g = fract(vUv * vec2(10.0, 3.0));
  float seam = max(step(0.994, g.x), step(0.985, g.y));
  col *= 1.0 - seam * 0.5;
  gl_FragColor = vec4(col, 1.0);
}`;

/** Draws the screen's picture into a small texture every frame. */
class ScreenFeed {
  readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;
  private readonly people = Array.from({ length: 8 }, () => new THREE.Vector4());
  private energy = 0.15;

  constructor(low: boolean) {
    const w = low ? 640 : 1280;
    this.target = new THREE.WebGLRenderTarget(w, Math.round(w / (SCREEN.width / SCREEN.height)), { depthBuffer: false });
    this.material = new THREE.ShaderMaterial({
      vertexShader: SCREEN_VERT,
      fragmentShader: SCREEN_FRAG,
      defines: { OCTAVES: low ? 4 : 5 },
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0 },
        uBeat: { value: 0 },
        uAspect: { value: SCREEN.width / SCREEN.height },
        uPeople: { value: this.people },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private turn = 0;
  update(gl: THREE.WebGLRenderer, time: number, dt: number, crowd: Crowd) {
    // Gather the people closest to the stage, plus how lively the room is.
    const now = performance.now();
    const list: Array<{ x: number; z: number; boost: number }> = [];
    let dancers = 0;
    const me = crowd.self.current;
    if (!isOutside(me.x)) list.push({ x: me.x, z: me.z, boost: me.dancing ? 1 : me.gesture > 1 ? 0.8 : 0 });
    if (me.dancing) dancers++;
    for (const s of crowd.samples.current.values()) {
      if (now - s.at > staleMs() || isOutside(s.pose.x)) continue;
      const p = s.pose;
      const lively = p.m ? 1 : p.g > 1 ? 0.8 : 0;
      if (p.m) dancers++;
      list.push({ x: p.x, z: p.z, boost: lively });
    }
    list.sort((a, b) => a.z - b.z);
    for (let i = 0; i < this.people.length; i++) {
      const p = list[i];
      if (!p) {
        this.people[i].set(0, 0, 0, 0);
        continue;
      }
      // Strongest right in front of the screen, fading out by the middle of the room.
      const near = THREE.MathUtils.clamp((-1 - p.z) / 6, 0, 1);
      this.people[i].set(THREE.MathUtils.clamp(p.x / (SCREEN.width / 2), -1.2, 1.2), near * (0.5 + p.boost), p.boost, 0);
    }
    const want = Math.min(1, 0.15 + dancers * 0.22);
    this.energy += (want - this.energy) * Math.min(1, dt * 0.8);

    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uEnergy.value = this.energy;
    u.uBeat.value = pulseAt(time);

    // from the terrace the wall is small behind the glass, and from the forest it cannot be seen at all
    this.turn++;
    if (isOutside(me.x) && (inForest(me.x, me.z) || this.turn % 3)) return;
    const prev = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    gl.render(this.scene, this.camera);
    gl.setRenderTarget(prev);
  }

  get liveliness(): number {
    return this.energy;
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}

function setLightIntensity(light: THREE.Light | null, value: number) {
  if (light) light.intensity = value;
}

/** Points the screen's light into the room. */
function aimIntoRoom(light: THREE.RectAreaLight | null) {
  light?.lookAt(0, 1.2, 0);
}

function ScreenWall({ quality, crowd }: { quality: Quality; crowd: Crowd }) {
  const feed = useMemo(() => new ScreenFeed(quality === 'low'), [quality]);
  useEffect(() => () => feed.dispose(), [feed]);
  const light = useRef<THREE.RectAreaLight>(null);
  useEffect(() => aimIntoRoom(light.current), []);
  useFrame(({ gl, clock }, dt) => {
    feed.update(gl, clock.elapsedTime, dt, crowd);
    setLightIntensity(light.current, 0.35 + 0.45 * feed.liveliness + 0.3 * pulseAt(clock.elapsedTime) * feed.liveliness);
  });
  const frame = useMemo(() => neon(PINK, 3.2), []);
  useEffect(() => () => frame.dispose(), [frame]);
  const y = SCREEN.bottom + SCREEN.height / 2;
  return (
    <group>
      <mesh position={[0, y, SCREEN.z]}>
        <planeGeometry args={[SCREEN.width, SCREEN.height]} />
        <meshBasicMaterial map={feed.target.texture} toneMapped={false} />
      </mesh>
      {/* glowing edges, like the reference photo */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (SCREEN.width / 2 + 0.09), H / 2, SCREEN.z + 0.02]} material={frame}>
          <boxGeometry args={[0.06, H, 0.04]} />
        </mesh>
      ))}
      <rectAreaLight
        ref={light}
        position={[0, y, SCREEN.z + 0.3]}
        width={SCREEN.width}
        height={SCREEN.height}
        color="#5ec6ff"
        intensity={0.8}
      />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Light beams from moving heads above the stage

const BEAM_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  // never below 0: at the edge of a beam vUv.y can dip under it, and one bad pixel would bloom the whole screen black
  float along = pow(max(vUv.y, 0.0), 1.8);
  float edge = pow(abs(dot(vN, vV)), 2.2);
  gl_FragColor = vec4(uColor, along * edge * uOpacity);
}`;

const BEAM_COUNT = 4;
const BEAM_COLORS = [PINK, CYAN, VIOLET, PINK];
const BEAM_LENGTH = 6.5;

function aimBeam(group: THREE.Group | null, target: THREE.Vector3) {
  group?.lookAt(target);
}

function setBeamOpacity(material: THREE.ShaderMaterial, value: number) {
  material.uniforms.uOpacity.value = value;
}

function StageBeams() {
  const geometry = useMemo(() => {
    const g = new THREE.ConeGeometry(0.9, BEAM_LENGTH, 24, 1, true);
    g.translate(0, -BEAM_LENGTH / 2, 0);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const materials = useMemo(() => BEAM_COLORS.map((c) => new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: { uColor: { value: c.clone() }, uOpacity: { value: 0.3 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })), []);
  const heads = useMemo(() => BEAM_COLORS.map((c) => neon(c, 3)), []);
  useEffect(() => () => { geometry.dispose(); disposeAll(materials); disposeAll(heads); }, [geometry, materials, heads]);

  const groups = useRef<Array<THREE.Group | null>>([]);
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const beat = pulseAt(t);
    for (let i = 0; i < BEAM_COUNT; i++) {
      const sx = -4.5 + i * 3;
      const sweep = Math.sin(t * 0.5 + i * 1.3);
      target.set(sx * 0.6 + sweep * 2.2, 0, -5.8 + Math.cos(t * 0.37 + i) * 2.4);
      aimBeam(groups.current[i], target);
      setBeamOpacity(materials[i], 0.22 + beat * 0.12);
    }
  });

  return (
    <group>
      {/* the truss the lights hang from */}
      <mesh position={[0, 5.35, -6.2]}>
        <boxGeometry args={[11, 0.18, 0.18]} />
        <meshStandardMaterial color="#26242e" metalness={0.8} roughness={0.35} />
      </mesh>
      {materials.map((m, i) => (
        <group key={i} ref={(el) => { groups.current[i] = el; }} position={[-4.5 + i * 3, 5.2, -6.2]}>
          <mesh geometry={geometry} material={m} renderOrder={5} />
          <mesh material={heads[i]}>
            <sphereGeometry args={[0.1, 12, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// The room shell

/** Ceiling downlights, as reflections: the same grid as the fittings in the ceiling. */
const DOWNLIGHT_SPOTS: Array<[number, number]> = (() => {
  const out: Array<[number, number]> = [];
  for (let x = -6; x <= 6; x += 3) for (let z = -6; z <= Z1 - 1.5; z += 3) out.push([x + 0.3, z + 0.3]);
  return out;
})();

/**
 * What shiny surfaces reflect. A real club is dark overhead with small bright
 * fittings, so reflections are highlights (the LED wall, neon strips, the
 * downlights, the bar's glow) on black, not an even wash of colour.
 */
function Reflections() {
  return (
    <Environment frames={1} resolution={256} environmentIntensity={0.55}>
      <color attach="background" args={['#030207']} />
      <Lightformer form="rect" intensity={1.1} color="#7cc8ff" position={[0, 3, -9]} scale={[17, 5, 1]} />
      <Lightformer form="rect" intensity={2.4} color="#ff2e8f" position={[-10, 4.2, 0]} rotation={[0, Math.PI / 2, 0]} scale={[18, 0.4, 1]} />
      <Lightformer form="rect" intensity={2.4} color="#ff2e8f" position={[10, 4.2, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[18, 0.4, 1]} />
      <Lightformer form="rect" intensity={0.9} color="#ff5fb0" position={[-10.5, 2, 0.6]} rotation={[0, Math.PI / 2, 0]} scale={[7, 2.2, 1]} />
      <Lightformer form="rect" intensity={0.12} color="#3a2a6e" position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[20, 16, 1]} />
      {DOWNLIGHT_SPOTS.map(([x, z]) => (
        <Lightformer key={`${x}:${z}`} form="circle" intensity={4} color="#ffe6cc" position={[x, 5.6, z]} rotation={[Math.PI / 2, 0, 0]} scale={0.55} />
      ))}
    </Environment>
  );
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.30} color="#b7a8ff" />
      <hemisphereLight args={['#4a3a9c', '#3a1530', 0.62]} />
      <pointLight position={[-9.4, 3.8, -4]} intensity={18} distance={14} decay={2} color="#ff2e8f" />
      <pointLight position={[9.4, 3.8, 4]} intensity={18} distance={14} decay={2} color="#ff2e8f" />
      <pointLight position={[-9.6, 2.6, 0.6]} intensity={14} distance={8} decay={2} color="#ff5fb0" />
      <pointLight position={[9.6, 2.6, 0]} intensity={12} distance={9} decay={2} color="#ffb48a" />
      <pointLight position={[0, 3.6, 3]} intensity={12} distance={11} decay={2} color="#ffc6a0" />
      <pointLight position={[0, 0.6, -2.6]} intensity={9} distance={7} decay={2} color="#ff2e8f" />
    </>
  );
}

/**
 * The mirror's picture is made just like the main one (four samples a dot, the
 * same depth), so the graphics card can use what it has already prepared
 * instead of preparing the whole room a second time.
 */
function matchMainPicture(mat: unknown) {
  // it adds this to itself while it is being prepared, and would then be prepared all over again
  const defines = (mat as { defines?: Record<string, string> } | null)?.defines;
  if (defines) defines.USE_UV = '';
  const target = (mat as { tDiffuse?: { renderTarget?: THREE.WebGLRenderTarget } } | null)?.tDiffuse?.renderTarget;
  if (!target?.depthTexture || target.samples === 4) return;
  target.samples = 4;
  target.depthTexture.type = THREE.UnsignedIntType;
  target.dispose();
}

const FLOOR_NORMAL_SCALE = new THREE.Vector2(0.25, 0.25);

function Floor({ quality }: { quality: Quality }) {
  const tex = useMemo(() => {
    const map = floorTilesTexture(W * 2, DEPTH);
    return { map, relief: reliefFrom(map, 1.4) };
  }, []);
  useEffect(() => () => { tex.map.dispose(); tex.relief.dispose(); }, [tex]);
  // The room's reflections are captured from one point, so on a floor this
  // big they show the LED wall everywhere. Keep them faint here: the floor's
  // shine comes from the lights in the room instead.
  const env = useThree((st) => st.scene.environment);
  // The mirror draws the whole room a second time. Out on the terrace nobody
  // can see it, so the floor turns into the plain polished one.
  const [away, setAway] = useState(false);
  useFrame(({ camera }) => {
    const out = camera.position.x > W + (away ? 0.8 : 1.6);
    if (out !== away) setAway(out);
  });
  const mirror = quality === 'high' && !away;
  return (
    <>
      {mirror && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, ZC]}>
          <planeGeometry args={[W * 2, DEPTH]} />
          <MeshReflectorMaterial
            ref={matchMainPicture}
            map={tex.map}
            normalMap={tex.relief}
            normalScale={FLOOR_NORMAL_SCALE}
            color="#4a4558"
            envMap={env ?? undefined}
            envMapIntensity={0.18}
            roughness={0.24}
            metalness={0.1}
            resolution={512}
            blur={[150, 45]}
            mixBlur={0.9}
            mixStrength={2.6}
            mirror={0.3}
            depthScale={0.5}
            minDepthThreshold={0.6}
            maxDepthThreshold={1.2}
          />
        </mesh>
      )}
      {/* always here, just hidden, so switching to it needs no preparing */}
      <mesh visible={!mirror} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, ZC]}>
        <planeGeometry args={[W * 2, DEPTH]} />
        {/* only seen through the glass: no relief, so it is the same kind as all the other lacquer */}
        <meshPhysicalMaterial
          map={tex.map}
          color="#34303c"
          envMap={env ?? undefined}
          envMapIntensity={0.18}
          roughness={0.4}
          clearcoat={1}
          clearcoatRoughness={0.14}
        />
      </mesh>
    </>
  );
}

function buildCoffers(): THREE.InstancedMesh {
  const spacing = 0.6;
  const x0 = -W + SOFFIT;
  const x1 = W - SOFFIT;
  const depth = 0.34;
  const thick = 0.07;
  const along: THREE.Matrix4[] = [];
  const down: THREE.Matrix4[] = [];
  for (let x = x0; x <= x1 + 1e-6; x += spacing) {
    down.push(new THREE.Matrix4().compose(new THREE.Vector3(x, H - depth / 2, ZC), new THREE.Quaternion(), new THREE.Vector3(thick, depth, DEPTH)));
  }
  for (let z = Z0; z <= Z1 + 1e-6; z += spacing) {
    along.push(new THREE.Matrix4().compose(new THREE.Vector3(0, H - depth / 2, z), new THREE.Quaternion(), new THREE.Vector3(x1 - x0, depth, thick)));
  }
  // nearest to the door first, so the beams behind them are not worked out for nothing
  along.reverse();
  along.push(...down);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#2a2436', metalness: 0.65, roughness: 0.32 }),
    along.length,
  );
  along.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function buildDownlights(): THREE.InstancedMesh {
  const spots: THREE.Matrix4[] = [];
  for (let x = -6; x <= 6; x += 3) {
    for (let z = -6; z <= Z1 - 1.5; z += 3) {
      spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x + 0.3, H - 0.36, z + 0.3), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)));
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.07, 16), neon(new THREE.Color('#fff1e0'), 4), spots.length);
  spots.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Pools of warm light on the floor under each ceiling downlight, like a real
 * club. Drawn as soft glowing patches (added light, no real lamps), so they
 * cost almost nothing; on the stage they sit on the stage top.
 */
function LightPools() {
  const mesh = useMemo(() => {
    const [c, ctx] = canvasFor(128);
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,214,170,1)');
      g.addColorStop(0.35, 'rgba(255,190,140,0.55)');
      g.addColorStop(0.7, 'rgba(255,170,120,0.15)');
      g.addColorStop(1, 'rgba(255,160,110,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6), mat, DOWNLIGHT_SPOTS.length);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    DOWNLIGHT_SPOTS.forEach(([x, z], i) => {
      m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, floorHeightAt(x, z) + 0.006, z), q, new THREE.Vector3(1, 1, 1)));
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.renderOrder = 3;
    m.userData.noBake = true;
    return m;
  }, []);
  useEffect(() => () => {
    mesh.geometry.dispose();
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
  }, [mesh]);
  return <primitive object={mesh} />;
}

/**
 * Light washing up the walls from little lamps in the floor, so the far ends
 * of the room have depth instead of ending in black. Painted light, like the
 * pools under the ceiling lamps: one draw for all of them.
 */
const WASHES: ReadonlyArray<{ x: number; z: number; r: number; pink?: boolean; k: number }> = [
  // the front wall, either side of the door
  ...[-10.6, -8.2, -5.8, -3.4].map((x, i) => ({ x, z: Z1 - 0.03, r: Math.PI, pink: i % 2 === 1, k: 1 })),
  ...[7.4, 9.8].map((x, i) => ({ x, z: Z1 - 0.03, r: Math.PI, pink: i % 2 === 0, k: 1 })),
  // the dart wall
  ...[DART_PANEL.z0 + 0.5, DART_PANEL.z1 - 0.5].map((z, i) => ({ x: DART_WALL_X - 0.012, z, r: -Math.PI / 2, pink: i % 2 === 1, k: 0.55 })),
  // beside the big screen
  ...[-1, 1].map((s) => ({ x: s * 11.2, z: Z0 + 0.03, r: 0, k: 0.8 })),
];

function WallWash() {
  const mesh = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(128, 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
        // a narrow start that opens as it climbs, brightest near the lamp
        const up = 1 - (y + 0.5) / 256; const across = (x + 0.5) / 64 - 1;
        const open = 0.16 + 0.84 * Math.pow(up, 0.62);
        const side = Math.max(0, 1 - Math.pow(Math.abs(across) / open, 2));
        const fall = Math.pow(1 - up, 1.7) * (1 - Math.exp(-up * 26));
        const slat = 0.72 + 0.28 * Math.abs(Math.sin((x / 128) * Math.PI * 11));
        const v = Math.round(255 * Math.min(1, side * side * fall * slat));
        img.data.set([v, v, v, 255], (y * 128 + x) * 4);
      }
      ctx.putImageData(img, 0, 0);
    }
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.9, 4.1), mat, WASHES.length);
    WASHES.forEach((w, i) => {
      m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(w.x, 2.07, w.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, w.r, 0)), new THREE.Vector3(1, 1, 1)));
      m.setColorAt(i, new THREE.Color(w.pink ? '#ff4d9e' : '#9468ff').multiplyScalar(0.36 * w.k));
    });
    m.computeBoundingSphere();
    m.userData.noBake = true;
    return m;
  }, []);
  useEffect(() => () => {
    mesh.geometry.dispose();
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
  }, [mesh]);
  return <primitive object={mesh} />;
}

function canvasFor(size: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')];
}

function Ceiling() {
  const coffers = useMemo(() => buildCoffers(), []);
  const downlights = useMemo(() => buildDownlights(), []);
  useEffect(() => () => {
    for (const m of [coffers, downlights]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }, [coffers, downlights]);
  return (
    <group>
      <mesh position={[0, H, ZC]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[W * 2, DEPTH]} />
        <meshStandardMaterial color="#0c0a12" roughness={0.9} />
      </mesh>
      <primitive object={coffers} />
      <primitive object={downlights} />
    </group>
  );
}

function SideWalls() {
  const mats = useMemo(() => ({
    // Lambert, so the big screen light does not flare across the glass.
    glass: new THREE.MeshLambertMaterial({ color: '#7f9fe0', transparent: true, opacity: 0.12, depthWrite: false }),
    frame: new THREE.MeshStandardMaterial({ color: '#15131c', metalness: 0.7, roughness: 0.3 }),
    soffit: new THREE.MeshStandardMaterial({ color: '#1a1622', roughness: 0.7 }),
    pink: neon(PINK, 3.4),
    pinkSoft: neon(PINK, 1.6),
    cyan: neon(CYAN, 2.4),
    // the garden side: a soft amber line that suits the terrace
    warm: neon(new THREE.Color('#ffb566'), 1.1),
  }), []);
  const views = useMemo(() => [neighbourRoomTexture(7), neighbourRoomTexture(19)], []);
  useEffect(() => () => { disposeAll(Object.values(mats)); disposeAll(views); }, [mats, views]);

  return (
    <group>
      {[-1, 1].map((side, si) => {
        const x = side * W;
        // The left wall has the back bar where the glass would be.
        const glassRuns = side < 0
          ? [[Z0, BAR.z0 - 0.6], [BAR.z1 + 0.6, Z1]]
          : [[Z0, GARDEN_DOOR.z0], [GARDEN_DOOR.z1, DART_PANEL.z0], [DART_PANEL.z1, Z1]];
        return (
          <group key={side}>
            {/* left: the room next door, seen through the glass. Right: the real terrace (Garden.tsx) */}
            {side < 0 && (
              <>
                <mesh position={[side * (W + 3), GLASS_TOP / 2, ZC]} rotation={[0, -side * Math.PI / 2, 0]}>
                  <planeGeometry args={[DEPTH, GLASS_TOP]} />
                  <meshBasicMaterial map={views[si]} toneMapped={false} />
                </mesh>
                <mesh position={[side * (W + 1.5), 0, ZC]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[3, DEPTH]} />
                  <meshLambertMaterial color="#120c1a" map={plainMap()} />
                </mesh>
                {[-1, 1].map((end) => (
                  <mesh key={end} position={[side * (W + 1.5), GLASS_TOP / 2, end > 0 ? Z1 : Z0]} rotation={[0, end > 0 ? Math.PI : 0, 0]}>
                    <planeGeometry args={[3, GLASS_TOP]} />
                    <meshBasicMaterial color="#0d0918" />
                  </mesh>
                ))}
                <mesh position={[side * (W + 1.5), GLASS_TOP, ZC]} rotation={[Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[3, DEPTH]} />
                  <meshStandardMaterial color="#0a0810" />
                </mesh>
              </>
            )}
            {glassRuns.map(([z0, z1], k) => (
              <group key={k}>
                <mesh position={[x, GLASS_TOP / 2, (z0 + z1) / 2]} rotation={[0, side * Math.PI / 2, 0]} material={mats.glass}>
                  <planeGeometry args={[z1 - z0, GLASS_TOP]} />
                </mesh>
                {/* mullions */}
                {Array.from({ length: Math.floor((z1 - z0) / 2.2) + 1 }, (_, m) => z0 + m * 2.2).map((z) => (
                  <mesh key={z} position={[x - side * 0.03, GLASS_TOP / 2, z]} material={mats.frame}>
                    <boxGeometry args={[0.06, GLASS_TOP, 0.05]} />
                  </mesh>
                ))}
              </group>
            ))}
            {/* soffit (dropped ceiling) over the sides, with a neon edge */}
            <mesh position={[side * (W - SOFFIT / 2), (GLASS_TOP + H) / 2, ZC]} material={mats.soffit}>
              <boxGeometry args={[SOFFIT, H - GLASS_TOP, DEPTH]} />
            </mesh>
            <mesh position={[side * (W - SOFFIT), GLASS_TOP + 0.03, ZC]} material={mats.pink}>
              <boxGeometry args={[0.06, 0.06, DEPTH]} />
            </mesh>
            <mesh position={[side * (W - SOFFIT + 0.4), GLASS_TOP - 0.005, ZC]} rotation={[Math.PI / 2, 0, 0]} material={mats.pinkSoft}>
              <planeGeometry args={[0.04, DEPTH]} />
            </mesh>
            {/* floor line glow along the glass */}
            {(side < 0 ? [[Z0, Z1]] : [[Z0, GARDEN_DOOR.z0], [GARDEN_DOOR.z1, Z1]]).map(([z0, z1]) => (
              <mesh key={z0} position={[x - side * 0.08, 0.02, (z0 + z1) / 2]} material={side < 0 ? mats.pink : mats.warm}>
                <boxGeometry args={[0.04, 0.03, z1 - z0]} />
              </mesh>
            ))}
          </group>
        );
      })}
      <GardenDoorway frame={mats.frame} glass={mats.glass} />
      {/* pillars with a thin vertical light */}
      {PILLARS.map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]}>
          <mesh position={[0, GLASS_TOP / 2, 0]} material={mats.frame}>
            <boxGeometry args={[0.7, GLASS_TOP, 0.7]} />
          </mesh>
          <mesh position={[-Math.sign(p.x) * 0.36, GLASS_TOP / 2, 0]} material={mats.cyan}>
            <boxGeometry args={[0.02, GLASS_TOP - 0.4, 0.05]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** The open doorway to the terrace: a dark frame with a warm line of light, and glass doors slid back. */
function GardenDoorway({ frame, glass }: { frame: THREE.Material; glass: THREE.Material }) {
  const warm = useMemo(() => neon(new THREE.Color('#ffb566'), 2.2), []);
  useEffect(() => () => warm.dispose(), [warm]);
  const { x, z0, z1, height } = GARDEN_DOOR;
  const w = z1 - z0;
  return (
    <group position={[x, 0, (z0 + z1) / 2]}>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[0, height / 2, s * (w / 2 + 0.05)]} material={frame}>
            <boxGeometry args={[0.24, height, 0.1]} />
          </mesh>
          <mesh position={[0, height / 2, s * (w / 2 - 0.006)]} material={warm}>
            <boxGeometry args={[0.03, height - 0.02, 0.012]} />
          </mesh>
          {/* the sliding panel, parked behind the fixed glass */}
          <mesh position={[0.07, height / 2, s * (w / 2 + 0.62)]} material={frame}>
            <boxGeometry args={[0.04, height, 0.05]} />
          </mesh>
          <mesh position={[0.09, 1.05, s * (w / 2 + 0.14)]} material={warm}>
            <boxGeometry args={[0.02, 0.4, 0.015]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, height + 0.05, 0]} material={frame}>
        <boxGeometry args={[0.24, 0.1, w + 0.2]} />
      </mesh>
      <mesh position={[0, height - 0.006, 0]} material={warm}>
        <boxGeometry args={[0.03, 0.012, w]} />
      </mesh>
      <mesh position={[0, (height + 0.1 + GLASS_TOP) / 2, 0]} rotation={[0, Math.PI / 2, 0]} material={glass}>
        <planeGeometry args={[w, GLASS_TOP - height - 0.1]} />
      </mesh>
      {/* threshold */}
      <mesh position={[0.06, 0.004, 0]} material={frame}>
        <boxGeometry args={[0.3, 0.012, w]} />
      </mesh>
    </group>
  );
}

function EndWalls() {
  const slats = useMemo(() => slatTexture(), []);
  const welcome = useMemo(() => welcomeScreenTexture(), []);
  const mats = useMemo(() => ({
    // Lambert: the screen's area light would otherwise flare on the wall it hangs on.
    wall: new THREE.MeshLambertMaterial({ map: slats, color: '#ffffff' }),
    door: new THREE.MeshLambertMaterial({ color: '#7fa8ff', transparent: true, opacity: 0.2 }),
    cyan: neon(CYAN, 2.6),
  }), [slats]);
  useEffect(() => () => { slats.dispose(); welcome.dispose(); disposeAll(Object.values(mats)); }, [slats, welcome, mats]);
  const doorW = 3;
  const doorH = 2.8;
  const sideW = (W * 2 - doorW) / 2;
  return (
    <group>
      {/* back wall around the screen */}
      <mesh position={[0, H / 2, Z0]} material={mats.wall}>
        <planeGeometry args={[W * 2, H]} />
      </mesh>
      {/* front wall with the doorway */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (doorW / 2 + sideW / 2), H / 2, Z1]} rotation={[0, Math.PI, 0]} material={mats.wall}>
          <planeGeometry args={[sideW, H]} />
        </mesh>
      ))}
      <mesh position={[0, (doorH + H) / 2, Z1]} rotation={[0, Math.PI, 0]} material={mats.wall}>
        <planeGeometry args={[doorW, H - doorH]} />
      </mesh>
      <mesh position={[0, doorH / 2, Z1 - 0.02]} rotation={[0, Math.PI, 0]} material={mats.door}>
        <planeGeometry args={[doorW, doorH]} />
      </mesh>
      {/* the dark outside the front door, wide enough that no evening sky shows past it from the side */}
      <mesh position={[0, doorH / 2, Z1 + 1.5]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[doorW + 24, doorH + 10]} />
        <meshBasicMaterial color="#1a0f2e" />
      </mesh>
      <mesh position={[0, doorH + 0.04, Z1 - 0.04]} material={mats.cyan}>
        <boxGeometry args={[doorW + 0.1, 0.05, 0.04]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`j${s}`} position={[s * (doorW / 2 + 0.03), doorH / 2, Z1 - 0.04]} material={mats.cyan}>
          <boxGeometry args={[0.05, doorH, 0.04]} />
        </mesh>
      ))}
      {/* welcome screen on the front wall, right of the door */}
      <group position={[4.6, 2.5, Z1 - 0.1]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 0, -0.04]}>
          <boxGeometry args={[3.3, 1.95, 0.06]} />
          <meshStandardMaterial color="#0b0b10" metalness={0.6} roughness={0.3} />
        </mesh>
        <mesh>
          <planeGeometry args={[3.2, 1.8]} />
          <meshBasicMaterial map={welcome} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Stage and DJ booth

function Stage() {
  const mats = useMemo(() => ({
    top: new THREE.MeshPhysicalMaterial({ color: '#1b1924', roughness: 0.25, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
    side: new THREE.MeshStandardMaterial({ color: '#121018', roughness: 0.6 }),
    pink: neon(PINK, 3.6),
  }), []);
  useEffect(() => () => disposeAll(Object.values(mats)), [mats]);
  const w = STAGE.x1 - STAGE.x0;
  const d = STAGE.z1 - STAGE.z0;
  const steps = [
    { z: STAGE.z1 + STEP_DEPTH / 2, h: (STAGE.height * 2) / 3 },
    { z: STAGE.z1 + STEP_DEPTH * 1.5, h: STAGE.height / 3 },
  ];
  return (
    <group>
      <mesh position={[0, STAGE.height / 2, (STAGE.z0 + STAGE.z1) / 2]} material={mats.side}>
        <boxGeometry args={[w, STAGE.height, d]} />
      </mesh>
      <mesh position={[0, STAGE.height + 0.002, (STAGE.z0 + STAGE.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={mats.top}>
        <planeGeometry args={[w, d]} />
      </mesh>
      {steps.map((s, i) => (
        <group key={i}>
          <mesh position={[0, s.h / 2, s.z]} material={mats.side}>
            <boxGeometry args={[w, s.h, STEP_DEPTH]} />
          </mesh>
          <mesh position={[0, s.h + 0.002, s.z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.top}>
            <planeGeometry args={[w, STEP_DEPTH]} />
          </mesh>
          {/* glowing strip under each step's lip */}
          <mesh position={[0, 0.03, s.z + STEP_DEPTH / 2 + 0.01]} material={mats.pink}>
            <boxGeometry args={[w, 0.03, 0.02]} />
          </mesh>
        </group>
      ))}
      {/* stage sides glow along the floor */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 + 0.01), 0.03, (STAGE.z0 + STAGE.z1) / 2]} material={mats.pink}>
          <boxGeometry args={[0.02, 0.03, d]} />
        </mesh>
      ))}
    </group>
  );
}

/** The equaliser on the front of the DJ booth: bars that bounce to the beat. */
class Equaliser {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly count: number;
  private readonly width: number;
  constructor(count: number, width: number) {
    this.count = count;
    this.width = width;
    this.bands = new Float32Array(count);
    this.shown = new Float32Array(count);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), neon(CYAN, 2.2), count);
    const step = width / count;
    for (let i = 0; i < count; i++) {
      this.m.makeScale(step * 0.6, 0.1, 1).setPosition(-width / 2 + step * (i + 0.5), 0, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.frustumCulled = false;
  }
  private readonly bands: Float32Array;
  private readonly shown: Float32Array;

  update(t: number) {
    const beat = pulseAt(t);
    const step = this.width / this.count;
    // Real levels from the music when it plays; otherwise a made up dance.
    const live = music.player?.bands(this.bands) ?? false;
    for (let i = 0; i < this.count; i++) {
      const f = i / this.count;
      let target: number;
      if (live) {
        target = 0.05 + 0.6 * this.bands[i];
      } else {
        const wave = 0.5 + 0.5 * Math.sin(t * (3 + f * 7) + i * 1.7) * Math.sin(t * 1.3 + f * 4);
        target = 0.06 + 0.5 * wave * (0.5 + 0.5 * beat) * (1 - Math.abs(f - 0.35));
      }
      // Rise fast, fall slowly, like a real meter.
      const prev = this.shown[i];
      this.shown[i] = target > prev ? target : prev + (target - prev) * 0.15;
      const h = this.shown[i];
      this.m.makeScale(step * 0.6, h, 1).setPosition(-this.width / 2 + step * (i + 0.5), h / 2 - 0.3, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function spin(obj: THREE.Object3D | null, amount: number) {
  if (obj) obj.rotation.y -= amount;
}

/** Keeps something that moves out of the joined shapes (see Still.tsx). */
const LIVE = { live: true };

function DjBooth() {
  const eq = useMemo(() => new Equaliser(28, DJ_BOOTH.w - 0.4), []);
  const screen = useMemo(() => djScreenTexture(), []);
  useEffect(() => () => screen.dispose(), [screen]);
  const mats = useMemo(() => ({
    body: new THREE.MeshPhysicalMaterial({ color: '#141219', roughness: 0.2, metalness: 0.4, clearcoat: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#0a0a12', roughness: 0.05, metalness: 0.2, clearcoat: 1 }),
    deck: new THREE.MeshStandardMaterial({ color: '#2a2a33', roughness: 0.4, metalness: 0.6 }),
    vinyl: new THREE.MeshStandardMaterial({ color: '#08080a', roughness: 0.25, metalness: 0.2 }),
    pink: neon(PINK, 3.4),
    cyan: neon(CYAN, 3),
    laptop: new THREE.MeshBasicMaterial({ map: screen, color: new THREE.Color(1.1, 1.1, 1.1), toneMapped: false }),
    chrome: new THREE.MeshStandardMaterial({ color: '#c9d1da', roughness: 0.18, metalness: 1 }),
  }), [screen]);
  useEffect(() => () => { eq.dispose(); disposeAll(Object.values(mats)); }, [eq, mats]);
  const left = useRef<THREE.Mesh>(null);
  const right = useRef<THREE.Mesh>(null);
  useFrame(({ clock }, dt) => {
    eq.update(clock.elapsedTime);
    spin(left.current, dt * 3.5);
    spin(right.current, dt * 3.5);
  });
  const top = STAGE.height + DJ_BOOTH.h;
  return (
    <group position={[DJ_BOOTH.x, 0, DJ_BOOTH.z]}>
      <RoundedBox args={[DJ_BOOTH.w, DJ_BOOTH.h, DJ_BOOTH.d]} radius={0.05} smoothness={3} position={[0, STAGE.height + DJ_BOOTH.h / 2, 0]} material={mats.body} />
      {/* front glass with the equaliser behind it */}
      <mesh position={[0, STAGE.height + DJ_BOOTH.h / 2, DJ_BOOTH.d / 2 + 0.005]} material={mats.glass}>
        <planeGeometry args={[DJ_BOOTH.w - 0.2, DJ_BOOTH.h - 0.2]} />
      </mesh>
      <group position={[0, STAGE.height + DJ_BOOTH.h / 2, DJ_BOOTH.d / 2 + 0.012]}>
        <primitive object={eq.mesh} />
      </group>
      <mesh position={[0, top + 0.01, DJ_BOOTH.d / 2 - 0.01]} material={mats.pink}>
        <boxGeometry args={[DJ_BOOTH.w, 0.02, 0.02]} />
      </mesh>
      <mesh position={[0, STAGE.height + 0.02, DJ_BOOTH.d / 2 + 0.01]} material={mats.pink}>
        <boxGeometry args={[DJ_BOOTH.w, 0.02, 0.02]} />
      </mesh>
      {/* turntables, mixer and laptop, at real sizes, on the DJ's side of the booth */}
      {[-1, 1].map((sx, i) => (
        <group key={sx} position={[sx * DJ_GEAR.deckX, top, DJ_GEAR.z]}>
          <RoundedBox args={[DJ_GEAR.deck.w, DJ_GEAR.deck.h, DJ_GEAR.deck.d]} radius={0.012} smoothness={2} position={[0, DJ_GEAR.deck.h / 2, 0]} material={mats.deck} />
          <mesh ref={i === 0 ? left : right} userData={LIVE} position={[-0.04, DJ_GEAR.deck.h + DJ_GEAR.platterH / 2, 0]} material={mats.vinyl}>
            <cylinderGeometry args={[DJ_GEAR.platterR, DJ_GEAR.platterR, DJ_GEAR.platterH, 48]} />
          </mesh>
          <mesh position={[-0.04, DJ_GEAR.deck.h + DJ_GEAR.platterH + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]} material={i === 0 ? mats.pink : mats.cyan}>
            <ringGeometry args={[0.045, 0.05, 32]} />
          </mesh>
          <mesh position={[-0.04, DJ_GEAR.deck.h + DJ_GEAR.platterH + 0.002, 0]} material={i === 0 ? mats.pink : mats.cyan}>
            <cylinderGeometry args={[0.035, 0.035, 0.004, 24]} />
          </mesh>
          {/* tone arm and pitch fader */}
          <mesh position={[0.17, DJ_GEAR.deck.h + 0.03, -0.02]} rotation={[0, 0.5, Math.PI / 2]} material={mats.chrome}>
            <cylinderGeometry args={[0.004, 0.004, 0.2, 8]} />
          </mesh>
          <mesh position={[0.19, DJ_GEAR.deck.h + 0.003, 0.07]} material={mats.cyan}>
            <boxGeometry args={[0.015, 0.004, 0.09]} />
          </mesh>
        </group>
      ))}
      <RoundedBox args={[DJ_GEAR.mixer.w, DJ_GEAR.mixer.h, DJ_GEAR.mixer.d]} radius={0.012} smoothness={2} position={[0, top + DJ_GEAR.mixer.h / 2, DJ_GEAR.z]} material={mats.deck} />
      {[-0.1, -0.035, 0.035, 0.1].map((x) => (
        <group key={x}>
          <mesh position={[x, top + DJ_GEAR.mixer.h + 0.003, DJ_GEAR.z + 0.06]} material={mats.cyan}>
            <boxGeometry args={[0.012, 0.006, 0.1]} />
          </mesh>
          {[-0.1, -0.05].map((dz) => (
            <mesh key={dz} position={[x, top + DJ_GEAR.mixer.h + 0.008, DJ_GEAR.z + dz]} material={mats.chrome}>
              <cylinderGeometry args={[0.011, 0.011, 0.016, 14]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* laptop on a stand to the right of the decks, screen facing the DJ */}
      <group position={[0.98, top, DJ_GEAR.z]}>
        <mesh position={[0, 0.09, 0]} material={mats.chrome}>
          <boxGeometry args={[0.24, 0.18, 0.02]} />
        </mesh>
        <mesh position={[0, 0.185, 0.01]} rotation={[-0.35, 0, 0]} material={mats.deck}>
          <boxGeometry args={[0.33, 0.012, 0.23]} />
        </mesh>
        <group position={[0, 0.19, -0.1]} rotation={[-0.3, Math.PI, 0]}>
          <mesh position={[0, 0.11, 0]} material={mats.deck}>
            <boxGeometry args={[0.33, 0.22, 0.008]} />
          </mesh>
          <mesh position={[0, 0.11, -0.005]} rotation={[0, Math.PI, 0]} material={mats.laptop}>
            <planeGeometry args={[0.31, 0.19]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Bar

function buildBottles(): THREE.InstancedMesh {
  const rand = seededRandom(303);
  const profile = [
    new THREE.Vector2(0, 0), new THREE.Vector2(0.045, 0), new THREE.Vector2(0.048, 0.02),
    new THREE.Vector2(0.048, 0.17), new THREE.Vector2(0.03, 0.21), new THREE.Vector2(0.014, 0.24),
    new THREE.Vector2(0.014, 0.3), new THREE.Vector2(0, 0.3),
  ];
  const colors = ['#2f7d4a', '#7a3b1e', '#d9c27a', '#3b5fa8', '#a8323e', '#e8e4da', '#5a2a6e', '#ff9ad0'];
  const items: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
  for (const y of [1.36, 1.86, 2.36, 2.86]) {
    let z = BAR.z0 - 0.2;
    while (z < BAR.z1 + 0.2) {
      const s = 0.85 + rand() * 0.45;
      items.push({
        m: new THREE.Matrix4().compose(new THREE.Vector3(-W + 0.22 + (rand() - 0.5) * 0.06, y, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)),
        c: new THREE.Color(colors[Math.floor(rand() * colors.length)]),
      });
      z += 0.13 + rand() * 0.07;
    }
  }
  const mesh = new THREE.InstancedMesh(
    new THREE.LatheGeometry(profile, 12),
    new THREE.MeshPhysicalMaterial({ roughness: 0.08, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9 }),
    items.length,
  );
  items.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.c); });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Heights of the glass shelves on the back bar. */
const BAR_SHELVES = [1.33, 1.83, 2.33, 2.83];

function Bar() {
  const bottles = useMemo(() => buildBottles(), []);
  const sign = useMemo(() => signTexture('BAR', '#ff3ea5'), []);
  const tex = useMemo(() => ({
    front: barFrontTextures(BAR.z1 - BAR.z0),
    marble: marbleTexture(1, Math.round((BAR.z1 - BAR.z0) / 1.1)),
    back: backBarTexture(BAR_SHELVES, 1, 2.4),
  }), []);
  const mats = useMemo(() => ({
    body: new THREE.MeshPhysicalMaterial({ color: '#16131d', roughness: 0.35, metalness: 0.3 }),
    front: new THREE.MeshPhysicalMaterial({
      map: tex.front.map, emissiveMap: tex.front.glow, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.5,
      roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2,
    }),
    top: new THREE.MeshPhysicalMaterial({ map: tex.marble, color: '#ffffff', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 }),
    back: new THREE.MeshBasicMaterial({ map: tex.back, color: new THREE.Color(1.25, 1.25, 1.25), toneMapped: false }),
    shelf: new THREE.MeshPhysicalMaterial({ color: '#cfd8ff', roughness: 0.05, transparent: true, opacity: 0.5 }),
    pink: neon(PINK, 3.6),
    cyan: neon(CYAN, 2.6),
    chrome: new THREE.MeshStandardMaterial({ color: '#d8d8e0', metalness: 1, roughness: 0.15 }),
    cushion: new THREE.MeshPhysicalMaterial({ color: '#2b2633', roughness: 0.6, sheen: 0.6, sheenColor: new THREE.Color('#ff6fb5') }),
  }), [tex]);
  useEffect(() => () => {
    bottles.geometry.dispose();
    (bottles.material as THREE.Material).dispose();
    sign.texture.dispose();
    disposeAll([tex.front.map, tex.front.glow, tex.marble, tex.back]);
    disposeAll(Object.values(mats));
  }, [bottles, sign, mats, tex]);

  const len = BAR.z1 - BAR.z0;
  const cz = (BAR.z0 + BAR.z1) / 2;
  const cx = (BAR.x0 + BAR.x1) / 2;
  const backLen = len + 1.2;
  return (
    <group>
      {/* counter */}
      <mesh position={[cx, BAR.height / 2, cz]} material={mats.body}>
        <boxGeometry args={[BAR.x1 - BAR.x0, BAR.height, len]} />
      </mesh>
      <mesh position={[BAR.x1 + 0.003, BAR.height / 2, cz]} rotation={[0, Math.PI / 2, 0]} material={mats.front}>
        <planeGeometry args={[len, BAR.height - 0.12]} />
      </mesh>
      <mesh position={[cx + 0.05, BAR.height + 0.03, cz]} material={mats.top}>
        <boxGeometry args={[BAR.x1 - BAR.x0 + 0.25, 0.06, len + 0.1]} />
      </mesh>
      <mesh position={[BAR.x1 + 0.17, BAR.height - 0.01, cz]} material={mats.cyan}>
        <boxGeometry args={[0.02, 0.02, len]} />
      </mesh>
      <mesh position={[BAR.x1 + 0.02, 0.04, cz]} material={mats.pink}>
        <boxGeometry args={[0.03, 0.03, len]} />
      </mesh>
      {/* cabinets closing the ends */}
      {[BAR.z0 - 0.2, BAR.z1 + 0.2].map((z) => (
        <mesh key={z} position={[(-W + BAR.x1) / 2, BAR.height / 2, z]} material={mats.body}>
          <boxGeometry args={[W + BAR.x1, BAR.height, 0.4]} />
        </mesh>
      ))}
      {/* back bar: a glowing wall with glass shelves of bottles */}
      <mesh position={[-W + 0.02, 2.2, cz]} rotation={[0, Math.PI / 2, 0]} material={mats.back}>
        <planeGeometry args={[backLen, 2.4]} />
      </mesh>
      <mesh position={[-W + 0.01, GLASS_TOP / 2, cz]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[backLen + 0.4, GLASS_TOP]} />
        <meshStandardMaterial color="#110e16" />
      </mesh>
      {BAR_SHELVES.map((y) => (
        <mesh key={y} position={[-W + 0.22, y - 0.015, cz]} material={mats.shelf}>
          <boxGeometry args={[0.36, 0.03, backLen - 0.2]} />
        </mesh>
      ))}
      <primitive object={bottles} />
      <mesh position={[-W + 0.06, 3.55, cz]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[sign.aspect * 0.7, 0.7]} />
        <meshBasicMaterial map={sign.texture} transparent toneMapped={false} depthWrite={false} />
      </mesh>
      {/* stools */}
      {BAR_STOOLS.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]}>
          <mesh position={[0, 0.01, 0]} material={mats.chrome}>
            <cylinderGeometry args={[0.22, 0.24, 0.02, 20]} />
          </mesh>
          <mesh position={[0, 0.38, 0]} material={mats.chrome}>
            <cylinderGeometry args={[0.025, 0.025, 0.74, 10]} />
          </mesh>
          <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
            <torusGeometry args={[0.16, 0.012, 6, 20]} />
          </mesh>
          <mesh position={[0, 0.77, 0]} material={mats.cushion}>
            <cylinderGeometry args={[0.2, 0.18, 0.07, 22]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Seating and plants

function LeafCluster({ leaf, seed, count, centre, spread, size }: {
  leaf: THREE.Texture; seed: number; count: number;
  centre: [number, number, number]; spread: [number, number, number]; size: number;
}) {
  const [cx, cy, cz] = centre;
  const [sx, sy, sz] = spread;
  const mesh = useMemo(() => {
    const rand = seededRandom(seed);
    const m = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7, color: '#3f7a4a' }),
      count,
    );
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand());
      m.setMatrixAt(i, new THREE.Matrix4().compose(
        new THREE.Vector3(cx + Math.cos(a) * sx * r, cy + rand() * sy, cz + Math.sin(a) * sz * r),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5 - rand() * 0.9, rand() * 6.28, (rand() - 0.5) * 0.8)),
        new THREE.Vector3(size, size, size).multiplyScalar(0.7 + rand() * 0.6),
      ));
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    return m;
  }, [leaf, seed, count, cx, cy, cz, sx, sy, sz, size]);
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }, [mesh]);
  return <primitive object={mesh} />;
}

function Seating() {
  const leaf = useMemo(() => leafTexture(), []);
  // Velvet: a soft sheen at grazing angles and a fine woven bump.
  const weave = useMemo(() => {
    const w = weaveTexture(6);
    return { w, bump: reliefFrom(w, 1.2) };
  }, []);
  const mats = useMemo(() => ({
    sofa: new THREE.MeshPhysicalMaterial({ color: '#3a1d2e', roughness: 0.82, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ff8fc4'), normalMap: weave.bump, normalScale: new THREE.Vector2(0.35, 0.35) }),
    sofaFrame: new THREE.MeshPhysicalMaterial({ color: '#21121b', roughness: 0.85, sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ff8fc4'), normalMap: weave.bump, normalScale: new THREE.Vector2(0.35, 0.35) }),
    pouf: new THREE.MeshPhysicalMaterial({ color: '#17414a', roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color('#8ff0ff'), normalMap: weave.bump, normalScale: new THREE.Vector2(0.35, 0.35) }),
    bench: new THREE.MeshPhysicalMaterial({ color: '#2b2740', roughness: 0.8, sheen: 0.9, sheenRoughness: 0.45, sheenColor: new THREE.Color('#8fd8ff'), normalMap: weave.bump, normalScale: new THREE.Vector2(0.35, 0.35) }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d0d6de', metalness: 1, roughness: 0.15 }),
    table: new THREE.MeshPhysicalMaterial({ color: '#0b0b10', roughness: 0.05, metalness: 0.3, clearcoat: 1 }),
    planter: new THREE.MeshStandardMaterial({ color: '#25222b', roughness: 0.85 }),
    soil: new THREE.MeshStandardMaterial({ color: '#130e0b', roughness: 1 }),
    glow: neon(PINK, 2.2),
    candle: neon(new THREE.Color('#ffb15e'), 3),
  }), [weave]);
  useEffect(() => () => { leaf.dispose(); weave.w.dispose(); weave.bump.dispose(); disposeAll(Object.values(mats)); }, [leaf, mats, weave]);

  // A velvet cube on a recessed chrome plinth, so it floats a little off the floor.
  const pouf = (key: string, x: number, z: number, y = 0) => (
    <group key={key} position={[x, y, z]}>
      <mesh position={[0, 0.02, 0]} material={mats.chrome}>
        <boxGeometry args={[POUF_SIZE - 0.14, 0.04, POUF_SIZE - 0.14]} />
      </mesh>
      <RoundedBox args={[POUF_SIZE, 0.41, POUF_SIZE]} radius={0.1} smoothness={4} position={[0, 0.245, 0]} material={mats.pouf} />
    </group>
  );
  const table = (key: string, b: Box) => (
    <group key={key} position={[b.x, 0, b.z]}>
      <RoundedBox args={[b.w, b.h, b.d]} radius={0.04} smoothness={2} position={[0, b.h / 2, 0]} material={mats.table} />
      <mesh position={[0, b.h + 0.06, 0]} material={mats.candle}>
        <cylinderGeometry args={[0.035, 0.035, 0.1, 12]} />
      </mesh>
    </group>
  );

  return (
    <group>
      {LOUNGES.map((l, i) => (
        <group key={i}>
          <group position={[l.sofa.x, 0, l.sofa.z]} rotation={[0, l.sofa.r, 0]}>
            {/* a real sofa: plinth, frame, arms, three seat and three back cushions; seat top at 0.46 m */}
            <RoundedBox args={[SOFA_SIZE.w, 0.2, SOFA_SIZE.d]} radius={0.05} smoothness={3} position={[0, 0.14, 0]} material={mats.sofaFrame} />
            <RoundedBox args={[SOFA_SIZE.w, 0.62, 0.22]} radius={0.07} smoothness={3} position={[0, 0.55, -SOFA_SIZE.d / 2 + 0.11]} material={mats.sofaFrame} />
            {[-1, 1].map((s) => (
              <RoundedBox key={s} args={[0.2, 0.42, SOFA_SIZE.d]} radius={0.07} smoothness={3} position={[s * (SOFA_SIZE.w / 2 - 0.1), 0.45, 0]} material={mats.sofaFrame} />
            ))}
            {[-1, 0, 1].map((k) => (
              <group key={k}>
                <RoundedBox args={[(SOFA_SIZE.w - 0.4) / 3 - 0.015, 0.22, SOFA_SIZE.d - 0.23]} radius={0.07} smoothness={4} position={[k * (SOFA_SIZE.w - 0.4) / 3, 0.35, 0.115]} material={mats.sofa} />
                <RoundedBox args={[(SOFA_SIZE.w - 0.4) / 3 - 0.03, 0.4, 0.15]} radius={0.07} smoothness={4} position={[k * (SOFA_SIZE.w - 0.4) / 3, 0.67, -SOFA_SIZE.d / 2 + 0.29]} rotation={[-0.14, 0, 0]} material={mats.sofa} />
              </group>
            ))}
            <mesh position={[0, 0.03, SOFA_SIZE.d / 2 - 0.04]} material={mats.glow}>
              <boxGeometry args={[SOFA_SIZE.w - 0.2, 0.02, 0.02]} />
            </mesh>
          </group>
          {table(`t${i}`, l.table)}
          {l.poufs.map((p, k) => pouf(`p${i}-${k}`, p.x, p.z))}
        </group>
      ))}
      {BENCHES.map((b, i) => (
        <group key={`b${i}`} position={[b.x, STAGE.height, b.z]} rotation={[0, b.r, 0]}>
          <RoundedBox args={[BENCH_SIZE.w, BENCH_SIZE.h, BENCH_SIZE.d]} radius={0.08} smoothness={3} position={[0, BENCH_SIZE.h / 2, 0]} material={mats.bench} />
          <mesh position={[0, 0.02, BENCH_SIZE.d / 2]} material={mats.glow}>
            <boxGeometry args={[BENCH_SIZE.w - 0.2, 0.02, 0.02]} />
          </mesh>
        </group>
      ))}
      {table('pit', PIT_TABLE)}
      {PIT_POUFS.map((p, i) => pouf(`pit${i}`, p.x, p.z))}
      {PLANTERS.map((p, i) => (
        <group key={`pl${i}`}>
          <RoundedBox args={[p.w, p.h, p.d]} radius={0.03} smoothness={2} position={[p.x, p.h / 2, p.z]} material={mats.planter} />
          <mesh position={[p.x, p.h + 0.005, p.z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.soil}>
            <planeGeometry args={[p.w - 0.1, p.d - 0.1]} />
          </mesh>
          <LeafCluster leaf={leaf} seed={500 + i} count={p.w > 1.1 ? 150 : 90} centre={[p.x, p.h + 0.1, p.z]} spread={[p.w * 0.45, p.w > 1.1 ? 1.3 : 1.6, p.d * 0.45]} size={0.3} />
        </group>
      ))}
    </group>
  );
}

/**
 * Floor lamps at both ends of each lounge sofa: a weighted base, a slim pole
 * and a fabric drum shade glowing warm. On high quality each pair also casts
 * real warm light over the sofa and poufs.
 */
function FloorLamps({ quality }: { quality: Quality }) {
  const mats = useMemo(() => ({
    metal: new THREE.MeshStandardMaterial({ color: '#2a2a30', metalness: 0.9, roughness: 0.3 }),
    shade: new THREE.MeshStandardMaterial({ color: '#f3dcc0', emissive: new THREE.Color('#ffb877'), emissiveIntensity: 1.6, roughness: 0.9, side: THREE.DoubleSide }),
    bulb: neon(new THREE.Color('#ffd7a8'), 3),
  }), []);
  useEffect(() => () => disposeAll(Object.values(mats)), [mats]);
  const lamps = LOUNGES.flatMap((l) => [-1, 1].map((s) => ({ x: l.sofa.x - 0.05, z: l.sofa.z + s * (SOFA_SIZE.w / 2 + 0.32) })));
  return (
    <group>
      {lamps.map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]}>
          <mesh position={[0, 0.015, 0]} material={mats.metal}>
            <cylinderGeometry args={[0.16, 0.18, 0.03, 24]} />
          </mesh>
          <mesh position={[0, 0.78, 0]} material={mats.metal}>
            <cylinderGeometry args={[0.012, 0.012, 1.5, 8]} />
          </mesh>
          <mesh position={[0, 1.58, 0]} material={mats.shade}>
            <cylinderGeometry args={[0.2, 0.23, 0.32, 32, 1, true]} />
          </mesh>
          <mesh position={[0, 1.5, 0]} material={mats.bulb}>
            <sphereGeometry args={[0.05, 12, 8]} />
          </mesh>
        </group>
      ))}
      {quality === 'high' && LOUNGES.map((l, i) => (
        <pointLight key={i} position={[l.sofa.x - 0.6, 1.55, l.sofa.z]} intensity={5} distance={5.5} decay={2} color="#ffbf80" />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// The club's sign: the Seven Oaks Social Club neon seal, one each side of the
// LED wall, so it is the first thing you see as you walk in.

const SEAL_SIZE = 2.3;
const SEAL_BRIGHT = 1.35;

/**
 * One-off moments the club plays on request: the neon signs flickering on
 * (a member's first visit) and the bartender waving hello.
 */
export const clubCues = { neonFrom: -1 };
export function flickerNeonOn() { clubCues.neonFrom = performance.now(); }

/** Brightness while the neon flickers on (0 off, 1 full), t in seconds since the start. */
function flickerAt(t: number): number {
  if (t < 0) return 1;
  if (t < 0.35) return 0;
  if (t < 0.45) return 1;
  if (t < 0.7) return 0.08;
  if (t < 0.82) return 0.9;
  if (t < 1.05) return 0.15;
  if (t < 1.8) return Math.min(1, 0.3 + (t - 1.05));
  return 1;
}
function setBrightness(m: THREE.MeshBasicMaterial, v: number) { m.color.setScalar(SEAL_BRIGHT * v); }
const SEAL_SPOTS: Array<[number, number]> = [[-10.25, 3.3], [10.25, 3.3]];

function NeonSeals({ quality }: { quality: Quality }) {
  const tex = useMemo(() => {
    const [c, ctx] = canvasFor(1024);
    if (ctx) drawNeonSeal(ctx, 62, 62, 900);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  // Added light, a little over full brightness, so the glow blooms like real neon.
  const mat = useMemo(() => new THREE.MeshBasicMaterial({
    map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    toneMapped: false, color: new THREE.Color(SEAL_BRIGHT, SEAL_BRIGHT, SEAL_BRIGHT),
  }), [tex]);
  useEffect(() => () => { tex.dispose(); mat.dispose(); }, [tex, mat]);
  const lastLevel = useRef(1);
  useFrame(() => {
    const from = clubCues.neonFrom;
    const level = from < 0 ? 1 : flickerAt((performance.now() - from) / 1000);
    if (level === lastLevel.current) return;
    lastLevel.current = level;
    setBrightness(mat, level);
  });
  return (
    <group>
      {SEAL_SPOTS.map(([x, y]) => (
        <group key={x}>
          <mesh position={[x, y, Z0 + 0.05]} material={mat} renderOrder={4}>
            <planeGeometry args={[SEAL_SIZE, SEAL_SIZE]} />
          </mesh>
          {quality === 'high' && (
            <pointLight position={[x, y, Z0 + 0.9]} intensity={4} distance={6} decay={2} color="#ffb860" />
          )}
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// The staff (DJ Neo, Bunny and the host) live in ClubStaff.tsx

/** The decks, in the robot DJ's own space (it faces +z, feet on the stage). */
const DJ_DECKS: DeckTargets = (() => {
  const y = DJ_BOOTH.h + DJ_GEAR.deck.h + DJ_GEAR.platterH;
  const z = DJ_BOOTH.z + DJ_GEAR.z - DJ_SPOT.z;
  const x = DJ_BOOTH.x - DJ_SPOT.x;
  return {
    right: new THREE.Vector3(x - DJ_GEAR.deckX - 0.04, y, z),
    left: new THREE.Vector3(x + DJ_GEAR.deckX - 0.04, y, z),
    mixer: new THREE.Vector3(x, DJ_BOOTH.h + DJ_GEAR.mixer.h, z),
  };
})();

// ---------------------------------------------------------------------------

/** `quality` may drop during a visit; `built` is what it was at the start, and decides which lights there are. */
export function Club({ quality, built, crowd }: { quality: Quality; built: Quality; crowd: Crowd }) {
  return (
    <group>
      <Reflections />
      <Lights />
      <Floor quality={quality} />
      <LightPools />
      <WallWash />
      <StillHome />
      <Still>
        <Ceiling />
        <SideWalls />
        <EndWalls />
        <TopicTables />
        <PlanterLights quality={built} />
        <Stage />
        <DjBooth />
        <Bar />
        <Seating />
        <FloorLamps quality={built} />
      </Still>
      <ScreenWall quality={built} crowd={crowd} />
      <NeonSeals quality={built} />
      <BoothSigns />
      <StageBeams />
      <Staff decks={DJ_DECKS} pulse={pulseAt} />
      <Sparkles count={built === 'high' ? 70 : 30} scale={[13, 4, 5]} position={[0, 2.6, -6]} size={2.2} speed={0.25} opacity={0.5} color="#bfe8ff" />
    </group>
  );
}
