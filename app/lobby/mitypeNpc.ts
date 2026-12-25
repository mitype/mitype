// The official Mitype avatar: a club character who is always in Seven Oaks.
// Everything here is plain logic (no React), so it can be tested:
//   - where Mitype is at any moment (a walk around the club that every screen
//     works out from the same clock, so everyone sees Mitype in the same place)
//   - what Mitype says back (friendly set lines, picked by keyword)

export interface RoutePoint { x: number; z: number; /** seconds standing here before walking on */ dwell: number }

/**
 * A loop through open floor only: in front of the stage, the middle of the
 * room, near the bar and back. Every leg runs clear of the sofas, poufs,
 * planters, high tables and the stage steps.
 */
export const MITYPE_ROUTE: readonly RoutePoint[] = [
  { x: -2.5, z: -1.5, dwell: 16 },   // the dance floor, left of centre
  { x: 2.5, z: -1.5, dwell: 12 },    // the dance floor, right of centre
  { x: 3.2, z: 1.0, dwell: 8 },
  { x: 3.2, z: 8.0, dwell: 14 },     // the middle of the room, toward the game room
  { x: -2.5, z: 8.0, dwell: 10 },
  { x: -6.4, z: 1.2, dwell: 18 },    // near the bar
  { x: -3.2, z: 3.5, dwell: 8 },
];

/** Walking speed in metres per second. */
export const MITYPE_SPEED = 1.1;

export interface PlaceAt { x: number; z: number; r: number; moving: boolean }

interface Leg { from: RoutePoint; to: RoutePoint; dist: number; walkMs: number; dwellMs: number }

function buildLegs(route: readonly RoutePoint[]): { legs: Leg[]; cycleMs: number } {
  const legs: Leg[] = route.map((from, i) => {
    const to = route[(i + 1) % route.length];
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    return { from, to, dist, walkMs: (dist / MITYPE_SPEED) * 1000, dwellMs: from.dwell * 1000 };
  });
  return { legs, cycleMs: legs.reduce((n, l) => n + l.dwellMs + l.walkMs, 0) };
}

const BUILT = buildLegs(MITYPE_ROUTE);

/** Where Mitype is at a moment in time (milliseconds, any clock every screen shares). */
export function mitypeAt(ms: number): PlaceAt {
  let t = ((ms % BUILT.cycleMs) + BUILT.cycleMs) % BUILT.cycleMs;
  for (const leg of BUILT.legs) {
    const heading = Math.atan2(leg.to.x - leg.from.x, leg.to.z - leg.from.z);
    if (t < leg.dwellMs) return { x: leg.from.x, z: leg.from.z, r: heading, moving: false };
    t -= leg.dwellMs;
    if (t < leg.walkMs) {
      const f = leg.walkMs > 0 ? t / leg.walkMs : 1;
      return { x: leg.from.x + (leg.to.x - leg.from.x) * f, z: leg.from.z + (leg.to.z - leg.from.z) * f, r: heading, moving: true };
    }
    t -= leg.walkMs;
  }
  const last = BUILT.legs[0].from;
  return { x: last.x, z: last.z, r: 0, moving: false };
}

/** How close someone has to be to talk with Mitype. */
export const TALK_RANGE = 10;
/** How close for Mitype to notice a dance or a drink and join in. */
export const JOIN_RANGE = 6;
/** How close for Mitype to welcome someone who walks up. */
export const GREET_RANGE = 4;

// --- what Mitype says ---------------------------------------------------------------------

