'use client';
// Everyone else in the room. Poses arrive a few times a second; each figure
// is drawn a fifth of a second behind real time, gliding between the last two
// poses, so movement looks smooth even on a slow connection. Limbs follow what
// the person is doing (walking, sitting, waving, holding a drink, talking).
//
// Above each head: a glowing @username tag (pink while they talk on voice),
// and a speech bubble when they send a chat message.

import type { Look } from './avatarLook';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TAG_HEIGHT, type FigureState } from './Avatar';
import { Character } from './Character';
import { GlowTag, SpeechBubble, type TagStyle } from './Social';
import type { RemoteSample } from './useLobbyChannel';
import type { LobbyVoice } from './lobbyVoice';
import { throwerOf } from './throwers';
import { floorHeightAt } from './clubLayout';
import { canoes, isCanoeSeat, rideAlong } from './canoes';
import { lensOf, placeOf, selfie } from './selfie';
import { CANOE_SEAT, WATER_Y, inCanoe } from './forestPath';
import { clamp, damp, interpolateXZ, lerp, lerpAngle, tagText } from './lobbyMath';
import { drawBehind, staleMs } from './crowd';

interface Props {
  peers: string[];
  names: Record<string, string>;
  samples: MutableRefObject<Map<string, RemoteSample>>;
  voice: LobbyVoice | null;
  /** Current chat bubble text by person. */
  bubbles: Record<string, string>;
  /** Each person's chosen look, when they have shared one. */
  looks: Record<string, Look>;
  /** Name tag colours: earned ones, and the weekly bowling champion. */
  styles?: Record<string, TagStyle>;
}

export function RemotePlayers({ peers, names, samples, voice, bubbles, looks, styles }: Props) {
  return (
    <>
      {peers.map((id) => (
        <RemoteFigure key={id} id={id} label={tagText(names[id])} samples={samples} voice={voice} bubble={bubbles[id]} look={looks[id]} tagStyle={styles?.[id]} />
      ))}
    </>
  );
}

/** Sets the tag group's height and size (bigger with distance, so names stay readable). */
function placeTag(tag: THREE.Group | null, y: number, scale: number) {
  if (!tag) return;
  tag.position.y = y;
  tag.scale.setScalar(scale);
}

function showTag(tag: THREE.Group | null, on: boolean) { if (tag) tag.visible = on; }

/** Roughly how long a message takes to arrive (ms). */

