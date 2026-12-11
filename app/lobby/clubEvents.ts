// Seven Oaks events: Friday nights at 7 PM Pacific.
//
// One weekly night with three parts: trivia on the stage first, then the
// bowling tournament and DJ night until close. Change the times here; every
// screen, the welcome sign and the reminder job read them from this file.
//
// Pure (no React, no three.js), so the tests can check it.

export const EVENT_TIME_ZONE = 'America/Los_Angeles';
/** Day of the week (0 Sunday ... 5 Friday) and start time, in Pacific time. */
export const EVENT_DAY = 5;
export const EVENT_START_MINUTE = 19 * 60;
/** How long the night runs, in minutes. */
export const EVENT_LENGTH = 180;
/** Reminders go out this many minutes before the start. */
export const REMINDER_LEAD = 15;

export type EventPartKey = 'trivia' | 'bowling' | 'dj';

export interface EventPart {
  key: EventPartKey;
  title: string;
  where: string;
  /** Minutes after the night starts. */
  from: number;
  to: number;
}

export const EVENT_PARTS: readonly EventPart[] = [
  { key: 'trivia', title: 'Trivia night', where: 'On the stage', from: 0, to: 30 },
  { key: 'bowling', title: 'Bowling tournament', where: 'The lanes in the game room', from: 30, to: EVENT_LENGTH },
  { key: 'dj', title: 'DJ night with DJ Neo', where: 'The dance floor', from: 30, to: EVENT_LENGTH },
];

export const EVENT_NAME = 'Friday Night at Seven Oaks';
export const EVENT_WHEN = 'Fridays at 7 PM Pacific';

const WEEK = 7 * 1440;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let clockFormat: Intl.DateTimeFormat | null = null;

/** Day of the week and minutes after midnight in Pacific time. */
export function pacificClock(ms: number): { weekday: number; minute: number } {
  if (!clockFormat) {
    clockFormat = new Intl.DateTimeFormat('en-US', {
      timeZone: EVENT_TIME_ZONE, weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
  }
  let weekday = 0;
  let h = 0;
  let m = 0;
  let s = 0;
  for (const p of clockFormat.formatToParts(new Date(ms))) {
    if (p.type === 'weekday') weekday = Math.max(0, DAYS.indexOf(p.value));
    else if (p.type === 'hour') h = Number(p.value) % 24;
    else if (p.type === 'minute') m = Number(p.value);
    else if (p.type === 'second') s = Number(p.value);
  }
  return { weekday, minute: h * 60 + m + s / 60 };
}

export interface EventStatus {
  /** True while the night is on. */
  live: boolean;
  /** Minutes since the night started (only while live). */
  minutesIn: number;
  /** Minutes until the next night starts (0 while live). */
  startsIn: number;
  /** The parts happening right now. */
  parts: EventPart[];
}

export function eventStatus(ms: number): EventStatus {
  const { weekday, minute } = pacificClock(ms);
  const intoWeek = weekday * 1440 + minute;
  let since = intoWeek - (EVENT_DAY * 1440 + EVENT_START_MINUTE);
  if (since < 0) since += WEEK;
  const live = since < EVENT_LENGTH;
  return {
    live,
    minutesIn: live ? since : 0,
    startsIn: live ? 0 : WEEK - since,
    parts: live ? EVENT_PARTS.filter((p) => since >= p.from && since < p.to) : [],
  };
}

/** Is one part (say trivia) on right now? */
export function partLive(ms: number, key: EventPartKey): boolean {
  return eventStatus(ms).parts.some((p) => p.key === key);
}

/** "in 2 days", "in 3 hours", "in 12 minutes", "now". */
export function startsInText(minutes: number): string {
  if (minutes <= 0) return 'now';
  if (minutes < 60) {
    const m = Math.max(1, Math.round(minutes));
    return `in ${m} minute${m === 1 ? '' : 's'}`;
  }
  if (minutes < 1440) {
    const h = Math.round(minutes / 60);
    return `in ${h} hour${h === 1 ? '' : 's'}`;
  }
  const d = Math.round(minutes / 1440);
  return `in ${d} day${d === 1 ? '' : 's'}`;
}

/** True when the reminder job should send: in the last few minutes before the start. */
export function reminderWindow(ms: number): boolean {
  const s = eventStatus(ms);
  // a little slack, as scheduled jobs can start a few minutes late
  return !s.live && s.startsIn <= REMINDER_LEAD + 5 && s.startsIn > 0;
}
