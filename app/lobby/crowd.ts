// How often to tell the others where you are, for the number of people here.
//
// The live service counts a message once for whoever sends it and once for
// everyone who gets it, so the traffic of a room grows with the square of the
// people in it. A few people can send five times a second; a full room sends
// less often, and everyone is drawn a little further behind so it stays smooth.
// Pure rules, with one small shared count (the channel and a timer keep it).

/** Messages a second the whole room may use for walking. (The service allows 100 on its smallest plan and 500 on the next: raise this to 300 there.) */
export const BUDGET = 60;
const HEARTBEAT_BUDGET = 25;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Time between two places sent while moving (ms). */
export function sendEvery(people: number, moving: number): number {
  return clamp((1000 * people * Math.max(1, moving)) / BUDGET, 200, 1500);
}
/** Time between two signs of life while standing still (ms). */
export function heartbeatEvery(people: number): number {
  return clamp((1000 * people * people) / HEARTBEAT_BUDGET, 2000, 12000);
}
/** Someone not heard from for this long is gone (ms). Those who leave properly go at once. */
export function goneAfter(people: number): number { return Math.max(6000, heartbeatEvery(people) * 2.5 + 1000); }
/** How far behind to draw others, from the time between their last two places (ms). */
export function drawBehind(gap: number): number { return clamp(gap * 1.1, 220, 1650); }

const room = { people: 1, moving: 1 };
export function setPeople(n: number) { room.people = Math.max(1, n); }
export function setMoving(n: number) { room.moving = Math.max(1, n); }
export const sendMs = () => sendEvery(room.people, room.moving);
export const heartbeatMs = () => heartbeatEvery(room.people);
export const staleMs = () => goneAfter(room.people);
