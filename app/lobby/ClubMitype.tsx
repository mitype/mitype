'use client';
// The official Mitype avatar: always in Seven Oaks, strolling the open floor.
// Everyone sees Mitype in the same place (the walk is worked out from the
// clock). Mitype is not a real session, so it never touches the network:
// what Mitype says back, and joining a dance or a toast, happens on your own
// screen, in reply to you.

import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TAG_HEIGHT, type FigureState } from './Avatar';
import { Character } from './Character';
import { GlowTag, SpeechBubble } from './Social';
import type { Look } from './avatarLook';
import type { SelfState } from './Club';
import type { RemoteSample } from './useLobbyChannel';
import { floorHeightAt } from './clubLayout';
import { clamp, damp, lerpAngle } from './lobbyMath';
import {
  DANCE_LINE, GREET_RANGE, HOLD_MS, INVITE_REPLY, JOIN_RANGE, TALK_RANGE, TOAST_LINE, WAVE_BACK,
  mitypeAt, mitypeId, mitypeReply, mitypeWelcome,
} from './mitypeNpc';

/** Mitype's look: copper jacket, dark trousers, cream shoes. */
const MITYPE_LOOK: Look = { c: 'remy', top: '#b9743a', bottom: '#1b1620', shoes: '#f4efe6', hair: '#16110e' };

type Cue = { kind: 'hear'; text: string; x: number; z: number } | { kind: 'wave' } | { kind: 'invite' } | { kind: 'hold' };
const queue: Cue[] = [];

/** Something you said in chat: Mitype answers if you are close enough. */
export function mitypeHear(text: string, x: number, z: number) { queue.push({ kind: 'hear', text, x, z }); }
/** You waved at Mitype from the person card. */
export function mitypeWaved() { queue.push({ kind: 'wave' }); }
/** You invited Mitype to play from the person card. */
export function mitypeInvited() { queue.push({ kind: 'invite' }); }
/** You tapped Mitype: it stays put while you talk. */
export function mitypeHold() { queue.push({ kind: 'hold' }); }

const GREET_GAP_MS = 180000;
const TOAST_GAP_MS = 45000;
const DANCE_GAP_MS = 20000;
const REPLY_DELAY_MS = 1400;
const BUBBLE_MS = 6500;

interface Props {
  /** The official account's id (the room id adds a suffix). */
  accountId: string;
  /** Your name tag text, so Mitype can welcome you by name. */
  myName: string;
  samples: MutableRefObject<Map<string, RemoteSample>>;
  selfRef: MutableRefObject<SelfState>;
  /** Whether you are holding a drink. */
  drinking: boolean;
  /** Mitype's words, to add to your chat log. */
  onSay: (text: string) => void;
}