const RULES: ReadonlyArray<{ test: RegExp; lines: readonly string[] }> = [
  { test: /\b(thanks|thank you|thx|ty)\b/i, lines: ['Anytime! Enjoy the club.', 'You are welcome! Glad you are here.'] },
  { test: /\b(bye|goodbye|see you|gotta go|leaving|later)\b/i, lines: ['See you soon! Come back Friday night for trivia and bowling.', 'Take care! The club is always open for you.'] },
  { test: /\b(how are you|how r u|hows it going|how is it going|whats up|what's up|sup)\b/i, lines: ['Doing great, it is a good night at Seven Oaks. How about you?', 'Living my best club life. How are you?'] },
  { test: /\b(drink|bar|bunny|thirsty|cocktail|coffee|lemonade|old fashioned)\b/i, lines: ['Bunny at the bar can fix you a drink. Grab one and I will toast with you!', 'Head to the bar and tell Bunny what you are having. I will meet you with a cheers!'] },
  { test: /\b(dance|dancing|floor|party)\b/i, lines: ['Open Moves and tap Dance. I will join you on the floor!', 'The dance floor is right in front of the stage. Show me your moves!'] },
  { test: /\b(game|games|play|pool|darts|bowling|chess|checkers|pong|cornhole|horseshoes?)\b/i, lines: ['Pool, darts, bowling, chess and checkers are in the game room. Tap someone and invite them to play!', 'Walk up to a table in the game room and tap Play. Invite a friend from their card!', 'Have you tried the garden games? Trashcan pong, cornhole and horseshoes are just out the garden door.'] },
  { test: /\b(trivia|quiz|friday|event|tournament)\b/i, lines: ['Friday night at 7 PM Pacific is trivia on the stage, then bowling and DJ Neo. You can also start a round any time from the Club menu.'] },
  { test: /\b(music|dj|song|neo)\b/i, lines: ['That is DJ Neo on the decks. You can change the music with the Music button.'] },
  { test: /\b(what is mitype|about mitype|mitype)\b/i, lines: ['Mitype is the social media that networks. Seven Oaks is the club for all members of Mitype.'] },
  { test: /\b(help|how do i|how to|what can i do|what do i do|where)\b/i, lines: ['Tap a person to see their card, wave, or message them. Use Moves to dance, and the Club menu for events and perks.', 'Walk with the joystick or tap the floor. Sit on any open seat, and tap a person to say hello.'] },
  { test: /\b(hi|hello|hey|yo|hola|howdy|good evening|good morning|good afternoon)\b/i, lines: ['Hey there! Welcome to Seven Oaks. I am Mitype. Good to see you!', 'Hello! Glad you stopped by. I am Mitype, official host of the club.'] },
];

const FALLBACK: readonly string[] = [
  'Love that! What brings you in tonight?',
  'Nice! Have you tried the games yet?',
  'Good one. Grab a drink and stay a while.',
  'Tell me more!',
  'That is great. Say hi to someone new while you are here!',
];

/** A friendly reply to something someone said near Mitype. `pick` is a number from 0 up to (not including) 1. */
export function mitypeReply(text: string, pick: number): string {
  const p = Math.min(0.999999, Math.max(0, pick));
  for (const rule of RULES) {
    if (rule.test.test(text)) return rule.lines[Math.floor(p * rule.lines.length)];
  }
  return FALLBACK[Math.floor(p * FALLBACK.length)];
}

/** Mitype's welcome for someone who walks up to say hello. */
export function mitypeWelcome(name: string): string {
  return `Hey ${name}! Welcome to Seven Oaks. I am Mitype. Say hi any time!`;
}

/** Mitype's answers to a wave and to an invite to play. */
export const WAVE_BACK = 'Hey you! Great to see you!';
export const INVITE_REPLY = 'I would love to, but I am hosting tonight. Grab someone from the club and I will cheer you on!';
export const TOAST_LINE = 'Cheers! Enjoy your drink!';
export const DANCE_LINE = 'Now we are talking! Love the moves!';

/** The room id Mitype is given: the official account with a suffix no real session uses. */
export const MITYPE_TAB = 'npc';
export const mitypeId = (accountId: string) => `${accountId}~${MITYPE_TAB}`;
export const isMitypeId = (id: string) => id.endsWith(`~${MITYPE_TAB}`);

/** The official account's username. */
export const MITYPE_USERNAME = 'mitype';

/** How long Mitype stays put (on your screen) after you talk to it, wave, or tap it. */
export const HOLD_MS = 12000;
