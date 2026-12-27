'use client';
// The 3D lobby. Loaded only on /lobby, only after the access check passes
// (see page.tsx), so three.js never ships to any other page.

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { KeyboardControls, useProgress } from '@react-three/drei';
import { Joystick } from 'bvhecctrl';
import { Club, ClubColliders, type Quality, type SelfState } from './Club';
import { Effects } from './Effects';
import { LocalPlayer, type PlayerActions, type PlayerStatus } from './LocalPlayer';
import { RemotePlayers } from './RemotePlayers';
import { MitypeHost, mitypeHear, mitypeHold, mitypeInvited, mitypeWaved } from './ClubMitype';
import { isMitypeId, mitypeId } from './mitypeNpc';
import { TestBots, testBotsWanted } from './TestBots';
import { GardenLights } from './GardenLights';
import { SceneWarm } from './SceneWarm';
import { leanLights } from './leanLights';
import { oneSurface } from './oneSurface';
import { usePhoneManners } from './usePhoneManners';
import { PictureLost, PictureWatch } from './PictureGuard';
import { Steady, type World } from './Steady';
import { COARSEST, graphicsHere, lighter } from './device';
import { isConsole } from './drew';
import { LookLayer, type LookState } from './LookLayer';
import { useLobbyChannel } from './useLobbyChannel';
import { MusicControls } from './MusicControls';
import { ChatBar, ChatLog, MicButton, type ChatLine } from './Social';
import { LookStudio } from './LookStudio';
import { WOMEN, defaultLook, type Look } from './avatarLook';
import { LobbyVoice, type MicState } from './lobbyVoice';
import { music } from './lobbyAudio';
import { onUserGesture } from './audioUnlock';
import { GamesScene, useGameStore, useHouse, useTables, type GameSession, type GameView } from './games/Games';
import { GameHud } from './games/GameHud';
import { GAME_NAMES } from './games/stations';
import { noAim, type YardAimRef } from './games/yardAim';
import { isYard } from './games/yardPhysics';
import { HOUSE, stationById, type GameStore, type TableState } from './games/gameStore';
import type { PoolAim } from './games/Pool3D';
import type { DartAim } from './games/Darts3D';
import type { BowlAim } from './games/Bowling3D';
import { BakedShadows } from './BakedShadows';
import { CHAT_GAP_MS, DANCES, ROOM, cleanChat, isOutside, spawnFor, tagText, withinChat, wrapAngle, yawToward } from './lobbyMath';
import { setMoving, staleMs } from './crowd';
import { useRouter } from 'next/navigation';
import { flickerNeonOn } from './Club';
import { DjTagSwitch, staffSay, staffServe, staffWave } from './ClubStaff';
import { CupsLayer } from './CupsLayer';
import { cupNear, placeCup, servedSpot, withCup, type Cup, type CupKind } from './clubCups';
import { say, setStaffSilent, spoken, startClubVoice } from './clubVoice';
import { isAtBar } from './clubLayout';
import type { Sky } from './WishLanterns';
import { WISH_GAP_MS, cleanWish, lanternFrom, withLantern, type Lantern } from './wishes';
import { WISH_STAND, inWishCircle } from './gardenLayout';
import { gardenSound } from './gardenAudio';
import { PERKS } from './clubPerks';
import { canoes, CANOE_SEATS, rideAlong } from './canoes';
import { CanoeHud } from './CanoeHud';
import { SelfieCam } from './SelfieCam';
import { SelfieHud, finishPhoto } from './SelfieHud';
import { COUNT_MS, SPOTS, isPose, plan, planStanding, selfie, selfieFrom, spotNear, type Selfie, type SelfiePose } from './selfie';
import { forest } from './forestState';
import { showerOn } from './nightSky';
import { DOCK, inCanoe, inForest } from './forestPath';
import { FirstVisitGuide, Leaderboard, TriviaBoard } from './ClubExtras';
import { ClubMenu, DRINK_MENU, DrinkMenu, Greeting, PersonCard, Toasts, WishPanel, type DrinkChoice, type Toast } from './ClubSocial';
import { TriviaPanel, useTrivia } from './TriviaGame';
import {
  EMPTY_BOARD, accountOf, blockMember, ensureConversation, loadBoard, loadMitypeId, recordGame, recordVisit, reportMember, type Board,
} from './clubData';
import { earned, newlyEarned, type ClubStats } from './clubPerks';
import { eventStatus, startsInText } from './clubEvents';
import { GUIDE_MS, boothAt, canHear } from './socialMath';
import { resultFor } from './games/results';
import { gameOver } from './games/gameStore';
import { LANE_FOUL_Z, LANE_XS } from './games/stations';
import type { TagStyle } from './Social';
import type { RemoteSample } from './useLobbyChannel';

// The terrace outside is its own download, fetched once the club is up. If it
// cannot load, the club carries on without it.
type GardenModule = { default: (props: {
  quality: Quality; selfRef: React.MutableRefObject<SelfState>; sky: React.MutableRefObject<Sky>; onReady?: () => void;
  store: GameStore; session: GameSession | null; gameView: React.MutableRefObject<GameView>; aim: YardAimRef; onRolling: (id: string, rolling: boolean) => void;
}) => React.ReactNode };
/** The forest beyond the garden gate: fetched only once someone steps outside. */
// before any material is made
leanLights();
oneSurface();

type ForestModule = { default: (props: { quality: Quality; built: Quality; selfRef: React.MutableRefObject<SelfState> }) => React.ReactNode };
const Forest = lazy((): Promise<ForestModule> => import('./Forest').catch((): ForestModule => { forest.failed = true; return { default: () => null }; }));
/** If the garden cannot load, the club opens without it. */
function NoGarden({ onReady }: { onReady?: () => void }) {
  useEffect(() => { onReady?.(); }, [onReady]);
  return null;
}
const loadGarden = (): Promise<GardenModule> => import('./Garden').catch(() => ({ default: NoGarden }));
const Garden = lazy(loadGarden);

const TOUCH_TIPS = [
  'Drag anywhere to look around.',
  'Use the circle, or tap the floor, to walk.',
  'Tap a seat to go sit there. Walk up to the bar to order a drink from Bunny.',
  'Open Moves to wave, cheer or dance.',
  'Tap someone to see their profile, wave or message them.',
  'Walk up to a game in the game room, or trashcan pong, cornhole and horseshoes in the garden, to play.',
  'Step out the garden door to sit by the fire, or follow the path to the wish circle and light a lantern.',
  'Go through the garden gate and follow the boardwalk. At the dock, take a seat in a canoe.',
];
const DESKTOP_TIPS = [
  'Click to look around. Esc lets go of the mouse.',
  'WASD or the arrow keys walk. Hold Shift to run.',
  'E sits on the nearest seat. F orders a drink at the bar, or puts it down and picks it up.',
  'Open Moves to wave, cheer or dance (G, C, V and H).',
  'Aim at someone and click to see their profile, wave or message them.',
  'Walk up to a game in the game room, or trashcan pong, cornhole and horseshoes in the garden, to play.',
  'Step out the garden door to sit by the fire, or follow the path to the wish circle and light a lantern.',
  'Go through the garden gate and follow the boardwalk. At the dock, press E to take a seat in a canoe.',
];

/** Where the "take me there" buttons walk you. */
const PLACES = {
  // in front of the stage, far enough back to read the big screen
  stage: { x: 0, z: -0.6, face: { x: 0, z: -8.8 }, pitch: 0.16 },
  // at the counter, facing Bunny
  bar: { x: -8.0, z: 0.6, face: { x: -10.9, z: 0.6 }, pitch: 0.02 },
  // at the lanes, looking down them
  games: { x: (LANE_XS[0] + LANE_XS[1]) / 2, z: LANE_FOUL_Z + 1.5, face: { x: (LANE_XS[0] + LANE_XS[1]) / 2, z: 9 }, pitch: 0 },
  // just past the door, looking across to the fire
  terrace: { x: 14.6, z: 0.2, face: { x: 23, z: -2.2 }, pitch: 0.04 },
  // on the star in the wish circle, facing the stand of lanterns
  // at the garden gate, looking down the boardwalk
  walk: { x: 30.15, z: 10.6, face: { x: 30.3, z: 18 }, pitch: 0.03 },
  // all the way along the boardwalk to the canoes
  dock: { x: 32.2, z: 88.95, face: { x: 37, z: 92.6 }, pitch: -0.2 },
  wish: { x: 35.4, z: 0.35, face: { x: WISH_STAND.x, z: WISH_STAND.z }, pitch: -0.04 },
} as const;
type Place = keyof typeof PLACES;

const WELCOMED_KEY = 'seven-oaks-welcomed';
function welcomedBefore(): boolean {
  try { return window.localStorage.getItem(WELCOMED_KEY) === '1'; } catch { return true; }
}
/** Seconds between waves (or game invites) to the same person. */
const NUDGE_GAP_MS = 10000;
let toastSeq = 0;

/** Picks up (true) or puts down (false) the drink in your hand (read by LocalPlayer on the next frame). */
function holdDrink(acts: PlayerActions, on: boolean) {
  acts.drinkSet = on;
}
let cupSeq = 0;
const newCupId = () => `${Date.now().toString(36)}${(++cupSeq).toString(36)}`;
/** How long Bunny takes to pour before the drink slides onto the counter. */
const POUR_MS = 1400;

/** At the counter: Bunny says hello, and you can order (the same spot where a drink can be picked up). */
const nearBar = isAtBar;
/** Bunny says hello again only after this long. */
const BUNNY_AGAIN_MS = 45000;