export function MitypeHost({ accountId, myName, samples, selfRef, drinking, onSay }: Props) {
  const id = mitypeId(accountId);
  const group = useRef<THREE.Group>(null);
  const tag = useRef<THREE.Group>(null);
  const placed = useRef(false);
  const state = useRef<FigureState>({ a: 'i', d: false, e: false, m: false, h: 0, g: 0, k: 0 });
  const [bubble, setBubble] = useState('');
  const bubbleTimer = useRef(0);
  const sayRef = useRef(onSay);
  const nameRef = useRef(myName);
  const drinkRef = useRef(drinking);
  useEffect(() => { sayRef.current = onSay; nameRef.current = myName; drinkRef.current = drinking; });
  useEffect(() => () => window.clearTimeout(bubbleTimer.current), []);
  // Taking Mitype off the map when it is hidden or leaves.
  useEffect(() => {
    const map = samples.current;
    return () => { map.delete(id); };
  }, [samples, id]);

  const memo = useRef({
    greetedAt: -Infinity, toastAt: -Infinity, danceAt: -Infinity,
    gestureUntil: 0, gesture: 0, drinkUntil: 0, replyAt: 0, replyText: '', holdUntil: 0, holdX: 0, holdZ: 0,
  });

  function speak(text: string, now: number, gesture = 0) {
    const m = memo.current;
    setBubble(text);
    window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(''), BUBBLE_MS);
    sayRef.current(text);
    if (gesture) { m.gesture = gesture; m.gestureUntil = now + 2600; }
  }

  useFrame(({ camera }, dt) => {
    const g = group.current;
    if (!g) return;
    const now = performance.now();
    const me = selfRef.current;
    const m = memo.current;
    const clock = mitypeAt(Date.now());
    // While you talk to Mitype it stays where it is (on your screen only).
    const place = now < m.holdUntil ? { x: m.holdX, z: m.holdZ, r: g.rotation.y, moving: false } : clock;
    const dist = Math.hypot(place.x - me.x, place.z - me.z);

    // What you did since the last frame.
    while (queue.length) {
      const cue = queue.shift()!;
      if (cue.kind !== 'hear' || Math.hypot(place.x - cue.x, place.z - cue.z) <= TALK_RANGE) {
        if (now >= m.holdUntil) { m.holdX = place.x; m.holdZ = place.z; }
        m.holdUntil = now + HOLD_MS;
      }
      if (cue.kind === 'hold') continue;
      if (cue.kind === 'hear') {
        if (Math.hypot(place.x - cue.x, place.z - cue.z) <= TALK_RANGE) {
          m.replyAt = now + REPLY_DELAY_MS;
          m.replyText = mitypeReply(cue.text, Math.random());
        }
      } else if (cue.kind === 'wave') {
        speak(WAVE_BACK, now, 1);
      } else {
        speak(INVITE_REPLY, now, 1);
      }
    }
    if (m.replyAt && now >= m.replyAt) {
      m.replyAt = 0;
      speak(m.replyText, now, 4);
    }
    // Someone walks up: a welcome, once in a while.
    if (!placeMoving(place) && dist <= GREET_RANGE && now - m.greetedAt > GREET_GAP_MS) {
      m.greetedAt = now;
      speak(mitypeWelcome(nameRef.current), now, 1);
    }
    // You hold a drink nearby: a toast.
    if (drinkRef.current && dist <= JOIN_RANGE && now - m.toastAt > TOAST_GAP_MS) {
      m.toastAt = now;
      m.drinkUntil = now + 5000;
      speak(TOAST_LINE, now);
    }
    // You dance nearby: Mitype joins in.
    const joinDance = me.dancing && dist <= JOIN_RANGE;
    if (joinDance && now - m.danceAt > DANCE_GAP_MS) {
      m.danceAt = now;
      speak(DANCE_LINE, now);
    }

    // Stand and face you when you are close and Mitype is not walking.
    const near = dist <= TALK_RANGE && !place.moving;
    const facing = near ? Math.atan2(me.x - place.x, me.z - place.z) : place.r;
    const gesture = now < m.gestureUntil ? m.gesture : 0;
    const dancing = joinDance && !place.moving;
    const s = state.current;
    s.a = place.moving ? 'w' : 'i';
    s.d = now < m.drinkUntil;
    s.e = false;
    s.m = dancing;
    s.h = 0;
    s.g = gesture;
    s.k = 0;

    const floorY = floorHeightAt(g.position.x, g.position.z);
    if (!placed.current) {
      g.position.set(place.x, floorY, place.z);
      g.rotation.y = facing;
      placed.current = true;
    } else {
      const k = damp(6, dt);
      g.position.x += (place.x - g.position.x) * k;
      g.position.z += (place.z - g.position.z) * k;
      g.position.y += (floorY - g.position.y) * damp(10, dt);
      g.rotation.y = lerpAngle(g.rotation.y, facing, damp(place.moving ? 12 : 6, dt));
    }

    // Tag: larger with distance so the name stays readable.
    const t = tag.current;
    if (t) {
      t.position.y = TAG_HEIGHT;
      t.scale.setScalar(clamp(Math.hypot(camera.position.x - place.x, camera.position.z - place.z) / 6, 1, 2.6));
    }

    // So taps, the person card and the crowd treat Mitype as a person.
    samples.current.set(id, {
      pose: { x: place.x, z: place.z, r: g.rotation.y, a: s.a, d: s.d, e: false, m: dancing, h: 0, g: gesture, k: 0, c: '' },
      at: now,
      prev: null,
    });
  });

  return (
    <group ref={group} userData={{ noBake: true }}>
      <Character id={id} stateRef={state} look={MITYPE_LOOK} />
      <group ref={tag} position={[0, TAG_HEIGHT, 0]}>
        <GlowTag text="@mitype" speaking={false} style="gold" />
        {bubble && <SpeechBubble text={bubble} />}
      </group>
    </group>
  );
}

function placeMoving(p: { moving: boolean }): boolean { return p.moving; }
