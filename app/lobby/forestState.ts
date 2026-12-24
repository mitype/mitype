// What the forest is doing, for the other parts of the club that need to know
// (the gate, the player, the lights on people, the sound). One small object;
// Forest.tsx writes it and everyone else only reads it.

export const forest = {
  /** Grown and ready to walk into. */
  ready: false,
  /** 0 to 1: how much of it has appeared. */
  here: 0,
  /** 0 to 1: how far the gate has swung open. */
  gate: 0,
  /** Getting the graphics card ready, out of sight. */
  warming: false,
  /** One of each canoe, built and waiting (for the same reason). */
  fleet: null as object[] | null,
  /** It could not load on this device: the gate stays shut. */
  failed: false,
  /** Light on people: a soft part and a stronger part with its direction (set each frame while you are inside). */
  soft: [0, 0, 0] as [number, number, number],
  lit: [0, 0, 0] as [number, number, number],
  from: [0, 1, 0] as [number, number, number],
};

/** Can people go through the gate yet? */
export function gateOpen(): boolean {
  return forest.ready && forest.gate > 0.55;
}
