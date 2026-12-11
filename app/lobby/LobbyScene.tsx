'use client';
// The 3D lobby. Loaded only on /lobby, only after the access check passes
// (see page.tsx), so three.js never ships to any other page.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { KeyboardControls, PerformanceMonitor, useProgress } from '@react-three/drei';
import { Joystick } from 'bvhecctrl';
import { Club, ClubColliders, type Quality, type SelfState } from './Club';
import { Effects } from './Effects';
import { LocalPlayer, type PlayerActions, type PlayerStatus } from './LocalPlayer';
import { RemotePlayers } from './RemotePlayers';
import { TestBots, testBotsWanted } from './TestBots';
import { LookLayer, type LookState } from './LookLayer';
import { useLobbyChannel } from './useLobbyChannel';
import { MusicControls } from './MusicControls';
import { ChatBar, ChatLog, MicButton, type ChatLine } from './Social';
import { LookStudio } from './LookStudio';
import { defaultLook, type Look } from './avatarLook';
import { LobbyVoice, type MicState } from './lobbyVoice';
import { music } from './lobbyAudio';
import { onUserGesture } from './audioUnlock';
import { GamesScene, useGameStore, useHouse, useTables, type GameSession, type GameView } from './games/Games';
import { GameHud } from './games/GameHud';
import { GAME_NAMES } from './games/stations';
import { HOUSE, stationById, type TableState } from './games/gameStore';
import type { PoolAim } from './games/Pool3D';
import type { DartAim } from './games/Darts3D';
import type { BowlAim } from './games/Bowling3D';
import { BakedShadows } from './BakedShadows';
import { CHAT_GAP_MS, DANCES, ROOM, STALE_MS, cleanChat, spawnFor, tagText, withinChat, yawToward } from './lobbyMath';
import type { RemoteSample } from './useLobbyChannel';

const TOUCH_TIPS = [
  'Drag anywhere to look around.',
  'Use the circle, or tap the floor, to walk.',
  'Tap a seat to go sit there.',
  'Open Moves to wave, cheer or dance.',
  'Walk up to a game in the game room to play.',
];
const DESKTOP_TIPS = [
  'Click to look around. Esc lets go of the mouse.',
  'WASD or the arrow keys walk. Hold Shift to run.',
  'E sits on the nearest seat. F grabs a drink at the bar.',
  'Open Moves to wave, cheer or dance (G, C, V and H).',
  'Walk up to a game in the game room to play.',
];

/** How long each gesture plays (wave, clap, cheer), in ms. */
const GESTURE_MS = [0, 2600, 3200, 3000, 2600];
/** How long a speech bubble stays up. */
const BUBBLE_MS = 7000;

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
      const people: Array<{ id: string; distance: number }> = [];
      for (const [id, s] of samples.current) {
        if (now - s.at > STALE_MS) continue;
        people.push({ id, distance: Math.hypot(s.pose.x - me.x, s.pose.z - me.z) });
      }
      voice.update(people);
    };
    const timer = window.setInterval(tick, 400);
    return () => window.clearInterval(timer);
  }, [voice, samples, selfRef]);
  return null;
}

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

function isTouchFirst(): boolean {
  try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; }
}

