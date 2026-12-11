// A member's look in the lobby: which character they are, and the colours of
// their top, bottoms, shoes and hair. Chosen in the look studio the first
// time they come in, saved on their account (auth user metadata, so it needs
// no database change and follows them to every device), and shared with
// everyone in the room through presence.
//
// Looks arrive from other people's devices, so every look is checked here
// (known character, known colours only) before it is used.

import { CHARACTERS, characterFor } from './lobbyMath';

export type CharacterName = (typeof CHARACTERS)[number];
export type LookSlot = 'top' | 'bottom' | 'shoes' | 'hair';
export const LOOK_SLOTS: readonly LookSlot[] = ['top', 'bottom', 'shoes', 'hair'];

export interface Look {
  c: CharacterName;
  top?: string;
  bottom?: string;
  shoes?: string;
  hair?: string;
  /** An earned name tag colour (Seven Oaks perks). */
  tag?: 'gold' | 'green';
  /** The drink in hand, ordered from Bunny at the bar (none: the coffee mug). */
  drink?: 'oaks' | 'lemonade' | 'water';
}

/** Which mesh in each character file is which part (empty: that part cannot be recoloured). */
export const CHARACTER_PARTS: Record<CharacterName, Partial<Record<LookSlot, string>>> = {
  megan: { top: 'Ch22_Shirt', bottom: 'Ch22_Pants', shoes: 'Ch22_Sneakers', hair: 'Ch22_Hair' },
  kate: { top: 'Ch21_Shirt', bottom: 'Ch21_Pants', shoes: 'Ch21_Shoes', hair: 'Ch21_Hair' },
  elizabeth: { top: 'Ch26_Shirt', bottom: 'Ch26__Pants', shoes: 'Ch26_Heels', hair: 'Ch26_Hair' },
  sophie: { top: 'Ch02_Cloth', shoes: 'Ch02_Sneakers', hair: 'Ch02_Hair' },
  louise: { top: 'Ch07_Suit', bottom: 'Ch07_Pants', shoes: 'Ch07_Heels', hair: 'Ch07_Hair' },
  remy: { top: 'Tops', bottom: 'Bottoms', shoes: 'Shoes', hair: 'Hair' },
  leonard: { top: 'Ch31_Sweater', bottom: 'Ch31_Pants', shoes: 'Ch31_Shoes', hair: 'Ch31_Hair' },
  brian: { top: 'Ch01_Shirt', bottom: 'Ch01_Pants', shoes: 'Ch01_Sneakers' },
  josh: { top: 'Ch23_Suit', bottom: 'Ch23_Pants', shoes: 'Ch23_Shoes', hair: 'Ch23_Hair' },
  alex: {},
};

/** What each part is called in the studio (Sophie's top is a whole outfit). */
export function slotLabel(c: CharacterName, slot: LookSlot): string {
  if (slot === 'top') return c === 'sophie' ? 'Outfit' : 'Top';
  if (slot === 'bottom') return 'Bottoms';
  if (slot === 'shoes') return 'Shoes';
  return 'Hair';
}

export interface Swatch { name: string; hex: string }

/** Clothing colours. */
export const CLOTHES: readonly Swatch[] = [
  { name: 'Black', hex: '#1d1d22' },
  { name: 'White', hex: '#f2f0ea' },
  { name: 'Grey', hex: '#8a8d94' },
  { name: 'Red', hex: '#c8283f' },
  { name: 'Pink', hex: '#ff5fa8' },
  { name: 'Orange', hex: '#ff8a3d' },
  { name: 'Yellow', hex: '#f2c641' },
  { name: 'Green', hex: '#2f9e6b' },
  { name: 'Teal', hex: '#1fb5b0' },
  { name: 'Blue', hex: '#2f6fe0' },
  { name: 'Navy', hex: '#1d2a52' },
  { name: 'Purple', hex: '#7b4fe0' },
  { name: 'Brown', hex: '#7a5232' },
  { name: 'Beige', hex: '#d9c2a0' },
];

/** Hair colours. */
export const HAIR: readonly Swatch[] = [
  { name: 'Black', hex: '#141210' },
  { name: 'Dark brown', hex: '#3b2618' },
  { name: 'Brown', hex: '#6b4426' },
  { name: 'Auburn', hex: '#8a3a1e' },
  { name: 'Blonde', hex: '#d8b26a' },
  { name: 'Platinum', hex: '#ece4d2' },
  { name: 'Grey', hex: '#9a9a9a' },
  { name: 'Red', hex: '#c0302a' },
  { name: 'Pink', hex: '#ff7ab8' },
  { name: 'Blue', hex: '#3a7bff' },
  { name: 'Purple', hex: '#8a5cff' },
];

/** Glowing colours, earned with the Neon colours perk. */
export const NEON: readonly Swatch[] = [
  { name: 'Neon pink', hex: '#ff2e8f' },
  { name: 'Neon green', hex: '#39ff88' },
  { name: 'Neon blue', hex: '#2ee6ff' },
  { name: 'Neon gold', hex: '#ffd23f' },
  { name: 'Neon violet', hex: '#b56bff' },
];

export function swatchesFor(slot: LookSlot, neon = false): readonly Swatch[] {
  const base = slot === 'hair' ? HAIR : CLOTHES;
  return neon ? [...base, ...NEON] : base;
}

const ALLOWED = new Set([...CLOTHES, ...HAIR, ...NEON].map((s) => s.hex));

/** The look someone has before choosing one: their usual character, original colours. */
export function defaultLook(id: string): Look {
  return { c: characterFor(id) };
}

/**
 * Checks a look from storage or from another device. Unknown characters
 * fail; unknown colours, and colours for parts that character does not
 * have, are dropped.
 */
export function cleanLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const c = r.c;
  if (typeof c !== 'string' || !(CHARACTERS as readonly string[]).includes(c)) return null;
  const name = c as CharacterName;
  const look: Look = { c: name };
  const parts = CHARACTER_PARTS[name];
  for (const slot of LOOK_SLOTS) {
    const v = r[slot];
    if (typeof v === 'string' && ALLOWED.has(v.toLowerCase()) && parts[slot]) look[slot] = v.toLowerCase();
  }
  if (r.tag === 'gold' || r.tag === 'green') look.tag = r.tag;
  if (r.drink === 'oaks' || r.drink === 'lemonade' || r.drink === 'water') look.drink = r.drink;
  return look;
}

/** A short text that changes whenever the look changes (for caching). */
export function lookKey(look: Look | null | undefined): string {
  if (!look) return '';
  return [look.c, look.top ?? '', look.bottom ?? '', look.shoes ?? '', look.hair ?? '', look.tag ?? '', look.drink ?? ''].join('|');
}

export function sameLook(a: Look | null | undefined, b: Look | null | undefined): boolean {
  return lookKey(a) === lookKey(b);
}