/** A lantern lit a couple of steps in front of you, turned so your writing faces you. */
function lanternAhead(x: number, z: number, yaw: number, id: string): Lantern {
  // facing the stand: lift off beside it, clear of its roof
  const toStand = yawToward(x, z, WISH_STAND.x, WISH_STAND.z);
  const off = wrapAngle(yaw - toStand);
  const way = Math.abs(off) < 0.85 && Math.hypot(WISH_STAND.x - x, WISH_STAND.z - z) < 5 ? toStand + (off < 0 ? -0.85 : 0.85) : yaw;
  const lx = x - Math.sin(way) * 2;
  const lz = z - Math.cos(way) * 2;
  const turn = ((way % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return { id: `${id}-${Date.now()}`, from: id, x: lx, y: 1.2, z: lz, seed: turn / (Math.PI * 2), at: performance.now(), mine: true };
}

/** Turns your view gently to follow your lantern up (read by LocalPlayer). */
function watchLantern(acts: PlayerActions, l: Lantern) { acts.watch = l; }

/** Asks your character to walk somewhere (read by LocalPlayer on the next frame). */
function requestWalk(acts: PlayerActions, place: Place) {
  const p = PLACES[place];
  acts.walkTo = { x: p.x, z: p.z, face: p.face, pitch: p.pitch };
}

/** Checking every shader for mistakes makes the browser wait for each one. That is for building the club, not for visiting it. */
function trustShaders({ gl }: { gl: THREE.WebGLRenderer }) { if (process.env.NODE_ENV === 'production') gl.debug.checkShaderErrors = false; }

/** Turns you round in your canoe seat, or back again. */
function turnInSeat(round: boolean) { canoes.turned = round; }

/** Everyone in the canoe reads the selfie from here (see selfie.ts). */
function setSelfie(s: Selfie | null) { selfie.now = s; if (!s) selfie.card = false; }
function setCard(on: boolean) { selfie.card = on; }
/** Sits you in a friend's canoe, wherever you are. */
function goToSeat(acts: PlayerActions, id: string) { acts.walkTo = null; acts.takeSeat = id; }
function callForest(on: boolean) { forest.called = on; }

/** Sits down, or stands up again (read by LocalPlayer on the next frame). */
function requestSeat(acts: PlayerActions) { acts.sitRequest = true; }

/** How long each gesture plays (wave, clap, cheer), in ms. */
const GESTURE_MS = [0, 2600, 3200, 3000, 2600, 3600];
/** How long a speech bubble stays up. */
const BUBBLE_MS = 7000;

/** Who hears whom: a canoe is private, and so are the booths. */
function hears(id: string, them: { x: number; z: number }, me: { x: number; z: number }): boolean {
  return canoes.taken || canoes.seatHeld(id) ? canoes.together(id) : canHear(them.x, them.z, me.x, me.z);
}

/** Tells the voice engine a few times a second who is near. */
function VoiceDriver({ voice, samples, selfRef }: {
  voice: LobbyVoice;
  samples: React.MutableRefObject<Map<string, RemoteSample>>;
  selfRef: React.MutableRefObject<SelfState>;
}) {
  // A timer, not the frame loop: browsers pause the frame loop in a hidden
  // tab, and voice should keep working while someone looks at another tab.
  useEffect(() => {
    const tick = () => {
      const now = performance.now();
      const me = selfRef.current;
      const people: Array<{ id: string; distance: number; hear: boolean }> = [];
      let moving = 1;
      for (const [id, s] of samples.current) {
        if (now - s.at > staleMs() || isMitypeId(id)) continue;
        rideAlong(id, s, now);
        if (s.pose.a === 'w' || s.pose.a === 'r') moving++;
        people.push({ id, distance: Math.hypot(s.pose.x - me.x, s.pose.z - me.z), hear: hears(id, s.pose, me) });
      }
      setMoving(moving);
      voice.update(people);
      // the forest feels who is near, and your canoe's lamps warm while someone aboard talks
      const wood = inForest(me.x, me.z);
      const near: Array<[number, number]> = [];
      let talk = voice.micState === 'on' && voice.micLevel() > 0.12 ? 1 : 0;
      if (wood) {
        for (const p of people) {
          const s = samples.current.get(p.id);
          if (!s || p.distance > 14 || !inForest(s.pose.x, s.pose.z)) continue;
          if (near.length < 3) near.push([s.pose.x, s.pose.z]);
          if (p.distance < 5 && voice.speaking(p.id)) talk = 1;
        }
      }
      tellForest(near, wood ? talk : 0);
    };
    const timer = window.setInterval(tick, 400);
    return () => window.clearInterval(timer);
  }, [voice, samples, selfRef]);
  return null;
}

/** What the forest needs to know about people (read by Forest and Canoes3D). */
function tellForest(near: Array<[number, number]>, talk: number) { forest.near = near; forest.talk = talk; }

/** Local testing only: lets a test measure the scene from the console. */
function DevHook() {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const setDpr = useThree((s) => s.setDpr);
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    Object.assign(window, { __lobbyScene: scene, __lobbyCamera: camera, __lobbyGl: gl, __lobbySetDpr: setDpr, __THREE: THREE });
  }, [scene, camera, gl, setDpr]);
  // window.__devCam = [x, y, z, tx, ty, tz] holds the camera still for close looks.
  useFrame(({ camera: cam }) => {
    if (process.env.NODE_ENV === 'production') return;
    const v = (window as unknown as { __devCam?: number[] }).__devCam;
    if (!v || v.length < 6) return;
    cam.position.set(v[0], v[1], v[2]);
    cam.lookAt(v[3], v[4], v[5]);
    // after the player's camera (0), before the effects draw the frame (1)
  }, 0.9);
  return null;
}

/** Mounts once everything above it in the scene has loaded. */
function SceneReady({ onReady }: { onReady: () => void }) {
  useEffect(() => { onReady(); }, [onReady]);
  return null;
}

function startGesture(acts: PlayerActions, gesture: number) {
  acts.gesture = gesture;
  acts.gestureUntil = performance.now() + GESTURE_MS[gesture];
}

const KEYS = [
  { name: 'forward', keys: ['ArrowUp', 'KeyW'] },
  { name: 'backward', keys: ['ArrowDown', 'KeyS'] },
  { name: 'leftward', keys: ['ArrowLeft', 'KeyA'] },
  { name: 'rightward', keys: ['ArrowRight', 'KeyD'] },
  { name: 'run', keys: ['ShiftLeft', 'ShiftRight'] },
];

// Set once someone has closed the first visit tips.
const TIPS_KEY = 'mitype-lobby-tips-seen';

function tipsSeen(): boolean {
  try { return window.localStorage.getItem(TIPS_KEY) === '1'; } catch { return false; }
}

/** Dots per point of this screen. */
const screenRatio = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio);

function isTouchFirst(): boolean {
  try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; }
}

/** Phones start on the lighter look. Locally, /lobby?quality=low previews it on a computer. */
// (a new name: what a device could manage before the club was made lighter says little now)
const SHARP_KEY = 'seven_oaks_sharp_3';
/** Screen dots per point (1 to 2), in the club with its terrace and in the forest: they ask very different things of a graphics card. */
interface Sharps { club: number; forest: number }
/** A computer on the light look remembers its own, apart from the full one. */
const sharpKey = (quality: Quality) => (quality === 'low' && !isTouchFirst() ? `${SHARP_KEY}_light` : SHARP_KEY);
/** How finely this device drew each of them last time. */
function startingSharpness(quality: Quality): Sharps {
  const out = { club: 1.5, forest: 1.25 };
  if (quality === 'low' && !isTouchFirst()) Object.assign(out, graphicsHere() === 'none' ? { club: COARSEST, forest: COARSEST } : { club: 1, forest: 0.85 });
  try {
    const [club, wood] = (window.localStorage.getItem(sharpKey(quality)) ?? '').split(' ').map(Number);
    if (club >= COARSEST && club <= 2) out.club = club;
    if (wood >= COARSEST && wood <= 2) out.forest = wood;
  } catch { /* ignore */ }
  return out;
}
function saveSharpness(quality: Quality, v: Sharps) {
  try { window.localStorage.setItem(sharpKey(quality), `${v.club.toFixed(2)} ${v.forest.toFixed(2)}`); } catch { /* ignore */ }
}

/** Set when this computer could not carry the full look; it opens on the light one for a month, then tries again. */
const LIGHT_KEY = 'seven_oaks_light';
const LIGHT_FOR = 30 * 24 * 3600 * 1000;
function wantsLight(): boolean {
  try { const at = Number(window.localStorage.getItem(LIGHT_KEY)); return at > 0 && Math.abs(Date.now() - at) < LIGHT_FOR; } catch { return false; }
}
function rememberLight() {
  try { window.localStorage.setItem(LIGHT_KEY, String(Date.now())); } catch { /* ignore */ }
}

function startingQuality(): Quality {
  if (process.env.NODE_ENV !== 'production') {
    const q = new URLSearchParams(window.location.search).get('quality');
    if (q === 'low' || q === 'high') return q;
  }
  return isTouchFirst() || isConsole(navigator.userAgent) || wantsLight() || graphicsHere() !== 'big' ? 'low' : 'high';
}

// The joystick only accepts inline styles. These colors are written as
// rgba() values the Signal theme does not rewrite.
const JOYSTICK_WRAPPER: React.CSSProperties = {
  left: 'calc(env(safe-area-inset-left) + 6px)',
  bottom: 'calc(env(safe-area-inset-bottom) + 6px)',
  width: '150px',
  height: '150px',
  zIndex: 20,
};
const JOYSTICK_BASE: React.CSSProperties = {
  width: '96px',
  height: '96px',
  background: 'rgba(255, 248, 236, 0.16)',
  border: '2px solid rgba(255, 214, 170, 0.6)',
};
const JOYSTICK_KNOB: React.CSSProperties = {
  width: '52px',
  height: '52px',
  background: 'rgba(255, 248, 236, 0.92)',
  boxShadow: '0 2px 8px rgba(26, 18, 8, 0.35)',
};

