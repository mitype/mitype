'use client';
// The member in first person. BVHEcctrl handles walking and collisions; the
// camera sits at eye height inside the (invisible) body and turns with the
// look layer. This component also handles sitting down, holding a drink
// (a mug appears in view, lower right) and waving, and sends the pose.
//
// BVHEcctrl keeps one module level status object, so there must only ever
// be one BVHEcctrl on the page: this one. Other people are plain groups.

import { frameBeside, frameView, gamePanel } from './viewFrame';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import BVHEcctrl, { characterStatus, useJoystickStore, type BVHEcctrlApi } from 'bvhecctrl';
import { EYE_HEIGHT, PLAYER_CAPSULE, PLAYER_CENTER_Y, SEATED_EYE } from './Avatar';
import type { LookState } from './LookLayer';
import type { RemoteSample } from './useLobbyChannel';
import { SEATS, floorHeightAt, isAtBar } from './clubLayout';
import { touchOutside, walkRoute, type Step } from './gardenLayout';
import { personAt, type OnScreen } from './socialMath';
import { lanternAt, type Lantern } from './wishes';
import type { SelfState } from './Club';
import { bob, canoes, isCanoeSeat, type CanoeStage } from './canoes';
import { CANOE_SEAT, DOCK, WATER_Y, inForest } from './forestPath';
import { gateOpen } from './forestState';
import { lensOf, placeOf, screenFov, selfie } from './selfie';
import { stationNear } from './games/stations';
import { Character, type FigureExtras } from './Character';
import { makeDrink } from './houseDrink';
import { throwerOf } from './throwers';
import { strideFor } from './device';
import type { FigureState } from './Avatar';
import type { Look } from './avatarLook';
import type { GameView } from './games/Games';
import {
  POSE_SEND_MS, yawToward, bodyYawFromCamera, clampWalkTarget, damp, encodePose,
  DANCES, fovFor, joystickToward, showCamera, type ShowKind, lerp, nearestFreeSeat, occupiedSeats, doingChanged, poseChanged, wrapAngle, type Pose, type Seat,
  isOutside,
} from './lobbyMath';
import { heartbeatMs, sendMs, staleMs } from './crowd';

/** Where a tap sent us. With a seat, we sit down on arrival. */
interface WalkTarget { x: number; z: number; until: number; seat?: Seat; face?: { x: number; z: number }; pitch?: number; via: Step[]; /** Turns the view along the way: the yaw it last set, and until when it leaves the view to you. */ lead: { yaw: number; hold: number; level?: boolean } }

/** Requests from the buttons and keys, read and cleared every frame. */
export interface PlayerActions {
  sitRequest: boolean;
  /** Go straight to this seat, wherever you are (a friend's canoe). */
  takeSeat: string | null;
  drinkRequest: boolean;
  danceRequest: boolean;
  /** Switch to the next dance move (and start dancing if not already). */
  nextDanceRequest: boolean;
  /** Current gesture (index into GESTURES) and when it ends. */
  gesture: number;
  gestureUntil: number;
  /** Walk to this spot (from a "take me there" button), then turn to face `face`. */
  walkTo: { x: number; z: number; face?: { x: number; z: number }; pitch?: number } | null;
  /** Pick up (true) or put down (false) a drink, wherever you are (cups on tables, Bunny's counter). */
  drinkSet: boolean | null;
  /** A lantern you just lit: your view follows it up until you look around or walk off. */
  watch: Pick<Lantern, 'x' | 'y' | 'z' | 'seed' | 'at'> | null;
}

/** What the buttons should offer right now. */
export interface PlayerStatus {
  canSit: boolean;
  seated: boolean;
  atBar: boolean;
  drink: boolean;
  dancing: boolean;
  /** Which dance move is playing (index into DANCES). */
  danceStyle: number;
  /** The game you are standing next to, if any (station id). */
  station: string | null;
  /** Sitting in a canoe: waiting at the dock, out on the river, or back again. */
  canoe: CanoeStage | null;
}

const STOP_DISTANCE = 0.3;
/** How long your view follows your own lantern (seconds). */
const WATCH_FOR = 17;

/** How long a walk may take before giving up (ms), from its length. */
function walkTime(x: number, z: number, via: Step[], tx: number, tz: number): number {
  let d = 0;
  let px = x;
  let pz = z;
  for (const p of [...via, { x: tx, z: tz }]) { d += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; }
  return 7000 + (d / 1.3) * 1000;
}

/** Is this news? `carried`: the canoe takes you along, and everyone knows where it is. */
function worthSending(last: { pose: Pose | null; at: number; again?: number; told?: number }, pose: Pose, now: number, carried: boolean): boolean {
  const since = now - last.at;
  // (sitting down and getting up are said again after one and three seconds, in case a message was lost: the next sign of life can be a while)
  if (doingChanged(last.pose, pose)) { last.again = last.pose?.a === pose.a && last.pose.c === pose.c ? 0 : now; last.told = 0; return true; }
  if (last.again && now > last.again + (last.told ? 3000 : 1000)) { if (last.told) last.again = 0; last.told = 1; return true; }
  if (since > heartbeatMs()) return true;
  return !carried && since >= sendMs() && poseChanged(last.pose, pose);
}

/** Someone else sat down here at the same moment, and it is up to you to move (the same one of you on every device). */
function seatClash(seat: Seat, me: string, people: Map<string, RemoteSample>, now: number): boolean {
  for (const [id, s] of people) {
    if (id >= me || now - s.at > staleMs() || s.pose.a !== 's') continue;
    const at = s.sent ?? s.pose;
    if (Math.hypot(at.x - seat.x, at.z - seat.z) < 0.25) return true;
  }
  return false;
}