function RemoteFigure({ id, label, samples, voice, bubble, look, tagStyle }: {
  id: string; label: string; samples: Props['samples']; voice: LobbyVoice | null; bubble?: string; look?: Look; tagStyle?: TagStyle;
}) {
  const group = useRef<THREE.Group>(null);
  const tag = useRef<THREE.Group>(null);
  const placed = useRef(false);
  const tagY = useRef(TAG_HEIGHT);
  const talking = useRef(false);
  const about = useRef(0);
  const [speaking, setSpeaking] = useState(false);
  const state = useRef<FigureState>({ a: 'i', d: false, e: false, m: false, h: 0, g: 0, k: 0 });

  const lens = useRef(new THREE.Vector3());

  // gone: their canoe seat is empty again
  useEffect(() => () => canoes.release(id), [id]);

  useFrame(({ camera, clock }, dt) => {
    const g = group.current;
    if (!g) return;
    const s = samples.current.get(id);
    const now = performance.now();
    const fresh = !!s && now - s.at < staleMs();
    g.visible = fresh;
    if (!s || !fresh) {
      placed.current = false;
      return;
    }
    const { x, z, r, a, d, e, m, h, g: gesture, k: move } = s.pose;

    // Talking on voice lights the tag and plays a talking gesture when idle.
    const voiceOn = !!voice && voice.speaking(id);
    if (voiceOn !== talking.current) {
      talking.current = voiceOn;
      setSpeaking(voiceOn);
    }
    state.current.a = a;
    state.current.d = d;
    state.current.e = e;
    state.current.m = m;
    state.current.h = h;
    state.current.g = gesture || (voiceOn ? 4 : 0);
    state.current.k = move;
    // at a terrace game: the throw everyone sees
    const thrower = throwerOf(id);
    state.current.thrower = thrower;
    if (thrower) { state.current.d = false; if (!gesture) state.current.g = thrower.gesture; }

    const [ix, iz] = interpolateXZ(s.prev, { x, z, at: s.at }, now - drawBehind(s.prev ? s.at - s.prev.at : 0));
    // Sitting heights are absolute (seat height); standing follows the floor (the stage is raised).
    // in a canoe: always in the seat you see, however late their messages are
    const afloat = a === 's' && (!!s.pose.c || inCanoe(x, z));
    const aboard = afloat ? rideAlong(id, s, now) : null;
    if (!afloat) canoes.release(id);
    const spot = selfie.now && (aboard || !isCanoeSeat(selfie.now.seat)) ? placeOf(selfie.now, id, now, clock.elapsedTime) : null;
    showTag(tag.current, !spot);
    state.current.pose = null;
    if (selfie.now && spot) {
      // leaning in for the picture
      const l = lensOf(selfie.now, now, clock.elapsedTime);
      lens.current.set(l.x, l.y, l.z);
      state.current.a = spot.sit ? 's' : 'i'; state.current.m = false; state.current.h = spot.sit ? 0.45 : 0; state.current.d = false; state.current.g = 0;
      state.current.pose = { peace: spot.peace, sign: selfie.now?.pose, low: !spot.sit, time: clock.elapsedTime, hold: spot.hold, lens: lens.current, lean: spot.lean, tilt: spot.tilt };
      g.position.set(spot.x, spot.y - (spot.sit ? 0.45 : 0), spot.z);
      g.rotation.y = spot.r;
      placed.current = true;
      return;
    }
    if (aboard) {
      state.current.h = 0.45;
      g.position.set(aboard.x, WATER_Y + CANOE_SEAT - 0.45, aboard.z);
      // turned round in the seat, to face whoever sits behind them
      const round = Math.cos(r - aboard.r) < 0 ? 1 : 0;
      about.current += Math.max(-dt / 0.9, Math.min(dt / 0.9, round - about.current));
      g.rotation.y = aboard.r + Math.PI * about.current * about.current * (3 - 2 * about.current);
      placed.current = true;
      placeTag(tag.current, 0.45 + 1.32, clamp(Math.hypot(camera.position.x - aboard.x, camera.position.z - aboard.z) / 6, 1, 2.6));
      return;
    }
    const floorY = a === 's' ? 0 : floorHeightAt(ix, iz);
    const jump = Math.hypot(g.position.x - x, g.position.z - z) > 4;
    if (!placed.current || jump) {
      g.position.set(x, floorY, z);
      g.rotation.y = r;
      placed.current = true;
    } else {
      // A light smoothing on top hides any small corrections.
      const k = damp(a === 's' ? 14 : 18, dt);
      g.position.x = lerp(g.position.x, ix, k);
      g.position.z = lerp(g.position.z, iz, k);
      g.position.y = lerp(g.position.y, floorY, damp(10, dt));
      g.rotation.y = lerpAngle(g.rotation.y, r, damp(10, dt));
    }

    // Name tag: lower when seated; larger when far away so it stays readable.
    const wantY = a === 's' ? h + 1.32 : TAG_HEIGHT;
    tagY.current += (wantY - tagY.current) * damp(8, dt);
    const dist = Math.hypot(camera.position.x - g.position.x, camera.position.z - g.position.z);
    placeTag(tag.current, tagY.current, clamp(dist / 6, 1, 2.6));
  });

  return (
    <group ref={group} visible={false} userData={{ noBake: true }}>
      <Character id={id} stateRef={state} look={look} />
      <group ref={tag} position={[0, TAG_HEIGHT, 0]}>
        <GlowTag text={label} speaking={speaking} style={tagStyle} />
        {bubble && <SpeechBubble text={bubble} />}
      </group>
    </group>
  );
}