interface Props {
  userId: string;
  username: string;
  blocked: ReadonlySet<string>;
  /** The look saved on this member's account, or null if they have never chosen one. */
  savedLook: Look | null;
}

export default function LobbyScene({ userId, username, blocked, savedLook }: Props) {
  // Your look: the saved one (shared with everyone), and while the studio is
  // open a draft that only your own character wears until you save.
  const [look, setLook] = useState<Look>(() => savedLook ?? defaultLook(userId));
  const [draft, setDraft] = useState<Look | null>(null);
  const [firstLook, setFirstLook] = useState(!savedLook);
  const [studio, setStudio] = useState(!savedLook);
  const studioRef = useRef(studio);
  useEffect(() => { studioRef.current = studio; }, [studio]);
  const openStudio = () => { setDraft(look); setStudio(true); };
  const closeStudio = () => { setDraft(null); setStudio(false); };
  const lookSaved = (l: Look) => { setLook(l); setDraft(null); setStudio(false); setFirstLook(false); };

  // --- Seven Oaks: pop-ups ---
  const [toasts, setToasts] = useState<Toast[]>([]);
  const closeToast = useCallback((key: string) => setToasts((t) => t.filter((x) => x.key !== key)), []);
  const addToast = useCallback((t: Omit<Toast, 'key'>, ms = 6500) => {
    const key = `t${++toastSeq}`;
    setToasts((list) => [...list.slice(-3), { ...t, key }]);
    window.setTimeout(() => setToasts((list) => list.filter((x) => x.key !== key)), ms);
  }, []);
  const onArrive = useCallback((_id: string, name: string) => {
    addToast({ text: `${tagText(name)} entered the club` }, 5000);
    staffWave('host', 3000);
    staffSay('host', `Welcome, ${tagText(name)}!`, 5000);
  }, [addToast]);

  // People blocked from inside the club, on top of the account's block list.
  const [alsoBlocked, setAlsoBlocked] = useState<ReadonlySet<string>>(() => new Set());
  const allBlocked = useMemo(() => (alsoBlocked.size ? new Set([...blocked, ...alsoBlocked]) : blocked), [blocked, alsoBlocked]);
  // Your cups: drinks Bunny served on the counter, and drinks you put down (see clubCups.ts).
  const [myCups, setMyCups] = useState<Cup[]>([]);
  const { status: link, peers, names, looks, cupsOf, samples, sendPose, sendGame, onGame, retry } = useLobbyChannel(userId, allBlocked, look, onArrive, myCups);
  const spawn = useMemo(() => spawnFor(userId), [userId]);
  // Arrive facing the stage and the big screen.
  const lookRef = useRef<LookState>({ yaw: yawToward(spawn[0], spawn[1], 0, -5), pitch: 0.04, tap: null });
  const selfRef = useRef<SelfState>({ x: spawn[0], z: spawn[1], dancing: false, gesture: 0 });
  const crowd = useMemo(() => ({ self: selfRef, samples }), [samples]);
  const [touch] = useState(isTouchFirst);
  const [bots] = useState(testBotsWanted);
  // Phones start on the lighter look; any device steps down if it struggles.
  const [quality, setQuality] = useState<Quality>(startingQuality);
  // What the lights and the garden were built for. It never changes during a
  // visit: adding or removing lights would make the page freeze while every
  // material is prepared again.
  const [built] = useState<Quality>(quality);
  // A computer that struggles first draws a little less finely, and only then
  // gives up the mirror floor.
  const [sharps, setSharps] = useState(() => startingSharpness(quality));
  const [world, setWorld] = useState<World>('club');
  /** The device took the 3D picture away (see PictureGuard.tsx). */
  const [lost, setLost] = useState(false);
  // Gone within the first minutes, on a computer or console: it was too much for it, so it reopens on the light look.
  const openedAt = useRef(0);
  useEffect(() => { openedAt.current = Date.now(); }, []);
  const markLost = useCallback(() => {
    if (!isTouchFirst() && document.visibilityState === 'visible' && Date.now() - openedAt.current < 180_000) rememberLight();
    setLost(true);
  }, []);
  const sharp = sharps[world];
  const setSharp = useCallback((v: number) => setSharps((s) => ({ ...s, [world]: v })), [world]);
  /** What it was before each of the last changes, in case they did not help. */
  const wasRef = useRef<Array<{ quality: Quality; sharp: number }>>([]);
  const easeOff = useCallback((far: boolean) => {
    const next = lighter({ quality, sharp }, window.devicePixelRatio, far, touch);
    if (!next) return false;
    wasRef.current = [...wasRef.current.slice(-5), { quality, sharp }];
    setSharp(next.sharp);
    setQuality(next.quality);
    return true;
  }, [quality, sharp, setSharp, touch]);
  const undo = useCallback((steps: number) => {
    const at = Math.max(0, wasRef.current.length - steps);
    const was = wasRef.current[at];
    if (!was) return;
    wasRef.current = wasRef.current.slice(0, at);
    setSharp(was.sharp);
    setQuality(was.quality);
  }, [setSharp]);
  // Plenty to spare: a little finer (Steady takes it back if that was too much).
  const finer = useCallback(() => {
    const most = quality === 'low' ? 1.5 : 2;
    if (sharp >= most || sharp >= window.devicePixelRatio) return false;
    wasRef.current = [...wasRef.current.slice(-5), { quality, sharp }];
    setSharp(Math.min(most, sharp + 0.25));
    return true;
  }, [quality, sharp, setSharp]);
  // Next time, start where this device was comfortable.
  useEffect(() => { saveSharpness(quality, sharps); }, [quality, sharps]);
  // The full look was too much for this computer: open on the light one from now on, and say so.
  // Only once it has stayed light for a while: when that did not help, the full look comes back within a few seconds.
  useEffect(() => {
    if (built !== 'high' || quality !== 'low') return;
    const t = window.setTimeout(() => {
      rememberLight();
      addToast({ text: 'Seven Oaks can run smoother on this computer.', action: { label: 'Reopen it lighter', run: () => window.location.reload() } }, 20000);
    }, 12000);
    return () => window.clearTimeout(t);
  }, [built, quality, addToast]);
  const [showTips, setShowTips] = useState(() => !tipsSeen());
  const [showPeople, setShowPeople] = useState(false);
  const [showMoves, setShowMoves] = useState(false);

  // --- talking: voice and chat ---
  const voice = useMemo(() => new LobbyVoice(userId, sendGame), [userId, sendGame]);
  const [micState, setMicState] = useState<MicState>('off');
  // The "voice cannot connect" note shows once per visit, not for every person.
  const troubleToldRef = useRef(false);
  const addToastRef = useRef(addToast);
  useEffect(() => { addToastRef.current = addToast; }, [addToast]);
  const [, setVoiceTick] = useState(0);
  useEffect(() => {
    voice.start();
    voice.setListener(() => { setMicState(voice.micState); setVoiceTick((n) => n + 1); });
    const off = onGame(voice.receive);
    // Local testing only: lets a test check voice connections from the console.
    if (process.env.NODE_ENV !== 'production') Object.assign(window, { __lobbyVoice: voice });
    // Voices can only play after a tap or key press.
    const stopUnlock = onUserGesture(() => voice.unlock());
    return () => {
      off();
      stopUnlock();
      voice.setListener(null);
      voice.dispose();
    };
  }, [voice, onGame]);
  // Turn the music down while your mic is on, so it is not sent to others.
  useEffect(() => { music.player?.setMic(micState === 'on' || micState === 'starting' ? micState : 'off'); }, [micState]);

  const [quiet, setQuiet] = useState(false);
  const quietRef = useRef(quiet);
  useEffect(() => { quietRef.current = quiet; }, [quiet]);
  const namesRef = useRef(names);
  useEffect(() => { namesRef.current = names; }, [names]);
  // A nearby person's voice is not getting through (told once per visit, and only when you are trying to talk).
  useEffect(() => {
    voice.setTroubleListener((id) => {
      if (troubleToldRef.current) return;
      troubleToldRef.current = true;
      addToastRef.current({ text: `Voice cannot connect with ${tagText(namesRef.current[id])} on this network. You can still use chat.` }, 9000);
    });
    return () => voice.setTroubleListener(null);
  }, [voice]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatLines, setChatLines] = useState<ChatLine[]>([]);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const lastSent = useRef(0);
  const bubbleTimers = useRef(new Map<string, number>());
  const showBubble = useCallback((id: string, text: string) => {
    setBubbles((b) => ({ ...b, [id]: text }));
    const timers = bubbleTimers.current;
    window.clearTimeout(timers.get(id));
    timers.set(id, window.setTimeout(() => {
      setBubbles((b) => {
        const next = { ...b };
        delete next[id];
        return next;
      });
    }, BUBBLE_MS));
  }, []);
  useEffect(() => {
    const timers = bubbleTimers.current;
    return () => { for (const t of timers.values()) window.clearTimeout(t); };
  }, []);
  const addLine = useCallback((line: ChatLine) => setChatLines((l) => [...l.slice(-39), line]), []);
  // Messages from people nearby.
  useEffect(() => onGame((msg, from) => {
    if (msg.t !== 'chat') return;
    const text = cleanChat(msg.text);
    const x = Number(msg.x);
    const z = Number(msg.z);
    if (!text || !Number.isFinite(x) || !Number.isFinite(z)) return;
    const me = selfRef.current;
    if (!withinChat(x, z, me.x, me.z) || !hears(from, { x, z }, me)) return;
    addLine({ key: `${from}-${Date.now()}`, from, name: tagText(namesRef.current[from]), text, mine: false, at: Date.now() });
    if (!quietRef.current) showBubble(from, text);
  }), [onGame, addLine, showBubble]);
  const sendChat = (raw: string): boolean => {
    const text = cleanChat(raw);
    const now = Date.now();
    if (!text || now - lastSent.current < CHAT_GAP_MS) return false;
    lastSent.current = now;
    const me = selfRef.current;
    sendGame({ t: 'chat', text, x: Math.round(me.x * 100) / 100, z: Math.round(me.z * 100) / 100 });
    addLine({ key: `me-${now}`, from: userId, name: tagText(username), text, mine: true, at: now });
    startGesture(actionsRef.current, 4);
    mitypeHear(text, me.x, me.z);
    return true;
  };
  const actionsRef = useRef<PlayerActions>({ sitRequest: false, takeSeat: null, drinkRequest: false, danceRequest: false, nextDanceRequest: false, gesture: 0, gestureUntil: 0, walkTo: null, drinkSet: null, watch: null });
  const goTo = (place: Place) => requestWalk(actionsRef.current, place);
  const [status, setStatus] = useState<PlayerStatus>({ canSit: false, seated: false, atBar: false, drink: false, dancing: false, danceStyle: 0, station: null, canoe: null });
  const { progress, active: loadingFiles } = useProgress();
  // The loading card covers only the first load of the room; people arriving
  // later load in quietly (a simple figure stands in until they are ready).
  const [roomReady, setRoomReady] = useState(false);
  const markReady = useCallback(() => setRoomReady(true), []);
  // First load, in order: the room, the garden, the people in it; then the
  // graphics card gets ready (SceneWarm); then drawing starts; then the room shows.
  const [mounted, setMounted] = useState(false);
  // its code comes down alongside the people and furniture, not after them
  useEffect(() => { void loadGarden(); }, []);
  const markMounted = useCallback(() => setMounted(true), []);
  const [gardenIn, setGardenIn] = useState(false);
  const markGarden = useCallback(() => setGardenIn(true), []);
  const [waited, setWaited] = useState(false);
  const [warm, setWarm] = useState(false);
  const [fitted, setFitted] = useState(0);
  const markWarm = useCallback(() => setWarm(true), []);
  useEffect(() => {
    if (!mounted) return;
    // on a slow connection, do not hold the door for the last file
    const t = window.setTimeout(() => setWaited(true), 12000);
    return () => window.clearTimeout(t);
  }, [mounted]);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!mounted || !gardenIn || loadingFiles) return;
    const t = window.setTimeout(() => setSettled(true), 250);
    return () => window.clearTimeout(t);
  }, [mounted, gardenIn, loadingFiles]);

  // --- games ---
  const store = useGameStore(userId, { status: link, peers, sendGame, onGame });
  const tables = useTables(store);
  useHouse(store, tables);
  const [session, setSession] = useState<GameSession | null>(null);
  const gameView = useRef<GameView>({ view: null, body: null });
  const poolAim = useRef<PoolAim>({ dx: 0, dz: -1, power: 0.5 });
  const dartAim = useRef<DartAim>({ x: 0, y: 0.1 });
  const bowlAim = useRef<BowlAim>({ x: 0, curve: 0 });
  const yardAim = useRef(noAim());
  const aims = useMemo(() => ({ pool: poolAim, darts: dartAim, bowl: bowlAim, yard: yardAim }), []);
  const [rolling, setRolling] = useState<Record<string, boolean>>({});
  const onRolling = useCallback((id: string, r: boolean) => {
    setRolling((prev) => (prev[id] === r ? prev : { ...prev, [id]: r }));
  }, []);
  const nameOf = useCallback((id: string) => {
    if (!id) return 'Open seat';
    if (id === userId) return tagText(username);
    if (id === HOUSE) return 'Practice partner';
    if (isMitypeId(id)) return '@mitype';
    return tagText(names[id]);
  }, [userId, username, names]);
  const namesFor = useCallback((t: TableState | undefined) => (t ? t.players.map((p) => (p ? nameOf(p) : '')) : []), [nameOf]);

  const playGame = (id: string) => {
    const station = stationById(id);
    if (!station) return;
    const seat = store.join(id);
    if (seat < 0) {
      watchGame(id);
      return;
    }
    const spot = station.spots[seat];
    gameView.current = { view: { ...spot.view }, body: { x: spot.x, z: spot.z, r: spot.r, seat: spot.seat }, self: isYard(station.kind) };
    setShowMoves(false);
    setSession({ stationId: id, mode: 'play' });
  };
  const watchGame = (id: string) => {
    const station = stationById(id);
    if (!station) return;
    gameView.current = { view: { ...station.watch }, body: null };
    setShowMoves(false);
    setSession({ stationId: id, mode: 'watch' });
  };
  const leaveGame = () => {
    if (session?.mode === 'play') store.leave(session.stationId);
    gameView.current = { view: null, body: gameView.current.body };
    setSession(null);
  };
  // the latest of each, for messages that arrive later
  const nameRef = useRef(nameOf); const sendGameRef = useRef(sendGame); const leaveRef = useRef(leaveGame);
  useEffect(() => { nameRef.current = nameOf; sendGameRef.current = sendGame; leaveRef.current = leaveGame; });
  const nearStation = !session && status.station ? stationById(status.station) : undefined;
  const nearTable = nearStation ? tables[nearStation.id] : undefined;
  const nearFull = !!nearTable && store.seatsOf(nearTable).every((p) => p && p !== HOUSE);
  const activeStation = session ? stationById(session.stationId) : undefined;
  const activeTable = session ? tables[session.stationId] : undefined;

  const sitOrStand = () => { actionsRef.current.sitRequest = true; };
  const toggleDrink = () => {
    if (status.drink) putDown();
    else if (nearCup) pickUp(nearCup);
    else setDrinkMenu(true);
  };
  // Gestures close the menu so the view is clear; dancing keeps it open for "New move".
  const gesture = (g: number) => { startGesture(actionsRef.current, g); setShowMoves(false); };
  const dance = () => { actionsRef.current.danceRequest = true; };
  const nextMove = () => { actionsRef.current.nextDanceRequest = true; };
  const closeTips = () => {
    setShowTips(false);
    try { window.localStorage.setItem(TIPS_KEY, '1'); } catch { /* ignore */ }
  };

  // --- Seven Oaks: perks, leaderboard, trivia, cards, events ---
  const router = useRouter();
  const [showMenu, setShowMenu] = useState(false);
  const lookRef2 = useRef(look);
  useEffect(() => { lookRef2.current = look; }, [look]);
  const [stats, setStats] = useState<ClubStats | null>(null);
  const [board, setBoard] = useState<Board>(EMPTY_BOARD);
  const statsRef = useRef<ClubStats | null>(null);
  const perks = useMemo(() => (stats ? earned(stats) : new Set<never>()), [stats]);
  const celebrate = useCallback((next: ClubStats | null) => {
    if (!next) return;
    const before = statsRef.current;
    statsRef.current = next;
    setStats(next);
    if (!before) return;
    for (const perk of newlyEarned(before, next)) {
      addToast({ text: `You unlocked ${perk.title}!`, tone: 'gold', action: { label: 'Wear it', run: () => { setDraft(lookRef2.current); setStudio(true); } } }, 9000);
    }
  }, [addToast]);
  useEffect(() => {
    let cancelled = false;
    void recordVisit().then((s) => { if (!cancelled) celebrate(s); });
    void loadBoard().then((b) => { if (!cancelled) setBoard(b); });
    return () => { cancelled = true; };
  }, [celebrate]);

  // Name tags: earned colours, and a gold star for last week's bowling champion.
  const tagStyles = useMemo(() => {
    const out: Record<string, TagStyle> = {};
    for (const id of peers) {
      if (board.champion && accountOf(id) === board.champion.userId) out[id] = 'champion';
      else if (looks[id]?.tag) out[id] = looks[id].tag;
    }
    return out;
  }, [peers, looks, board]);

  // Finished games count toward perks; bowling scores go on the leaderboard.
  const counted = useRef(new Set<string>());
  useEffect(() => {
    for (const t of Object.values(tables)) {
      if (!t.players.includes(userId)) continue;
      if (!gameOver(t)) { counted.current.delete(t.id); continue; }
      if (counted.current.has(t.id)) continue;
      counted.current.add(t.id);
      const r = resultFor(t, userId);
      if (!r) continue;
      void recordGame(r.won, r.bowling).then((next) => {
        if (r.won) addToast({ text: 'You won! Nice game.', tone: 'gold' });
        celebrate(next);
        if (r.bowling !== null) void loadBoard().then(setBoard);
      });
    }
  }, [tables, userId, celebrate, addToast]);

  // Trivia on the stage.
  const onTriviaDone = useCallback((won: boolean, winner: string | null, points: number, players: number) => {
    void recordGame(won, null).then(celebrate);
    if (won) addToast({ text: 'You won trivia!', tone: 'gold' });
    else if (players <= 1) addToast({ text: `Round over. You scored ${points} points. Invite friends to play the next round!` });
    else addToast({ text: winner ? `${winner} won trivia. Next round soon!` : 'Trivia round over. Next round soon!' });
  }, [celebrate, addToast]);
  const trivia = useTrivia({ userId, sendGame, onGame, peers, nameOf, onFinished: onTriviaDone });
  const [hiddenRound, setHiddenRound] = useState(0);
  const triviaRound = trivia.round?.start ?? 0;
  const startTrivia = () => {
    trivia.start();
    setShowMenu(false);
    goTo('stage');
  };

  // The official Mitype host, always in the club.
  const [mitypeAccount, setMitypeAccount] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadMitypeId().then((id) => { if (live) setMitypeAccount(id); });
    return () => { live = false; };
  }, []);
  const mitypeSays = useCallback((text: string) => {
    if (!mitypeAccount) return;
    addLine({ key: `mitype-${Date.now()}`, from: mitypeId(mitypeAccount), name: '@mitype', text, mine: false, at: Date.now() });
  }, [mitypeAccount, addLine]);

  // Tap someone: their card.
  const [cardFor, setCardFor] = useState<string | null>(null);
  const onTapPerson = useCallback((id: string) => {
    if (studioRef.current) return;
    if (isMitypeId(id)) mitypeHold();
    setCardFor(id);
    setShowMoves(false);
    setShowPeople(false);
    if (document.pointerLockElement) document.exitPointerLock();
  }, [setCardFor, setShowMoves, setShowPeople]);
  const lastNudge = useRef(new Map<string, number>());
  const nudge = (to: string, t: 'wave' | 'play'): boolean => {
    const now = Date.now();
    if (now - (lastNudge.current.get(`${t}:${to}`) ?? 0) < NUDGE_GAP_MS) return false;
    lastNudge.current.set(`${t}:${to}`, now);
    sendGame({ t, to });
    return true;
  };
  const waveAt = (id: string) => {
    startGesture(actionsRef.current, 1);
    if (isMitypeId(id)) mitypeWaved(); else nudge(id, 'wave');
    setCardFor(null);
  };
  const invitePlay = (id: string) => {
    if (isMitypeId(id)) { mitypeInvited(); setCardFor(null); return; }
    if (nudge(id, 'play')) addToast({ text: `Invite sent to ${tagText(names[id])}. Meet in the game room!`, action: { label: 'Go there', run: () => goTo('games') } });
    setCardFor(null);
  };
  const messageMember = async (personId: string) => {
    const ok = await ensureConversation(userId, personId);
    if (ok) router.push(`/messages?user=${accountOf(personId)}`);
    else addToast({ text: 'Messages could not open. Check your connection and try again.' });
  };
  const hide = (id: string) => {
    setAlsoBlocked((prev) => new Set([...prev, id, accountOf(id)]));
    setCardFor(null);
  };
  // Waves and game invites from others.
  useEffect(() => onGame((msg, from) => {
    if (msg.to !== userId || (msg.t !== 'wave' && msg.t !== 'play')) return;
    const who = tagText(namesRef.current[from]);
    if (msg.t === 'wave') {
      addToast({ text: `${who} waved at you`, action: { label: 'Wave back', run: () => { startGesture(actionsRef.current, 1); sendGame({ t: 'wave', to: from }); } } });
    } else {
      addToast({ text: `${who} wants to play a game with you`, action: { label: 'Go to the games', run: () => requestWalk(actionsRef.current, 'games') } }, 9000);
    }
  }), [onGame, userId, addToast, sendGame]);

  // Friday night: a heads up before it starts, and when each part begins.
  const announced = useRef('');
  useEffect(() => {
    const check = () => {
      const st = eventStatus(Date.now());
      const day = new Date().toDateString();
      let key = '';
      let toast: Omit<Toast, 'key'> | null = null;
      if (!st.live && st.startsIn <= 10) {
        key = `${day}:soon`;
        toast = { text: `Friday Night at Seven Oaks starts ${startsInText(st.startsIn)}. Trivia is first, on the stage.`, action: { label: 'Take me there', run: () => requestWalk(actionsRef.current, 'stage') } };
      } else if (st.live && st.parts.some((x) => x.key === 'trivia')) {
        key = `${day}:trivia`;
        toast = { text: 'Friday trivia night is on! Answer on your screen.', tone: 'gold', action: { label: 'Go to the stage', run: () => requestWalk(actionsRef.current, 'stage') } };
      } else if (st.live) {
        key = `${day}:dj`;
        toast = { text: 'DJ night and the bowling tournament are on!', tone: 'gold', action: { label: 'Go bowling', run: () => requestWalk(actionsRef.current, 'games') } };
      }
      if (toast && key !== announced.current) {
        announced.current = key;
        addToast(toast, 10000);
      }
    };
    const first = window.setTimeout(check, 4000);
    const timer = window.setInterval(check, 30000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [addToast]);

  // Wish lanterns: yours and everyone else's, in the sky over the terrace.
  const skyRef = useRef<Sky>({ lanterns: [], wish: null });
  const [atWishes, setAtWishes] = useState(false);
  const [atSpot, setAtSpot] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);
  const wishedAt = useRef(-Infinity);
  const openWish = () => {
    const wait = Math.ceil((wishedAt.current + WISH_GAP_MS - performance.now()) / 1000);
    if (wait > 0) addToast({ text: `Your lantern is still rising. You can light another in ${wait} seconds.` }, 3500);
    else setWishOpen(true);
    setShowMoves(false);
  };
  const lightLantern = (raw: string) => {
    setWishOpen(false);
    const me = selfRef.current;
    if (!inWishCircle(me.x, me.z)) return;
    const l = lanternAhead(me.x, me.z, lookRef.current.yaw, userId);
    wishedAt.current = l.at;
    skyRef.current = { lanterns: withLantern(skyRef.current.lanterns, l), wish: { id: l.id, text: cleanWish(raw) } };
    sendGame({ t: 'lantern', x: l.x, y: l.y, z: l.z, s: l.seed });
    gardenSound.current?.wish();
    watchLantern(actionsRef.current, l);
  };
  useEffect(() => onGame((msg, from) => {
    if (msg.t !== 'lantern') return;
    const l = lanternFrom(msg, from, performance.now(), skyRef.current.lanterns);
    if (l) skyRef.current = { ...skyRef.current, lanterns: withLantern(skyRef.current.lanterns, l) };
  }), [onGame]);

  // Private booths: a little note while you are inside one.
  const [booth, setBooth] = useState<string | null>(null);
  // The forest is fetched the first time you step outside, and kept after that.
  const [wentOut, setWentOut] = useState(false);
  const [gateWait, setGateWait] = useState(false);
  const lookedUp = useRef(false);
  const [nearCanoe, setNearCanoe] = useState(false);
  const [aboard, setAboard] = useState({ slot: 0, n: 1 });
  useEffect(() => {
    const timer = window.setInterval(() => {
      const me = selfRef.current;
      setBooth(boothAt(me.x, me.z));
      // phones start on it as you walk toward the garden door
      if (isOutside(me.x) || (me.x > 7.5 && Math.abs(me.z) < 6)) setWentOut(true);
      setGateWait(isOutside(me.x) && !forest.ready && !forest.failed && Math.hypot(me.x - 30.15, me.z - 11.9) < 5);
      if (isOutside(me.x) && !lookedUp.current) {
        lookedUp.current = true;
        const s = showerOn(new Date());
        if (s) addToastRef.current({ text: `The ${s.name} meteor shower is out tonight. Look up and make a wish.`, tone: 'gold' }, 9000);
      }
      if (inForest(me.x, me.z) && inCanoe(me.x, me.z)) {
        let n = 1;
        for (const [id, s] of samples.current) if (performance.now() - s.at < staleMs() && canoes.together(id)) n++;
        const slot = canoes.find(canoes.mine)?.slot ?? (me.x < 32.4 ? 0 : 1);
        setAboard((a) => (a.slot === slot && a.n === n ? a : { slot, n }));
      }
      setNearCanoe(inForest(me.x, me.z) && me.z > DOCK.z0);
      setAtSpot(isOutside(me.x) && !!spotNear(me.x, me.z));
      const here = inWishCircle(me.x, me.z);
      setAtWishes(here);
      if (!here) setWishOpen(false);
    }, 500);
    return () => window.clearInterval(timer);
  }, [samples]);

  // A computer has room to get the forest ready quietly while you are still in the club.
  useEffect(() => {
    if (!roomReady || built !== 'high') return;
    const t = window.setTimeout(() => setWentOut(true), 12000);
    return () => window.clearTimeout(t);
  }, [roomReady, built]);

  // Drawn without any graphics chip (its setting is off, or the browser could not use it): say what would help.
  useEffect(() => {
    if (!roomReady || touch || graphicsHere() !== 'none') return;
    const t = window.setTimeout(() => addToast({ text: 'This browser is not using your graphics chip, so the club will feel slow. Turn on graphics acceleration in your browser settings, then open it again.' }, 25000), 3000);
    return () => window.clearTimeout(t);
  }, [roomReady, touch, addToast]);

  // Canoe rides: starting one, hearing about other people's, and repeating yours for people who have just arrived.
  useEffect(() => onGame((msg) => {
    if (msg.t !== 'canoe') return;
    const me = selfRef.current;
    const mine = CANOE_SEATS.find((s) => Math.hypot(s.x - me.x, s.z - me.z) < 0.3);
    canoes.hear(msg, performance.now(), mine?.id ?? null);
  }), [onGame]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = performance.now();
      canoes.tidy(now);
      const m = canoes.beat(now);
      if (m) sendGame(m);
    }, 5000);
    return () => { window.clearInterval(timer); canoes.reset(); };
  }, [sendGame]);
  // said twice, so nobody aboard is left at the dock by one lost message
  const depart = (m: Record<string, unknown> | null) => {
    if (!m) return;
    sendGame(m);
    window.setTimeout(() => { const t = canoes.tell(performance.now()); if (t) sendGame(t); }, 900);
  };
  const startRide = () => depart(canoes.leave(aboard.slot, userId, performance.now()));
  const rideAgain = () => depart(canoes.again(userId, performance.now()));
  // The selfie: whoever presses the button holds the camera. In a canoe everyone aboard is in it; on the terrace
  // people close by are asked first.
  const [shot, setShot] = useState<Selfie | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const showSelfie = useCallback((s: Selfie | null) => { setSelfie(s); setShot(s); setCard(false); setPhoto(null); setPhotoFailed(false); }, []);
  const saidYes = useRef('');
  const openSelfie = () => {
    const seat = canoes.taken;
    const now = performance.now();
    if (!seat) {
      const spot = spotNear(selfRef.current.x, selfRef.current.z);
      const s = spot && planStanding(`${userId.slice(0, 8)}-${Math.floor(now)}`, spot, userId);
      if (!s) return;
      setShowMoves(false);
      setChatOpen(false);
      showSelfie(s);
      sendGame({ t: 'selfie', k: 'ask', id: s.id, s: s.seat });
      return;
    }
    const slot = canoes.find(canoes.mine)?.slot ?? aboard.slot;
    const others = [...samples.current.entries()]
      .filter(([id, s]) => !isMitypeId(id) && now - s.at < staleMs() && canoes.together(id))
      .map(([who]) => ({ who, seat: canoes.seatHeld(who) }))
      .filter((p): p is { who: string; seat: string } => !!p.seat?.startsWith(`canoe-${slot}-`))
      .sort((a, b) => (a.who < b.who ? -1 : 1)).slice(0, 3);
    const s = plan(`${userId.slice(0, 8)}-${Math.floor(now)}`, [{ who: userId, seat }, ...others]);
    if (!s) return;
    setShowMoves(false);
    setChatOpen(false);
    showSelfie(s);
    if (s.people.length > 1) sendGame({ t: 'selfie', k: 'start', id: s.id, s: s.seat, p: s.people, d: s.dir, o: s.pose });
  };
  const poseSelfie = (pose: SelfiePose) => {
    if (!shot || shot.at) return;
    const s = { ...shot, pose };
    setSelfie(s); setShot(s);
    if (s.people.length > 1) sendGame({ t: 'selfie', k: 'pose', id: s.id, o: pose });
  };
  const snapSelfie = () => {
    if (!shot || shot.at) return;
    const s = { ...shot, at: performance.now() + COUNT_MS };
    setSelfie(s); setShot(s); setPhotoFailed(false);
    if (s.people.length > 1) sendGame({ t: 'selfie', k: 'go', id: s.id });
  };
  const retakeSelfie = () => {
    if (!shot) return;
    showSelfie({ ...shot, at: null });
    if (shot.people.length > 1) sendGame({ t: 'selfie', k: 'again', id: shot.id });
  };
  const closeSelfie = () => {
    if (shot && shot.holder === userId && shot.people.length > 1) sendGame({ t: 'selfie', k: 'end', id: shot.id });
    // out of a terrace picture: the others close up
    else if (shot && SPOTS[shot.seat] && !photo) sendGame({ t: 'selfie', k: 'out', id: shot.id });
    showSelfie(null);
  };
  const keepPhoto = useCallback((picture: HTMLCanvasElement | null) => {
    const again = () => { const s = selfie.now ? { ...selfie.now, at: null } : null; setSelfie(s); setShot(s); setPhotoFailed(true); };
    if (!picture) { again(); return; }
    finishPhoto(picture, new Date()).then((f) => { if (f) { setPhoto(f); if (selfie.now) setCard(true); } else again(); }).catch(again);
  }, []);
  useEffect(() => onGame((msg, from) => {
    if (msg.t !== 'selfie') return;
    const cur = selfie.now;
    const mate = samples.current.get(from);
    const close = !!mate && Math.hypot(mate.pose.x - selfRef.current.x, mate.pose.z - selfRef.current.z) < 9;
    if (msg.k === 'ask') {
      const { id, s } = msg;
      if (typeof id !== 'string' || id.length > 60 || typeof s !== 'string' || !close || cur || studioRef.current || spotNear(selfRef.current.x, selfRef.current.z) !== s) return;
      addToastRef.current({ text: `${nameRef.current(from)} is taking a selfie. Want to be in it?`, action: { label: 'Join', run: () => { saidYes.current = id; sendGameRef.current({ t: 'selfie', k: 'join', id }); } } }, 14000);
      return;
    }
    if (msg.k === 'join' || msg.k === 'out') {
      // the picture is mine: make room for them, or close up again
      if (!cur || cur.id !== msg.id || cur.holder !== userId || !SPOTS[cur.seat] || cur.at || selfie.card) return;
      const inIt = cur.people.includes(from);
      if (msg.k === 'join' ? inIt || !close || cur.people.length > 3 : !inIt) return;
      const s = { ...cur, people: msg.k === 'join' ? [...cur.people, from] : cur.people.filter((p) => p !== from) };
      setSelfie(s); setShot(s);
      sendGameRef.current({ t: 'selfie', k: 'start', id: s.id, s: s.seat, p: s.people, d: s.dir, o: s.pose });
      return;
    }
    if (msg.k === 'start' && typeof msg.s === 'string' && SPOTS[msg.s]) {
      const s = selfieFrom(msg, from, userId);
      if (!s || saidYes.current !== s.id || (cur && cur.id !== s.id) || studioRef.current) return;
      setShowMoves(false);
      showSelfie(s);
      return;
    }
    if (msg.k === 'start') {
      const s = selfieFrom(msg, from, userId);
      const p = samples.current.get(from);
      // only from someone sitting in this canoe with you, and never over a photo you are looking at
      if (!s || !p || !canoes.taken || (cur && cur.at) || studioRef.current) return;
      if (!canoes.together(from)) return;
      if (cur && cur.holder === userId) return;
      showSelfie(s);
      return;
    }
    if (!cur || cur.id !== msg.id || cur.holder !== from) return;
    if (msg.k === 'pose') { if (isPose(msg.o) && !cur.at) { const s = { ...cur, pose: msg.o }; setSelfie(s); setShot(s); } }
    else if (msg.k === 'go') { const s = { ...cur, at: performance.now() + COUNT_MS - 150 }; setSelfie(s); setShot(s); }
    else if (msg.k === 'again') showSelfie({ ...cur, at: null });
    // the photo you have stays yours until you close it
    else if (msg.k === 'end' && !cur.at) showSelfie(null);
  }), [onGame, userId, samples, showSelfie]);
  // out of the canoe: no more selfie
  const afloat = !!status.canoe;
  useEffect(() => {
    if (afloat || !selfie.now || SPOTS[selfie.now.seat]) return;
    const t = window.setTimeout(() => showSelfie(null), 0);
    return () => window.clearTimeout(t);
  }, [afloat, showSelfie]);
  useEffect(() => () => setSelfie(null), []);

  // Asking a friend along from the dock, and going to them when they ask you.
  const [travel, setTravel] = useState<{ slot: number; host: string } | null>(null);
  const [arriving, setArriving] = useState(false);
  const invite = (who: string) => sendGame({ t: 'aboard', to: who, slot: aboard.slot });
  const lastAsk = useRef(new Map<string, number>());
  useEffect(() => onGame((msg, from) => {
    if (msg.t !== 'aboard' || msg.to !== userId || (msg.slot !== 0 && msg.slot !== 1)) return;
    const now = performance.now();
    if (canoes.taken || selfie.now || studioRef.current || now - (lastAsk.current.get(from) ?? -1e9) < 12000) return;
    lastAsk.current.set(from, now);
    const slot = msg.slot;
    addToastRef.current({ text: `${nameRef.current(from)} saved you a seat in a canoe.`, action: { label: 'Join the ride', run: () => { leaveRef.current(); callForest(true); setWentOut(true); setTravel({ slot, host: from }); } } }, 20000);
  }), [onGame, userId]);
  useEffect(() => {
    if (!travel) return;
    const since = performance.now(); let landed = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const done = (say?: string) => { callForest(false); setTravel(null); setArriving(false); if (say) addToastRef.current({ text: say }, 6000); };
      if (landed) { if (forest.here > 0.95 || now - landed > 5000) done(); return; }
      if (forest.failed || now - since > 60000) { done('The canoe could not be reached. Try the gate at the end of the garden.'); return; }
      const host = samples.current.get(travel.host);
      const there = !!host && now - host.at < staleMs() && inCanoe(host.pose.x, host.pose.z) && canoes.moored(travel.slot, now) === 1;
      if (!there) { done('That canoe has already left.'); return; }
      if (!forest.ready) return;
      const sitting = [...samples.current.values()].filter((s) => now - s.at < staleMs() && s.pose.a === 's');
      const seat = CANOE_SEATS.find((s) => s.id.startsWith(`canoe-${travel.slot}-`) && !sitting.some((p) => Math.hypot(p.pose.x - s.x, p.pose.z - s.z) < 0.35));
      if (!seat) { done('That canoe is full now.'); return; }
      landed = now;
      setArriving(true);
      // once the picture has faded
      window.setTimeout(() => goToSeat(actionsRef.current, seat.id), 380);
    }, 250);
    return () => window.clearInterval(timer);
  }, [travel, samples]);

  const stepOut = useCallback(() => requestSeat(actionsRef.current), []);

  // Quiet mode.
  const setQuietMode = (on: boolean) => {
    setQuiet(on);
    voice.setQuiet(on);
    setStaffSilent(on);
    if (on) setBubbles({});
  };

  // First visit: the neon flickers on, the bartender waves, and gold lights show the way.
  const [welcome, setWelcome] = useState(() => !welcomedBefore());
  const [guideOn, setGuideOn] = useState(false);
  const greeting = welcome && roomReady && !studio;
  useEffect(() => {
    if (!greeting) return;
    flickerNeonOn();
  }, [greeting]);

  // --- the staff ---
  useEffect(() => startClubVoice(), []);
  // The host welcomes you by name every time you come in.
  const welcomed = useRef(false);
  const inside = roomReady && !studio;
  useEffect(() => {
    if (!inside || welcomed.current) return;
    welcomed.current = true;
    staffWave('host', 4500);
    staffSay('host', `Welcome to Seven Oaks, ${tagText(username)}!`, 8000);
    say(`Welcome to Seven Oaks, ${spoken(username)}!`, 'host');
  }, [inside, username]);

  // Bunny greets you when you walk up to the bar, and asks what you are having.
  const [drinkMenu, setDrinkMenu] = useState(false);
  const atBarRef = useRef(false);
  const bunnyLast = useRef(0);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (studioRef.current) return;
      const me = selfRef.current;
      const near = nearBar(me.x, me.z);
      if (near === atBarRef.current) return;
      atBarRef.current = near;
      if (!near) { setDrinkMenu(false); return; }
      const now = Date.now();
      if (now - bunnyLast.current < BUNNY_AGAIN_MS) return;
      bunnyLast.current = now;
      const who = namesRef.current[userId] ?? username;
      staffWave('bunny', 3500);
      staffSay('bunny', `Hola ${tagText(who)}! What will we be having to drink today?`, 9000);
      say(`Hola ${spoken(who)}! What will we be having to drink today?`, 'bunny');
      setDrinkMenu(true);
    }, 400);
    return () => window.clearInterval(timer);
  }, [userId, username]);
  // Ordering: Bunny pours, then slides the drink along the counter to you.
  const orderDrink = (d: DrinkChoice) => {
    setDrinkMenu(false);
    const name = DRINK_MENU.find((x) => x.id === d)?.name ?? 'Your drink';
    staffSay('bunny', `${name}, coming right up!`, 3000);
    say(`${name}, coming right up!`, 'bunny');
    staffServe('bunny', POUR_MS);
    window.setTimeout(() => {
      const me = selfRef.current;
      setMyCups((cups) => withCup(cups, { id: newCupId(), k: d, ...servedSpot(me.z, cups), s: true }));
      staffSay('bunny', 'Here you go. Enjoy!', 4000);
      say('Here you go. Enjoy!', 'bunny');
    }, POUR_MS);
  };
  // Your cups within reach (checked a few times a second).
  const [nearCup, setNearCup] = useState<Cup | null>(null);
  const myCupsRef = useRef(myCups);
  useEffect(() => { myCupsRef.current = myCups; }, [myCups]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const me = selfRef.current;
      const c = cupNear(myCupsRef.current, me.x, me.z);
      setNearCup((prev) => (prev?.id === c?.id ? prev : c));
    }, 300);
    return () => window.clearInterval(timer);
  }, []);
  const pickUp = (cup: Cup) => {
    setMyCups((cups) => cups.filter((c) => c.id !== cup.id));
    setNearCup(null);
    const next: Look = { ...look };
    if (cup.k === 'coffee') delete next.drink; else next.drink = cup.k;
    setLook(next);
    holdDrink(actionsRef.current, true);
  };
  // Putting a drink down leaves it on the nearest table or counter, or the floor.
  const putDown = () => {
    const me = selfRef.current;
    const kind: CupKind = look.drink ?? 'coffee';
    setMyCups((cups) => withCup(cups, { id: newCupId(), k: kind, ...placeCup(me.x, me.z, lookRef.current.yaw, cups) }));
    holdDrink(actionsRef.current, false);
  };
  // F: put down, pick up, or order (whatever fits where you are).
  const drinkKey = useRef<() => void>(() => {});
  useEffect(() => { drinkKey.current = toggleDrink; });
  const endWelcome = (tour: boolean) => {
    setWelcome(false);
    try { window.localStorage.setItem(WELCOMED_KEY, '1'); } catch { /* ignore */ }
    setGuideOn(true);
    window.setTimeout(() => setGuideOn(false), GUIDE_MS);
    if (tour) goTo('bar');
  };


  // Keyboard: E sits or stands, F grabs or puts down a drink, G waves, C claps,
  // V cheers, H dances, N switches dance moves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      // No moves while you are choosing your look.
      if (studioRef.current) return;
      if (e.code === 'KeyE') actionsRef.current.sitRequest = true;
      else if (e.code === 'KeyF') drinkKey.current();
      else if (e.code === 'KeyG') startGesture(actionsRef.current, 1);
      else if (e.code === 'KeyC') startGesture(actionsRef.current, 2);
      else if (e.code === 'KeyV') startGesture(actionsRef.current, 3);
      else if (e.code === 'KeyH') actionsRef.current.danceRequest = true;
      else if (e.code === 'KeyN') actionsRef.current.nextDanceRequest = true;
      else if (e.code === 'Enter') { e.preventDefault(); setChatOpen(true); }
      else if (e.code === 'KeyM') { if (voice.micState === 'on') voice.stopMic(); else void voice.startMic(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [voice]);


  usePhoneManners(roomReady);
  const here = peers.length + 1;

  return (
    <div className="lb-stage" data-no-swipe-back="true">
      <KeyboardControls map={KEYS}>
        <Canvas
          frameloop={warm ? 'always' : 'never'}
          dpr={sharp < 1 ? sharp : [1, quality === 'high' ? sharp : Math.min(sharp, 1.5)]}
          shadows={false}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          onCreated={trustShaders}
          camera={{ fov: 60, near: 0.05, far: 120, position: [spawn[0], 1.6, spawn[1]] }}
          fallback={<div className="lb-center">This device could not start Seven Oaks.</div>}
          style={{ touchAction: 'none' }}
        >
          <color attach="background" args={['#06040b']} />
          {roomReady && !lost && <Steady crisp={quality === 'high' && Math.min(sharp, screenRatio()) > 1.05} onPlace={setWorld} onLighter={easeOff} onUndo={undo} onFiner={finer} />}
          <group userData={{ veil: 'club' }}>
          <Club quality={quality} built={built} crowd={crowd} />
          <BakedShadows x0={-ROOM.halfWidth} x1={ROOM.halfWidth} z0={ROOM.back} z1={ROOM.front} opacity={0.92} />
          </group>
          <GardenLights selfRef={selfRef} />
          {mounted && <Suspense fallback={null}><Garden quality={built} selfRef={selfRef} sky={skyRef} onReady={markGarden} store={store} session={session} gameView={gameView} aim={yardAim} onRolling={onRolling} /></Suspense>}
          {wentOut && <Suspense fallback={null}><Forest quality={quality} built={built} selfRef={selfRef} /></Suspense>}
          <PictureWatch onLost={markLost} />
          <SceneReady onReady={markMounted} />
          <SceneWarm early={mounted} go={settled || waited} onWarm={markWarm} onShown={markReady} onStep={setFitted} />
          <SelfieCam onPhoto={keepPhoto} />
          <DevHook />
          <ClubColliders />
          <Effects quality={built} />
          <LocalPlayer userId={userId} look={draft ?? look} studio={studio} posing={!!shot && !status.canoe} spawn={spawn} lookRef={lookRef} actionsRef={actionsRef} samples={samples} selfRef={selfRef} gameView={gameView} onPose={sendPose} onStatus={setStatus} onTapPerson={onTapPerson} />
          <group userData={{ veil: 'club' }}>
          <GamesScene quality={built} store={store} session={session} gameView={gameView} aims={aims} namesFor={namesFor} onRolling={onRolling} />
          </group>
          <RemotePlayers peers={peers} names={names} samples={samples} voice={voice} bubbles={bubbles} looks={looks} styles={tagStyles} />
          <group userData={{ veil: 'club' }}>
          {mitypeAccount && !allBlocked.has(mitypeAccount) && accountOf(userId) !== mitypeAccount && !studio && (
            <MitypeHost accountId={mitypeAccount} myName={tagText(username)} samples={samples} selfRef={selfRef} drinking={status.drink} onSay={mitypeSays} />
          )}
          <Leaderboard board={board} />
          <CupsLayer mine={myCups} others={cupsOf} />
          <TriviaBoard view={trivia.view} />
          <DjTagSwitch hidden={!!trivia.view} />
          {(greeting || guideOn) && !trivia.view && <FirstVisitGuide from={spawn} selfRef={selfRef} />}
          </group>
          <VoiceDriver voice={voice} samples={samples} selfRef={selfRef} />
          {bots && <TestBots />}
        </Canvas>
      </KeyboardControls>

      <LookLayer lookRef={lookRef} disabled={!!session || !!shot} />

      {!session && !studio && !shot && (
        <Joystick
          joystickMaxRadius={42}
          joystickWrapperStyle={JOYSTICK_WRAPPER}
          joystickBaseStyle={JOYSTICK_BASE}
          joystickKnobStyle={JOYSTICK_KNOB}
        />
      )}

      {session && activeStation && activeTable && (
        <GameHud
          store={store}
          table={activeTable}
          station={activeStation}
          session={session}
          nameOf={nameOf}
          rolling={!!rolling[session.stationId]}
          aims={aims}
          onLeave={leaveGame}
        />
      )}

      <div className={session ? 'lb-status lb-status-game' : 'lb-status'} aria-live="polite">
        {link === 'live' && (
          <button
            type="button"
            className="lb-chip lb-chip-btn"
            onClick={() => setShowPeople((v) => !v)}
            aria-expanded={showPeople}
          >
            {here === 1 ? 'Just you here' : `${here} here now`}
          </button>
        )}
        {link === 'connecting' && <span className="lb-chip">Connecting</span>}
        {booth && !studio && <span className="lb-chip so-booth">Private booth: only this booth hears you</span>}
        {gateWait && !studio && <span className="lb-chip so-booth">The gate is opening</span>}
        {status.canoe === 'riding' && !studio && <span className="lb-chip so-booth">Private canoe</span>}
        {link === 'error' && (
          <span className="lb-chip">
            Seven Oaks could not connect.
            <button type="button" className="lb-retry" onClick={retry}>Try again</button>
          </span>
        )}
      </div>

      {showPeople && link === 'live' && (
        <div className="lb-people" role="dialog" aria-label="People in Seven Oaks">
          <div className="lb-people-title">In the club</div>
          <ul>
            <li>{tagText(username)} <span className="lb-you">you</span></li>
            {peers.map((id) => (
              <li key={id} className="lb-person">
                <button type="button" className="so-person-link" onClick={() => onTapPerson(id)}>
                  {voice.speaking(id) && <i className="lb-talking" aria-label="talking" />}{tagText(names[id])}
                </button>
                <button
                  type="button"
                  className="lb-mute"
                  onClick={() => voice.setMuted(id, !voice.isMuted(id))}
                  aria-pressed={voice.isMuted(id)}
                >
                  {voice.isMuted(id) ? 'Unmute' : 'Mute'}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="lb-retry" onClick={() => setShowPeople(false)}>Close</button>
        </div>
      )}

      <div className={`lb-talk${session ? ' lb-talk-game' : ''}`} hidden={studio}>
        <MicButton voice={voice} state={micState} />
        <button type="button" className="lb-chatbtn" onClick={() => setChatOpen((v) => !v)} aria-expanded={chatOpen}>
          Chat
        </button>
      </div>
      <div className={session ? 'lb-chatlog-game' : undefined}><ChatLog lines={chatLines} /></div>
      {chatOpen && <ChatBar top={!!session || !!cardFor} onSend={sendChat} onClose={() => setChatOpen(false)} />}

      <div className="lb-actions" hidden={!!session || studio}>
        {showMoves && (
          <div className="lb-moves" role="menu" aria-label="Moves">
            <button type="button" role="menuitem" className="lb-move" onClick={() => gesture(1)}>Wave</button>
            <button type="button" role="menuitem" className="lb-move" onClick={() => gesture(2)}>Clap</button>
            <button type="button" role="menuitem" className="lb-move" onClick={() => gesture(3)}>Cheer</button>
            <button type="button" role="menuitem" className="lb-move" onClick={() => gesture(5)}>Peace</button>
            {!status.seated && (
              <button type="button" role="menuitemcheckbox" className="lb-move" onClick={dance} aria-checked={status.dancing}>
                {status.dancing ? 'Stop dancing' : 'Dance'}
              </button>
            )}
            {status.dancing && (
              <button type="button" role="menuitem" className="lb-move lb-move-wide" onClick={nextMove}>
                New move ({status.danceStyle + 1} of {DANCES.length})
              </button>
            )}
          </div>
        )}
        {nearStation && (
          <>
            {!nearFull && (
              <button type="button" className="lb-action lb-action-game" onClick={() => playGame(nearStation.id)}>
                Play {GAME_NAMES[nearStation.kind].toLowerCase()}
              </button>
            )}
            <button type="button" className="lb-action" onClick={() => watchGame(nearStation.id)}>Watch</button>
          </>
        )}
        {(status.canSit || (status.seated && !status.canoe)) && (
          <button type="button" className="lb-action" onClick={sitOrStand}>
            {status.seated ? 'Stand up' : nearCanoe ? 'Get in the canoe' : 'Sit'}
          </button>
        )}
        {atSpot && !status.canoe && <button type="button" className="lb-action" onClick={openSelfie}>Selfie</button>}
        {atWishes && (
          <button type="button" className="lb-action so-wish-btn" onClick={openWish}>Make a wish</button>
        )}
        {(status.atBar || status.drink || !!nearCup) && (
          <button type="button" className="lb-action" onClick={toggleDrink}>
            {status.drink ? 'Put the drink down' : nearCup ? 'Pick up your drink' : 'Order a drink'}
          </button>
        )}
        <button
          type="button"
          className="lb-action lb-moves-btn"
          onClick={() => setShowMoves((v) => !v)}
          aria-expanded={showMoves}
        >
          {status.dancing ? 'Dancing' : 'Moves'}
        </button>
      </div>

      {shot && !studio && (
        <SelfieHud shot={shot} mine={shot.holder === userId} holderName={nameOf(shot.holder)} photo={photo} failed={photoFailed} onPose={poseSelfie} onSnap={snapSelfie} onRetake={retakeSelfie} onClose={closeSelfie}
          kiss={shot.people.some((id) => WOMEN.has((id === userId ? look : looks[id])?.c ?? ''))} />
      )}

      {status.canoe && !studio && !session && !shot && (
        <CanoeHud stage={status.canoe} slot={aboard.slot} aboard={aboard.n} onStart={startRide} onAgain={rideAgain} onLeave={stepOut} onTurn={turnInSeat} onSelfie={openSelfie}
          friends={peers.filter((id) => !isMitypeId(id))} nameOf={nameOf} onInvite={invite} />
      )}
      {travel && <div className={`so-travel${arriving ? ' so-travel-on' : ''}`} role="status"><span>Taking you to the canoe</span></div>}

      <Toasts items={toasts} onClose={closeToast} />

      {trivia.phase && trivia.phase.kind !== 'over' && hiddenRound !== triviaRound && !studio && (
        <TriviaPanel t={trivia} onHide={() => setHiddenRound(triviaRound)} up={!!session || chatOpen} />
      )}
      {trivia.phase && trivia.phase.kind !== 'over' && hiddenRound === triviaRound && !studio && (
        <button type="button" className={`lb-chip lb-chip-btn so-trivia-show${session || chatOpen ? ' so-trivia-up' : ''}`} onClick={() => setHiddenRound(0)}>Show trivia</button>
      )}

      {cardFor && !studio && (
        <PersonCard
          key={cardFor}
          personId={cardFor}
          myId={userId}
          label={isMitypeId(cardFor) ? '@mitype' : tagText(names[cardFor])}
          muted={voice.isMuted(cardFor)}
          onMessage={(id) => void messageMember(id)}
          onWave={() => waveAt(cardFor)}
          onInvitePlay={() => invitePlay(cardFor)}
          onMute={() => voice.setMuted(cardFor, !voice.isMuted(cardFor))}
          onBlock={async () => {
            const ok = await blockMember(userId, cardFor);
            if (ok) { addToast({ text: `${tagText(names[cardFor])} is blocked.` }); hide(cardFor); }
            return ok;
          }}
          onReport={async (reason) => {
            const ok = await reportMember(userId, cardFor, reason);
            if (ok) { addToast({ text: 'Thank you. Your report was sent and they are blocked for you.' }); hide(cardFor); }
            return ok;
          }}
          onClose={() => setCardFor(null)}
        />
      )}

      {showMenu && !studio && (
        <ClubMenu
          myId={userId}
          stats={stats}
          board={board}
          quiet={quiet}
          onQuiet={setQuietMode}
          canStartTrivia={!trivia.round}
          onStartTrivia={startTrivia}
          onGo={(where) => { goTo(where); setShowMenu(false); }}
          onClose={() => setShowMenu(false)}
        />
      )}

      {wishOpen && !studio && !session && <WishPanel onLight={lightLantern} onClose={() => setWishOpen(false)} />}

      {drinkMenu && !studio && !session && (
        <DrinkMenu
          current={look.drink ?? 'coffee'}
          holding={status.drink}
          houseUnlocked={perks.has('drink')}
          houseNeed={PERKS.find((p) => p.id === 'drink')?.need ?? ''}
          onPick={orderDrink}
          onClose={() => setDrinkMenu(false)}
        />
      )}

      {greeting && <Greeting username={username} onTour={() => endWelcome(true)} onClose={() => endWelcome(false)} />}

      {lost && <PictureLost />}
      {!roomReady && (
        <div className="lb-loading lb-loading-logo" aria-live="polite">
          <img src="/seven-oaks/seal-neon.svg" alt="Seven Oaks Social Club" width={200} height={200} />
          <span className="lb-chip">{!mounted ? `Setting up the room ${Math.round(progress)}%` : settled || waited ? `Lighting the lanterns ${Math.round(fitted * 100)}%` : 'Planting the garden'}</span>
          <span className="lb-loading-bar" aria-hidden="true"><i /></span>
          {/* fades in by itself, only on a visit that takes this long */}
          <span className="lb-loading-note">Your first visit takes a little longer. After that it opens fast.</span>
        </div>
      )}

      <div className={session ? 'lb-corner lb-corner-game' : 'lb-corner'}>
        {!session && !studio && (
          <button type="button" className="lb-chip lb-chip-btn so-club-chip" onClick={() => { setShowMenu((v) => !v); setCardFor(null); }} aria-expanded={showMenu}>
            <img src="/seven-oaks/mark.svg" alt="" width={16} height={16} /> Club
          </button>
        )}
        {!session && !studio && (
          <button type="button" className="lb-chip lb-chip-btn" onClick={openStudio} aria-label="Change your look">
            My look
          </button>
        )}
        <button type="button" className="lb-chip lb-chip-btn" onClick={() => setShowTips(true)} aria-label="How it works">
          Help
        </button>
        <MusicControls />
      </div>

      {studio && roomReady && (
        <LookStudio
          look={draft ?? look}
          first={firstLook}
          onChange={setDraft}
          onSaved={lookSaved}
          onCancel={closeStudio}
          perks={perks}
        />
      )}

      {showTips && roomReady && !studio && !greeting && (
        <div className="lb-tips" role="dialog" aria-label="How it works">
          <div className="lb-tips-title">Welcome to Seven Oaks</div>
          <ul>
            {(touch ? TOUCH_TIPS : DESKTOP_TIPS).map((t) => <li key={t}>{t}</li>)}
          </ul>
          <button type="button" className="lb-tips-ok" onClick={closeTips}>Got it</button>
        </div>
      )}
    </div>
  );
}