// --- tapping a person ---------------------------------------------------------
const pick = { foot: new THREE.Vector3(), head: new THREE.Vector3() };

/** Who is under a tap at (x, y) on a w by h canvas, if anyone. */
function personUnder(x: number, y: number, w: number, h: number, cam: THREE.Camera, people: Map<string, RemoteSample>, now: number): string | null {
  const onScreen: OnScreen[] = [];
  for (const [id, s] of people) {
    if (now - s.at > staleMs()) continue;
    const { x: px, z: pz, a, h: seatH } = s.pose;
    const floor = a === 's' ? 0 : floorHeightAt(px, pz);
    const top = a === 's' ? seatH + 0.85 : floor + 1.85;
    pick.foot.set(px, a === 's' ? seatH - 0.3 : floor, pz);
    pick.head.set(px, top, pz);
    const depth = cam.position.distanceTo(pick.head);
    if (depth > 25) continue;
    pick.foot.project(cam);
    pick.head.project(cam);
    if (pick.head.z > 1 || pick.foot.z > 1) continue;
    const footX = ((pick.foot.x + 1) / 2) * w;
    const footY = ((1 - pick.foot.y) / 2) * h;
    const headX = ((pick.head.x + 1) / 2) * w;
    const headY = ((1 - pick.head.y) / 2) * h;
    onScreen.push({ id, footX, footY, headX, headY, depth, pxPerMetre: Math.abs(footY - headY) / Math.max(0.5, top - (a === 's' ? seatH - 0.3 : floor)) });
  }
  return personAt(onScreen, x, y);
}

const reducedMotion = typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Stepping down into a canoe is a longer reach than sitting in a chair. */
function seatReach(x: number, z: number): number { return inForest(x, z) && z > DOCK.z0 ? 2.8 : 1.5; }

/** People are posed for a seat this high, then lowered into the canoe (metres). */
const CANOE_SIT = 0.45;
/** Seats in a canoe that has just left cannot be taken. */
function withAway(ids: Set<string>, now: number): Set<string> {
  if (canoes.rides.length) for (const id of canoes.away(now)) ids.add(id);
  return ids;
}

/** Eases the camera's field of view toward `target` degrees. */
function setFov(cam: THREE.Camera, extra: number, dt: number, own?: number) {
  const pc = cam as THREE.PerspectiveCamera;
  if (!pc.isPerspectiveCamera) return;
  // (a game may ask for its own; upright phones see a little more of it)
  const target = own ? own * (pc.aspect < 0.8 ? 1.24 : 1) : fovFor(pc.aspect, extra);
  const next = pc.fov + (target - pc.fov) * damp(reducedMotion ? 30 : 4, dt);
  if (Math.abs(next - pc.fov) < 0.01) return;
  pc.fov = next;
  pc.updateProjectionMatrix();
}
/** On a phone held sideways the My look panel takes the right half: the picture slides over, so you still see yourself. */
const besideLook = (w: number, h: number) => (h <= 520 && w > h ? { s: 1, x: -w * 0.25, y: 0 } : null);
// --- your own body -------------------------------------------------------------
// You see the same character everyone else sees. Its head is hidden while the
// camera is inside it (first person), so looking down shows your chest, legs
// and feet, and shown again when the camera steps out to show you a move.
const selfView = { head: false };
const headOf = new WeakMap<THREE.Object3D, THREE.Object3D | null>();
const SELF_EXTRAS: FigureExtras = {
  after(model) {
    let head = headOf.get(model);
    if (head === undefined) {
      head = model.getObjectByName('Head') ?? null;
      headOf.set(model, head);
    }
    if (head) head.scale.setScalar(selfView.head ? 1 : 0.001);
  },
};
/** How far in front of the body's centre your eyes are. */
const EYE_FORWARD = 0.18;

/** Turns a towards b by fraction k, the short way round. */
function turnToward(a: number, b: number, k: number): number {
  return wrapAngle(a + wrapAngle(b - a) * k);
}

const lens = new THREE.Vector3();
const SEAT_RING_COLOR = new THREE.Color('#7fe3ff').multiplyScalar(2.2);
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const MUG_OFFSET = new THREE.Vector3(0.25, -0.25, -0.5);

// Scratch objects reused every frame (only touched inside useFrame).
const scratch = {
  up: new THREE.Vector3(0, 0.6, 0),
  fwd: new THREE.Vector3(),
  hit: new THREE.Vector3(),
  ndc: new THREE.Vector2(),
  ray: new THREE.Raycaster(),
  mug: new THREE.Vector3(),
};

interface Props {
  /** Your member id: picks the same character everyone else sees for you. */
  userId: string;
  /** Your chosen look (character and colours). */
  look: Look;
  /** True while the look studio is open: you stand still and the camera faces you. */
  studio: boolean;
  /** Standing still for a selfie. */
  posing: boolean;
  spawn: [number, number];
  lookRef: MutableRefObject<LookState>;
  actionsRef: MutableRefObject<PlayerActions>;
  samples: MutableRefObject<Map<string, RemoteSample>>;
  /** Where we are and what we are doing, for the screen wall. */
  selfRef: MutableRefObject<SelfState>;
  /** Set while playing or watching a game: the camera's view and where the body is. */
  gameView: MutableRefObject<GameView>;
  onPose: (pose: Pose) => void;
  onStatus: (status: PlayerStatus) => void;
  /** A tap landed on someone: open their card. */
  onTapPerson?: (id: string) => void;
}