/** Phones start on the lighter look. Locally, /lobby?quality=low previews it on a computer. */
function startingQuality(): Quality {
  if (process.env.NODE_ENV !== 'production') {
    const q = new URLSearchParams(window.location.search).get('quality');
    if (q === 'low' || q === 'high') return q;
  }
  return isTouchFirst() ? 'low' : 'high';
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

  const { status: link, peers, names, looks, samples, sendPose, sendGame, onGame, retry } = useLobbyChannel(userId, blocked, look);
  const spawn = useMemo(() => spawnFor(userId), [userId]);
  // Arrive facing the stage and the big screen.
  const lookRef = useRef<LookState>({ yaw: yawToward(spawn[0], spawn[1], 0, -5), pitch: 0.04, tap: null });
  const selfRef = useRef<SelfState>({ x: spawn[0], z: spawn[1], dancing: false, gesture: 0 });
  const crowd = useMemo(() => ({ self: selfRef, samples }), [samples]);
  const [touch] = useState(isTouchFirst);
  const [bots] = useState(testBotsWanted);
  // Phones start on the lighter look; any device steps down if it struggles.
  const [quality, setQuality] = useState<Quality>(startingQuality);
  const [showTips, setShowTips] = useState(() => !tipsSeen());
  const [showPeople, setShowPeople] = useState(false);
  const [showMoves, setShowMoves] = useState(false);

  // --- talking: voice and chat ---
  const voice = useMemo(() => new LobbyVoice(userId, sendGame), [userId, sendGame]);
  const [micState, setMicState] = useState<MicState>('off');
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
  useEffect(() => { music.player?.setDuck(micState === 'on'); }, [micState]);

  const namesRef = useRef(names);
  useEffect(() => { namesRef.current = names; }, [names]);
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
    if (!withinChat(x, z, me.x, me.z)) return;
    addLine({ key: `${from}-${Date.now()}`, from, name: tagText(namesRef.current[from]), text, mine: false, at: Date.now() });
    showBubble(from, text);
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
    return true;
  };
  const actionsRef = useRef<PlayerActions>({ sitRequest: false, drinkRequest: false, danceRequest: false, nextDanceRequest: false, gesture: 0, gestureUntil: 0 });
  const [status, setStatus] = useState<PlayerStatus>({ canSit: false, seated: false, atBar: false, drink: false, dancing: false, danceStyle: 0, station: null });
  const { progress } = useProgress();
  // The loading card covers only the first load of the room; people arriving
  // later load in quietly (a simple figure stands in until they are ready).
  const [roomReady, setRoomReady] = useState(false);
  const markReady = useCallback(() => setRoomReady(true), []);

  // --- games ---
  const store = useGameStore(userId, { status: link, peers, sendGame, onGame });
  const tables = useTables(store);
  useHouse(store, tables);
  const [session, setSession] = useState<GameSession | null>(null);
  const gameView = useRef<GameView>({ view: null, body: null });
  const poolAim = useRef<PoolAim>({ dx: 0, dz: -1, power: 0.5 });
  const dartAim = useRef<DartAim>({ x: 0, y: 0.1 });
  const bowlAim = useRef<BowlAim>({ x: 0, curve: 0 });
  const aims = useMemo(() => ({ pool: poolAim, darts: dartAim, bowl: bowlAim }), []);
  const [rolling, setRolling] = useState<Record<string, boolean>>({});
  const onRolling = useCallback((id: string, r: boolean) => {
    setRolling((prev) => (prev[id] === r ? prev : { ...prev, [id]: r }));
  }, []);
  const nameOf = useCallback((id: string) => {
    if (!id) return 'Open seat';
    if (id === userId) return tagText(username);
    if (id === HOUSE) return 'Practice partner';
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
    gameView.current = { view: { ...spot.view }, body: { x: spot.x, z: spot.z, r: spot.r, seat: spot.seat } };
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
  const nearStation = !session && status.station ? stationById(status.station) : undefined;
  const nearTable = nearStation ? tables[nearStation.id] : undefined;
  const nearFull = !!nearTable && store.seatsOf(nearTable).every((p) => p && p !== HOUSE);
  const activeStation = session ? stationById(session.stationId) : undefined;
  const activeTable = session ? tables[session.stationId] : undefined;

  const sitOrStand = () => { actionsRef.current.sitRequest = true; };
  const toggleDrink = () => { actionsRef.current.drinkRequest = true; };
  // Gestures close the menu so the view is clear; dancing keeps it open for "New move".
  const gesture = (g: number) => { startGesture(actionsRef.current, g); setShowMoves(false); };
  const dance = () => { actionsRef.current.danceRequest = true; };
  const nextMove = () => { actionsRef.current.nextDanceRequest = true; };
  const closeTips = () => {
    setShowTips(false);
    try { window.localStorage.setItem(TIPS_KEY, '1'); } catch { /* ignore */ }
  };

  // Keyboard: E sits or stands, F grabs or puts down a drink, G waves, C claps,
  // V cheers, H dances, N switches dance moves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      // No moves while you are choosing your look.
      if (studioRef.current) return;
      if (e.code === 'KeyE') actionsRef.current.sitRequest = true;
      else if (e.code === 'KeyF') actionsRef.current.drinkRequest = true;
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


  const here = peers.length + 1;

  return (
    <div className="lb-stage" data-no-swipe-back="true">
      <KeyboardControls map={KEYS}>
        <Canvas
          dpr={quality === 'high' ? [1, 2] : [1, 1.5]}
          shadows={false}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          camera={{ fov: 60, near: 0.05, far: 120, position: [spawn[0], 1.6, spawn[1]] }}
          fallback={<div className="lb-center">This device could not start Seven Oaks.</div>}
          style={{ touchAction: 'none' }}
        >
          <color attach="background" args={['#06040b']} />
          <PerformanceMonitor onDecline={() => setQuality('low')} />
          <Club quality={quality} crowd={crowd} />
          <BakedShadows x0={-ROOM.halfWidth} x1={ROOM.halfWidth} z0={ROOM.back} z1={ROOM.front} opacity={quality === 'high' ? 0.75 : 0.95} />
          <SceneReady onReady={markReady} />
          <DevHook />
          <ClubColliders />
          <Effects quality={quality} />
          <LocalPlayer userId={userId} look={draft ?? look} studio={studio} spawn={spawn} lookRef={lookRef} actionsRef={actionsRef} samples={samples} selfRef={selfRef} gameView={gameView} onPose={sendPose} onStatus={setStatus} />
          <GamesScene quality={quality} store={store} session={session} gameView={gameView} aims={aims} namesFor={namesFor} onRolling={onRolling} />
          <RemotePlayers peers={peers} names={names} samples={samples} voice={voice} bubbles={bubbles} looks={looks} />
          <VoiceDriver voice={voice} samples={samples} selfRef={selfRef} />
          {bots && <TestBots />}
        </Canvas>
      </KeyboardControls>

      <LookLayer lookRef={lookRef} disabled={!!session} />

      {!session && !studio && (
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

      <div className="lb-status" aria-live="polite">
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
                <span>{voice.speaking(id) && <i className="lb-talking" aria-label="talking" />}{tagText(names[id])}</span>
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
      {chatOpen && <ChatBar onSend={sendChat} onClose={() => setChatOpen(false)} />}

      <div className="lb-actions" hidden={!!session || studio}>
        {showMoves && (
          <div className="lb-moves" role="menu" aria-label="Moves">
            <button type="button" role="menuitem" className="lb-move" onClick={() => gesture(1)}>Wave</button>
            <button type="button" role="menuitem" className="lb-move" onClick={() => gesture(2)}>Clap</button>
            <button type="button" role="menuitem" className="lb-move" onClick={() => gesture(3)}>Cheer</button>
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
        {(status.canSit || status.seated) && (
          <button type="button" className="lb-action" onClick={sitOrStand}>
            {status.seated ? 'Stand up' : 'Sit'}
          </button>
        )}
        {(status.atBar || status.drink) && (
          <button type="button" className="lb-action" onClick={toggleDrink}>
            {status.drink ? 'Put the drink down' : 'Grab a drink'}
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

      {!roomReady && (
        <div className="lb-loading lb-loading-logo" aria-live="polite">
          <img src="/seven-oaks/seal-neon.svg" alt="Seven Oaks Social Club" width={200} height={200} />
          <span className="lb-chip">Setting up the room {Math.round(progress)}%</span>
        </div>
      )}

      <div className="lb-corner">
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
        />
      )}

      {showTips && roomReady && !studio && (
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