export function LocalPlayer({ userId, look, studio, posing, spawn, lookRef, actionsRef, samples, selfRef, gameView, onPose, onStatus, onTapPerson }: Props) {
  const tapPerson = useRef(onTapPerson);
  const watched = useRef<{ yaw: number; pitch: number } | null>(null);
  const turnTo = useRef<{ yaw: number; pitch: number } | null>(null);
  const fill = useRef<THREE.PointLight>(null);
  useEffect(() => { tapPerson.current = onTapPerson; }, [onTapPerson]);
  const api = useRef<BVHEcctrlApi>(null);
  const target = useRef<WalkTarget | null>(null);
  const steering = useRef(false);
  const eye = useRef<THREE.Vector3 | null>(null);
  const sent = useRef<{ pose: Pose | null; at: number; again?: number; told?: number }>({ pose: null, at: 0 });
  const seat = useRef<Seat | null>(null);
  const drink = useRef(false);
  const dancing = useRef(false);
  const danceStyle = useRef(0);
  const occupied = useRef<{ ids: Set<string>; at: number }>({ ids: new Set(), at: 0 });
  const status = useRef<PlayerStatus>({ canSit: false, seated: false, atBar: false, drink: false, dancing: false, danceStyle: 0, station: null, canoe: null });
  const mug = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const [seated, setSeated] = useState(false);
  const [inGame, setInGame] = useState(false);
  const gameMode = useRef(false);
  const lastBody = useRef<GameView['body']>(null);
  const lookTarget = useRef(new THREE.Vector3());
  // A drink from Bunny's bar, in place of the mug.
  const drinkKind = look.drink;
  const houseGlass = useMemo(() => {
    if (!drinkKind) return null;
    const g = makeDrink(drinkKind);
    g.visible = true;
    g.scale.setScalar(0.8);
    g.traverse((o) => { o.renderOrder = 20; });
    return g;
  }, [drinkKind]);
  // a slow device takes longer strides, so everyone walks at the same speed (see device.ts)
  const [stride, setStride] = useState(1);
  const pace = useRef<{ list: number[]; now: number }>({ list: [], now: 1 });
  /** Someone else was first in this seat, and the canoe is full. */
  const noRoom = useRef(false);
  const turnedAt = useRef({ round: false, until: 0 });
  const motion = useRef({ x: 0, z: 0, has: false, speed: 0, phase: 0 });
  // your own body, and the camera that steps out to show your moves
  const selfBody = useRef<THREE.Group>(null);
  const selfFig = useRef<FigureState>({ a: 'i', d: false, e: false, m: false, h: 0, g: 0, k: 0 });
  const bodyYaw = useRef<number | null>(null);
  const show = useRef<{ k: number; kind: ShowKind; until: number; danceYaw: number; danceLook: number; wasDancing: boolean; wasStudio: boolean }>({ k: 0, kind: 'gesture', until: 0, danceYaw: 0, danceLook: 0, wasDancing: false, wasStudio: false });
  const studioRef = useRef(studio);
  useEffect(() => { studioRef.current = studio; }, [studio]);

  useFrame((state, dt) => {
    // (judged by its quicker pictures, so one pause never sends anyone running)
    const pc = pace.current;
    pc.list.push(dt * 1000);
    if (pc.list.length >= 12) {
      const s = strideFor(pc.list.sort((a, b) => a - b)[2]);
      pc.list = [];
      if (s !== pc.now) { pc.now = s; setStride(s); }
    }
    const ctl = api.current;
    const group = ctl?.group;
    if (!ctl || !group) return;
    const pos = group.position;
    const cam = state.camera;
    const look = lookRef.current;
    const acts = actionsRef.current;
    const now = performance.now();

    // Safety net: if anything ever drops the player through the floor, put them back.
    if (pos.y < -4) {
      ctl.resetLinVel();
      pos.set(spawn[0], PLAYER_CENTER_Y + 0.3, spawn[1]);
    }

    // The garden gate stays shut until the forest beyond it is ready.
    if (!gateOpen() && pos.z > 11.3 && pos.z < 14 && isOutside(pos.x)) pos.z = 11.3;

    // At a game: the camera glides to the game's view and the body stays at its spot.
    const gv = gameView.current;
    if (gv.view) {
      if (!gameMode.current) {
        gameMode.current = true;
        setInGame(true);
        target.current = null;
        if (steering.current) { ctl.setMovement({ joystick: { x: 0, y: 0 } }); steering.current = false; }
        ctl.resetLinVel();
        seat.current = null;
        setSeated(false);
        dancing.current = false;
        lookTarget.current.set(gv.view.tx, gv.view.ty, gv.view.tz);
      }
      if (gv.body) lastBody.current = gv.body;
      // Keys pressed during a game should not fire afterwards.
      acts.sitRequest = false;
      acts.drinkRequest = false;
      acts.danceRequest = false;
      acts.nextDanceRequest = false;
      look.tap = null;
      const v = gv.view;
      const k = damp(4, dt);
      if (!eye.current) eye.current = cam.position.clone();
      eye.current.set(lerp(eye.current.x, v.px, k), lerp(eye.current.y, v.py, k), lerp(eye.current.z, v.pz, k));
      const lt = lookTarget.current;
      lt.set(lerp(lt.x, v.tx, k), lerp(lt.y, v.ty, k), lerp(lt.z, v.tz, k));
      cam.position.copy(eye.current);
      cam.lookAt(lt);
      setFov(cam, 0, dt, v.fov);
      frameView(cam, state.size.width, state.size.height, frameBeside(state.size.width, state.size.height, gamePanel()), damp(6, dt));
      cam.updateMatrixWorld();
      if (mug.current) mug.current.visible = false;
      if (ring.current) ring.current.visible = false;
      // Your own body is not drawn at a game: the game camera sits where your head is.
      // (on the terrace the camera stands behind you, and you see yourself throw)
      const own = !!gv.self && !!gv.body;
      if (selfBody.current) {
        selfBody.current.visible = own;
        if (own && gv.body) { selfBody.current.position.set(gv.body.x, 0, gv.body.z); selfBody.current.rotation.set(0, gv.body.r, 0); }
      }
      if (own) {
        const f = selfFig.current;
        f.thrower = throwerOf(userId);
        f.a = 'i'; f.h = 0; f.m = false; f.d = false; f.e = false; f.pose = null;
        f.g = f.thrower?.gesture ?? 0;
        bodyYaw.current = gv.body?.r ?? bodyYaw.current;
      }
      show.current.k = 0;
      selfView.head = own;
      const st0 = status.current;
      if (st0.station !== null || st0.canSit || st0.dancing) {
        status.current = { ...st0, canSit: false, dancing: false, station: null };
        onStatus(status.current);
      }
      const body = gv.body;
      const me0 = selfRef.current;
      me0.x = body ? body.x : pos.x;
      me0.z = body ? body.z : pos.z;
      me0.dancing = false;
      me0.gesture = 0;
      if (now - sent.current.at >= POSE_SEND_MS) {
        const pose = body
          ? (body.seat !== null
            ? encodePose(body.x, body.z, body.r, 's', { seatHeight: body.seat })
            : encodePose(body.x, body.z, body.r, 'i'))
          : encodePose(pos.x, pos.z, bodyYawFromCamera(look.yaw), 'i');
        if (worthSending(sent.current, pose, now, false)) {
          onPose(pose);
          sent.current.pose = pose; sent.current.at = now;
        }
      }
      return;
    }
    selfFig.current.thrower = null;
    if (gameMode.current) {
      // Back from a game: stand up beside it, facing it.
      gameMode.current = false;
      setInGame(false);
      const b = lastBody.current;
      lastBody.current = null;
      if (b) {
        const back = b.seat !== null ? 0.55 : 0;
        pos.set(b.x - Math.sin(b.r) * back, PLAYER_CENTER_Y + 0.05, b.z - Math.cos(b.r) * back);
        ctl.resetLinVel();
        look.yaw = wrapAngle(b.r - Math.PI);
        look.pitch = 0;
      }
      eye.current = null;
    }

    // Who is sitting where (checked a few times a second).
    if (now - occupied.current.at > 300) {
      occupied.current = {
        ids: withAway(occupiedSeats(SEATS, [...samples.current.values()].map((s) => s.pose)), now),
        at: now,
      };
      const mine = seat.current;
      const afloat = !!mine && isCanoeSeat(mine.id);
      const boat = afloat ? canoes.clash(userId) : null;
      if (mine && (boat ? boat.move : seatClash(mine, userId, samples.current, now))) {
        const free = boat?.to ? SEATS.find((x) => x.id === boat.to) : null;
        if (free) seat.current = free; else { acts.sitRequest = true; noRoom.current = true; }
      }
    }

    const stopSteering = () => {
      target.current = null;
      if (steering.current) {
        ctl.setMovement({ joystick: { x: 0, y: 0 } });
        steering.current = false;
      }
    };

    const sitOn = (s: Seat) => {
      seat.current = s;
      stopSteering();
      ctl.resetLinVel();
      // Look the way the seat faces.
      look.yaw = wrapAngle(s.r - Math.PI);
      look.pitch = 0;
      setSeated(true);
    };

    if (acts.takeSeat) {
      const s = SEATS.find((x) => x.id === acts.takeSeat);
      acts.takeSeat = null;
      if (s && !occupied.current.ids.has(s.id)) { dancing.current = false; eye.current = null; sitOn(s); }
    }

    // In a canoe, your seat goes where the canoe goes, and your view turns with it.
    let canoe: CanoeStage | null = null;
    canoes.taken = seat.current && isCanoeSeat(seat.current.id) ? seat.current.id : null;
    if (seat.current && isCanoeSeat(seat.current.id)) {
      const was = seat.current;
      const ride = canoes.find(canoes.mine);
      canoe = ride ? canoes.stage(ride, now) : 'moored';
      const spot = canoes.seatNow(was.id, now);
      const at = { ...spot, r: wrapAngle(spot.r + canoes.facing(dt)) };
      const m = bob(1.7, state.clock.elapsedTime);
      seat.current = { ...was, x: at.x, z: at.z, r: at.r, height: WATER_Y + CANOE_SEAT + m.y };
      look.yaw = wrapAngle(look.yaw + wrapAngle(at.r - was.r));
      if ((canoe === 'riding' && !noRoom.current) || selfie.now) acts.sitRequest = false;
      noRoom.current = false;
    }

    if (selfie.now) acts.sitRequest = false;
    // Sit down, or stand up.
    if (acts.sitRequest) {
      acts.sitRequest = false;
      const current = seat.current;
      if (current) {
        if (isCanoeSeat(current.id)) canoes.ashore();
        seat.current = null;
        ctl.resetLinVel();
        const floor = floorHeightAt(current.exitX, current.exitZ);
        pos.set(current.exitX, floor + PLAYER_CENTER_Y + 0.05, current.exitZ);
        setSeated(false);
      } else {
        const s = nearestFreeSeat(SEATS, pos.x, pos.z, occupied.current.ids, seatReach(pos.x, pos.z));
        if (s) sitOn(s);
      }
    }
    const sitting = seat.current;
    canoes.taken = sitting && isCanoeSeat(sitting.id) ? sitting.id : null;

    // Grab a drink at the bar, or put it down anywhere.
    const atBar = !sitting && isAtBar(pos.x, pos.z);
    if (acts.drinkRequest) {
      acts.drinkRequest = false;
      if (drink.current) drink.current = false;
      else if (atBar) drink.current = true;
    }
    if (acts.drinkSet !== null) {
      drink.current = acts.drinkSet;
      acts.drinkSet = null;
    }
    const gesture = now < acts.gestureUntil ? acts.gesture : 0;
    // Dance on the spot; walking off or sitting down stops it.
    const anim = characterStatus.animationStatus;
    const walking = anim === 'WALK' || anim === 'RUN';
    const running = anim === 'RUN';
    if (acts.danceRequest) {
      acts.danceRequest = false;
      dancing.current = !dancing.current && !sitting;
    }
    if (acts.nextDanceRequest) {
      acts.nextDanceRequest = false;
      if (!sitting) {
        if (dancing.current) danceStyle.current = (danceStyle.current + 1) % DANCES.length;
        dancing.current = true;
      }
    }
    if (dancing.current && (walking || sitting)) dancing.current = false;

    // Which way your body faces: the seat's way, frozen while dancing (so you
    // can drag the view around yourself), otherwise turning with the view.
    const sh = show.current;
    const inStudio = studioRef.current;
    if ((dancing.current && !sh.wasDancing) || (inStudio && !sh.wasStudio)) {
      sh.danceYaw = bodyYaw.current ?? bodyYawFromCamera(look.yaw);
      sh.danceLook = look.yaw;
    }
    if (!inStudio && sh.wasStudio) {
      // Back from the studio: look the way your body faces.
      look.yaw = wrapAngle(sh.danceYaw - Math.PI);
      look.pitch = 0;
    }
    sh.wasDancing = dancing.current;
    sh.wasStudio = inStudio;
    const wantYaw = sitting ? sitting.r : (dancing.current || inStudio) ? sh.danceYaw : bodyYawFromCamera(look.yaw);
    bodyYaw.current = bodyYaw.current === null ? wantYaw : turnToward(bodyYaw.current, wantYaw, damp(14, dt));
    const yaw = bodyYaw.current;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const floorY = pos.y - PLAYER_CENTER_Y;

    // First-person camera: eye height (lower when seated), a little in front of
    // the body's centre (where eyes are), turned by the look layer.
    const wantX = (sitting ? sitting.x : pos.x) + fwdX * EYE_FORWARD;
    const wantZ = (sitting ? sitting.z : pos.z) + fwdZ * EYE_FORWARD;
    const wantY = sitting ? sitting.height + SEATED_EYE : pos.y - PLAYER_CENTER_Y + EYE_HEIGHT;
    if (!eye.current) eye.current = new THREE.Vector3(wantX, wantY, wantZ);
    const ek = damp(canoe === 'riding' ? 40 : sitting || seated ? 7 : 14, dt);
    eye.current.set(lerp(eye.current.x, wantX, ek), lerp(eye.current.y, wantY, ek), lerp(eye.current.z, wantZ, ek));
    // While walking, follow the body exactly sideways (only smooth the height).
    if (!sitting && !seated) eye.current.set(wantX, eye.current.y, wantZ);
    cam.rotation.order = 'YXZ';
    cam.rotation.set(look.pitch, look.yaw, 0);
    cam.position.copy(eye.current);

    // A gentle head bob while walking, and a slightly wider view when running.
    const mv = motion.current;
    const speed = dt > 0 && mv.has ? Math.hypot(pos.x - mv.x, pos.z - mv.z) / dt : 0;
    mv.x = pos.x;
    mv.z = pos.z;
    mv.has = true;
    mv.speed += (Math.min(speed, 6) - mv.speed) * damp(8, dt);
    if (!sitting && !seated && !reducedMotion) {
      mv.phase += mv.speed * dt * 4.4;
      const amount = Math.min(mv.speed / 1.7, 1.4);
      cam.position.y += Math.sin(mv.phase * 2) * 0.022 * amount;
      cam.rotation.z = Math.sin(mv.phase) * 0.006 * amount;
    }
    setFov(cam, mv.speed > 2.6 ? 5 : 0, dt);

    // Showing your move: wave, clap or cheer step the camera out over your
    // shoulder (or in front of your seat); dancing swings it round to face you.
    let kind: ShowKind | null = null;
    if (inStudio) kind = 'studio';
    else if (dancing.current) kind = 'dance';
    else if (gesture === 5 || (gesture >= 1 && gesture <= 3)) kind = sitting ? 'seated' : 'gesture';
    // Hold the view a moment after a gesture ends, so you see it finish.
    if (kind) {
      sh.kind = kind;
      sh.until = now + (kind === 'dance' || kind === 'studio' ? 0 : 700);
    } else if (now < sh.until) {
      kind = sh.kind;
    }
    if (inStudio) sh.until = 0;
    sh.k += ((kind ? 1 : 0) - sh.k) * damp(kind ? 3.2 : 4.2, dt);
    if (sh.k < 0.001) sh.k = 0;
    const out = sh.k * sh.k * (3 - 2 * sh.k);
    selfView.head = out > 0.2;
    frameView(cam, state.size.width, state.size.height, inStudio && !selfie.now ? besideLook(state.size.width, state.size.height) : null, damp(6, dt));
    if (out > 0) {
      const bx = sitting ? sitting.x : pos.x;
      const bz = sitting ? sitting.z : pos.z;
      const by = sitting ? 0 : floorY;
      const v = showCamera(sh.kind, bx, by, bz, yaw, wrapAngle(look.yaw - sh.danceLook), sitting ? sitting.height : 0);
      cam.updateMatrixWorld();
      cam.getWorldDirection(scratch.fwd);
      const fx = cam.position.x + scratch.fwd.x * 4;
      const fy = cam.position.y + scratch.fwd.y * 4;
      const fz = cam.position.z + scratch.fwd.z * 4;
      cam.position.set(lerp(cam.position.x, v[0], out), lerp(cam.position.y, v[1], out), lerp(cam.position.z, v[2], out));
      cam.lookAt(lerp(fx, v[3], out), lerp(fy, v[4], out), lerp(fz, v[5], out));
    }
    cam.updateMatrixWorld();

    // Your body: where you stand (or sit), doing what everyone else sees.
    const sb = selfBody.current;
    if (sb) {
      sb.visible = true;
      if (sitting) sb.position.set(sitting.x, canoe ? sitting.height - CANOE_SIT : 0, sitting.z);
      else sb.position.set(pos.x, floorY, pos.z);
      sb.rotation.set(0, yaw, 0);
    }
    const fig = selfFig.current;
    fig.a = sitting ? 's' : running ? 'r' : walking ? 'w' : 'i';
    fig.h = sitting ? (canoe ? CANOE_SIT : sitting.height) : 0;
    fig.g = gesture;
    fig.e = gesture === 1;
    fig.m = dancing.current;
    fig.k = danceStyle.current;
    // In first person the drink is drawn in front of the camera; once the
    // camera steps out, your character holds it instead.
    fig.d = drink.current && out > 0.5;

    // In a selfie: everyone leans in, and the view is the camera's.
    const snap = selfie.now;
    const spot = snap && (canoe || !isCanoeSeat(snap.seat)) ? placeOf(snap, userId, now, state.clock.elapsedTime) : null;
    if (snap && spot && sb) {
      const l = lensOf(snap, now, state.clock.elapsedTime);
      sb.position.set(spot.x, spot.y - (spot.sit ? CANOE_SIT : 0), spot.z);
      sb.rotation.set(0, spot.r, 0);
      fig.a = spot.sit ? 's' : 'i'; fig.h = spot.sit ? CANOE_SIT : 0; fig.g = 0; fig.m = false; fig.d = false;
      fig.pose = { peace: spot.peace, sign: selfie.now?.pose, low: !spot.sit, time: state.clock.elapsedTime, hold: spot.hold, lens: lens.set(l.x, l.y, l.z), lean: spot.lean, tilt: spot.tilt };
      selfView.head = true;
      cam.position.copy(lens);
      cam.lookAt(l.tx, l.ty, l.tz);
      const pc = cam as THREE.PerspectiveCamera;
      pc.fov = screenFov(state.size.width, state.size.height);
      pc.updateProjectionMatrix();
      cam.updateMatrixWorld();
    } else fig.pose = null;

    // The drink in hand, lower right of the view.
    if (mug.current) {
      mug.current.visible = drink.current && out < 0.5 && !spot;
      if (drink.current) {
        // Keep the drink inside the view on any screen shape: a fixed offset fell
        // off the bottom of wide screens (their view is short) and the right edge of tall ones.
        const pc = cam as THREE.PerspectiveCamera;
        const tanV = pc.isPerspectiveCamera ? Math.tan((pc.fov * Math.PI) / 360) : 0.7;
        const tanH = tanV * (pc.isPerspectiveCamera && pc.aspect > 0 ? pc.aspect : 1);
        scratch.mug.set(Math.min(MUG_OFFSET.x, tanH * -MUG_OFFSET.z * 0.5), -Math.min(-MUG_OFFSET.y, tanV * -MUG_OFFSET.z * 0.6), MUG_OFFSET.z);
        scratch.mug.applyQuaternion(cam.quaternion).add(cam.position);
        mug.current.position.copy(scratch.mug);
        mug.current.quaternion.copy(cam.quaternion);
      }
    }

    // In the look studio, taps and drags only turn the view.
    if (inStudio) {
      look.tap = null;
      target.current = null;
    }
    // A tap on someone opens their card; anywhere else on the floor walks there.
    if (look.tap) {
      const t = look.tap;
      look.tap = null;
      const rect = state.gl.domElement.getBoundingClientRect();
      const person = tapPerson.current ? personUnder(t.x - rect.left, t.y - rect.top, rect.width, rect.height, cam, samples.current, now) : null;
      if (person) {
        tapPerson.current?.(person);
      } else if (!sitting && !t.aim) {
        scratch.ndc.set(((t.x - rect.left) / rect.width) * 2 - 1, -((t.y - rect.top) / rect.height) * 2 + 1);
        scratch.ray.setFromCamera(scratch.ndc, cam);
        const ray = scratch.ray.ray;
        let hit = ray.intersectPlane(FLOOR, scratch.hit);
        // Outside, a tap stops at the first thing it touches: tapping a bench
        // seats you there, tapping a wall walks you up to it, not past it.
        let reach = 0.75;
        if (isOutside(pos.x)) {
          const t = touchOutside(ray.origin.x, ray.origin.y, ray.origin.z, ray.direction.x, ray.direction.y, ray.direction.z);
          hit = t ? scratch.hit.set(t.x, 0, t.z) : null;
          if (t?.solid) reach = 1.1;
        }
        if (hit && hit.distanceTo(cam.position) < 30) {
          // Tapped a free seat? Walk to it and sit down when there.
          const chosen = nearestFreeSeat(SEATS, hit.x, hit.z, occupied.current.ids, reach);
          if (chosen) {
            const via = walkRoute(pos.x, pos.z, chosen.exitX, chosen.exitZ);
            target.current = { x: chosen.exitX, z: chosen.exitZ, until: now + walkTime(pos.x, pos.z, via, chosen.exitX, chosen.exitZ), seat: chosen, via, lead: { yaw: look.yaw, hold: 0 } };
          } else {
            const [x, z] = clampWalkTarget(hit.x, hit.z);
            const via = walkRoute(pos.x, pos.z, x, z);
            target.current = { x, z, until: now + walkTime(pos.x, pos.z, via, x, z), via, lead: { yaw: look.yaw, hold: 0 } };
          }
        }
      }
    }

    // "Take me there" buttons.
    if (acts.walkTo) {
      const w = acts.walkTo;
      acts.walkTo = null;
      if (!sitting && !inStudio) {
        const [x, z] = clampWalkTarget(w.x, w.z);
        const via = walkRoute(pos.x, pos.z, x, z);
        target.current = { x, z, until: now + 6000 + walkTime(pos.x, pos.z, via, x, z), face: w.face, pitch: w.pitch, via, lead: { yaw: look.yaw, hold: 0, level: true } };
      }
    }

    // Steer toward the target with a virtual joystick until close enough.
    const goal = target.current;
    // Round a corner: on to the next one.
    if (goal && goal.via.length && Math.hypot(goal.via[0].x - pos.x, goal.via[0].z - pos.z) < 0.55) goal.via.shift();
    if (goal && !sitting) {
      const next = goal.via[0] ?? goal;
      const dx = next.x - pos.x;
      const dz = next.z - pos.z;
      const toSeat = goal.seat ? Math.hypot(goal.seat.x - pos.x, goal.seat.z - pos.z) : Infinity;
      const last = goal.via.length === 0;
      if (last && goal.seat && (Math.hypot(dx, dz) < 0.45 || toSeat < 1.05) && !occupied.current.ids.has(goal.seat.id)) {
        sitOn(goal.seat);
      } else if (useJoystickStore.getState().joystickActive || now > goal.until || (last && Math.hypot(dx, dz) < STOP_DISTANCE)) {
        // Arrived somewhere a button sent you: turn to face what you came for.
        if (goal.face && last && Math.hypot(dx, dz) < 1.2 && !useJoystickStore.getState().joystickActive) {
          turnTo.current = { yaw: yawToward(pos.x, pos.z, goal.face.x, goal.face.z), pitch: goal.pitch ?? 0 };
        }
        stopSteering();
      } else {
        // Look where you are going, the way anyone walking does. Look around
        // yourself and the view is yours; a moment after you let go, it turns
        // back to the path.
        const lead = goal.lead;
        if (Math.abs(wrapAngle(look.yaw - lead.yaw)) > 0.02) lead.hold = now + 1400;
        if (now > lead.hold) {
          // aim a few steps ahead, so corners are rounded and never jerked
          const far = goal.via.slice(0, 4).find((c) => Math.hypot(c.x - pos.x, c.z - pos.z) > 3) ?? (goal.via.length > 3 ? goal.via[3] : goal);
          const fd = Math.hypot(far.x - pos.x, far.z - pos.z);
          if (fd > 0.7) {
            const off = wrapAngle(yawToward(pos.x, pos.z, far.x, far.z) - look.yaw);
            look.yaw += Math.max(-2.8 * dt, Math.min(2.8 * dt, off * damp(4.2, dt)));
          }
          if (lead.level) look.pitch += (0.02 - look.pitch) * damp(1.4, dt);
        }
        lead.yaw = look.yaw;
        cam.getWorldDirection(scratch.fwd);
        ctl.setMovement({ joystick: joystickToward(dx, dz, scratch.fwd.x, scratch.fwd.z) });
        steering.current = true;
      }
    } else if (steering.current) {
      stopSteering();
    }

    // Turning to face a place you walked to (eased, so it does not jump).
    const turn = turnTo.current;
    if (turn) {
      const k = damp(5, dt);
      const dy = wrapAngle(turn.yaw - look.yaw);
      look.yaw += dy * k;
      look.pitch += (turn.pitch - look.pitch) * k;
      if (Math.abs(dy) < 0.01 && Math.abs(turn.pitch - look.pitch) < 0.01) turnTo.current = null;
    }

    // Watching your lantern rise. Any drag, step or walk of your own ends it.
    if (acts.watch) {
      const age = (now - acts.watch.at) / 1000;
      const w = watched.current;
      const moved = w && (Math.abs(wrapAngle(look.yaw - w.yaw)) > 0.004 || Math.abs(look.pitch - w.pitch) > 0.004);
      if (moved || age > WATCH_FOR || walking || target.current || turnTo.current || inStudio) {
        acts.watch = null;
        watched.current = null;
      } else {
        const p = lanternAt(acts.watch, age);
        const dx = p.x - cam.position.x;
        const dz = p.z - cam.position.z;
        const flat = Math.hypot(dx, dz);
        // eases in as it fills, and lets go softly at the end
        const k = damp(2.2 * Math.min(1, age / 2) * Math.min(1, (WATCH_FOR - age) / 3), dt);
        if (flat > 0.8) look.yaw += wrapAngle(yawToward(cam.position.x, cam.position.z, p.x, p.z) - look.yaw) * k;
        look.pitch += (Math.min(0.95, Math.atan2(p.y + 0.2 - cam.position.y, flat)) - look.pitch) * k;
        watched.current = { yaw: look.yaw, pitch: look.pitch };
      }
    }

    // In the look studio, a soft light on you from the camera's side.
    if (fill.current) {
      fill.current.intensity = inStudio ? 9 : 0;
      if (inStudio) fill.current.position.copy(cam.position).add(scratch.up);
    }

    // Tell the buttons what to offer, only when something changes.
    const nearSeat = sitting ? null : nearestFreeSeat(SEATS, pos.x, pos.z, occupied.current.ids, seatReach(pos.x, pos.z));
    const canSit = !!nearSeat;
    const near = sitting ? null : stationNear(pos.x, pos.z)?.id ?? null;

    // A soft ring marks the seat that Sit (or E) would take.
    const r = ring.current;
    if (r) {
      r.visible = !!nearSeat;
      if (nearSeat) {
        r.position.set(nearSeat.x, nearSeat.height + 0.03, nearSeat.z);
        const pulse = 1 + Math.sin(now / 260) * 0.06;
        r.scale.set(pulse, pulse, pulse);
      }
    }

    // Tell the screen wall where we are.
    const me = selfRef.current;
    me.x = sitting ? sitting.x : pos.x;
    me.z = sitting ? sitting.z : pos.z;
    me.dancing = dancing.current;
    me.studio = inStudio;
    me.gesture = gesture;
    const st = status.current;
    if (st.canSit !== canSit || st.seated !== !!sitting || st.atBar !== atBar || st.drink !== drink.current || st.dancing !== dancing.current || st.danceStyle !== danceStyle.current || st.station !== near || st.canoe !== canoe) {
      status.current = { canSit, seated: !!sitting, atBar, drink: drink.current, dancing: dancing.current, danceStyle: danceStyle.current, station: near, canoe };
      onStatus(status.current);
    }

    // Send the pose a few times a second while moving, and a heartbeat when still.
    if (now - sent.current.at < POSE_SEND_MS) return;
    const pose = sitting
      ? encodePose(sitting.x, sitting.z, sitting.r, 's', { drink: drink.current, gesture: spot ? 5 : gesture, seatHeight: sitting.height, canoe: canoes.aboardAs() })
      : encodePose(pos.x, pos.z, bodyYawFromCamera(look.yaw), running ? 'r' : walking ? 'w' : 'i', {
        drink: drink.current, gesture, dance: dancing.current, danceStyle: danceStyle.current,
      });
    // turning round in the canoe is told a few times on the way
    if (canoes.turned !== turnedAt.current.round) turnedAt.current = { round: canoes.turned, until: now + 1500 };
    if (worthSending(sent.current, pose, now, canoe === 'riding' && now > turnedAt.current.until)) {
      onPose(pose);
      sent.current.pose = pose; sent.current.at = now;
    }
  });

  return (
    <>
      <BVHEcctrl
        ref={api}
        position={[spawn[0], PLAYER_CENTER_Y + 0.3, spawn[1]]}
        colliderCapsuleArgs={PLAYER_CAPSULE}
        delay={0.3}
        maxWalkSpeed={1.7 * stride}
        maxRunSpeed={Math.min(4 * stride, 11)}
        acceleration={30 * stride}
        deceleration={20 * stride}
        jumpVel={0}
        paused={seated || inGame || studio || posing}
      />
      {/* your own body (its head hidden while you look out through it) */}
      <group ref={selfBody} visible={false}>
        <Character id={userId} stateRef={selfFig} extras={SELF_EXTRAS} look={look} />
      </group>
      {/* marks the seat you would sit on */}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={10}>
        <ringGeometry args={[0.36, 0.42, 40]} />
        <meshBasicMaterial color={SEAT_RING_COLOR} transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* a soft light on you in the look studio (always there, so turning it on never rebuilds the lighting) */}
      <pointLight ref={fill} intensity={0} distance={7} decay={2} color="#ffe6d2" />
      {/* your own drink, drawn in front of the camera */}
      <group ref={mug} visible={false} scale={0.8}>
        {houseGlass ? <primitive object={houseGlass} /> : (
          <>
          <mesh renderOrder={20}>
            <cylinderGeometry args={[0.045, 0.04, 0.1, 20]} />
            <meshStandardMaterial color="#d9cfc2" roughness={0.45} />
          </mesh>
          <mesh position={[0.055, 0, 0]} rotation={[0, 0, Math.PI / 2]} renderOrder={20}>
            <torusGeometry args={[0.025, 0.008, 8, 16]} />
            <meshStandardMaterial color="#d9cfc2" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.046, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={20}>
            <circleGeometry args={[0.04, 18]} />
            <meshStandardMaterial color="#3a2214" roughness={0.15} />
          </mesh>
          </>
        )}
        <mesh position={[-0.005, -0.07, 0.01]} rotation={[0.3, 0, 0.2]} renderOrder={20}>
          <capsuleGeometry args={[0.035, 0.08, 4, 10]} />
          <meshStandardMaterial color="#c68e68" roughness={0.55} />
        </mesh>
      </group>
    </>
  );
}
