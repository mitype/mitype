// A member's look in the lobby: which character they are, and the colours of
// their top, bottoms, shoes and hair. Chosen in the look studio the first
// time they come in, saved on their account (auth user metadata, so it needs
// no database change and follows them to every device), and shared with
// everyone in the room through presence.
//
// Looks arrive from other people's devices, so every look is checked here
// (known character, known colours only) before it is used.

import { CHARACTERS, characterFor } from './lobbyMath';
import type { HairCut } from './hair';
import type { Cap } from './hairCaps';

export type CharacterName = (typeof CHARACTERS)[number];
export type LookSlot = 'skin' | 'top' | 'bottom' | 'shoes' | 'hair';
export const LOOK_SLOTS: readonly LookSlot[] = ['skin', 'top', 'bottom', 'shoes', 'hair'];

/**
 * Hair styles anyone can pick; without one, a character wears the hair it was made with.
 * `cap`: the artist's hairstyle on the crown (hairCaps.ts). `grow`: what is added to it (hair.ts).
 */
export const HAIR_STYLES = [
  { id: 'messybun', name: 'Messy bun', cap: 'messybun' },
  { id: 'topbun', name: 'Top bun', cap: 'topbun' },
  { id: 'lowbun', name: 'Low bun', cap: 'lowbun' },
  { id: 'pixie', name: 'Pixie', cap: 'pixie' },
  { id: 'curlycrop', name: 'Curly crop', cap: 'curlycrop' },
  { id: 'long', name: 'Long and straight', cap: 'messybun', grow: 'long' },
  { id: 'swept', name: 'Long, swept bangs', cap: 'pixie', grow: 'long' },
  { id: 'bangs', name: 'Long, full bangs', cap: 'lowbun', grow: 'bangs' },
  { id: 'waves', name: 'Long waves', cap: 'messybun', grow: 'waves' },
  { id: 'curls', name: 'Long curls', cap: 'curlycrop', grow: 'curls' },
  { id: 'curlybangs', name: 'Curls with bangs', cap: 'curlycrop', grow: 'curlybangs' },
  { id: 'ponytail', name: 'Ponytail', cap: 'slick', grow: 'ponytail' },
  { id: 'braids', name: 'Two braids', cap: 'slick', grow: 'braids' },
  { id: 'afro', name: 'Afro', cap: 'curlycrop', grow: 'afro' },
  { id: 'puffs', name: 'Afro puffs', cap: 'slick', grow: 'puffs' },
  { id: 'quiff', name: 'Quiff', cap: 'quiff' },
  { id: 'sidepart', name: 'Side part', cap: 'sidepart' },
  { id: 'shaggy', name: 'Shaggy', cap: 'shaggy' },
  { id: 'fade', name: 'Fade', cap: 'fade' },
  { id: 'bald', name: 'Bald' },
] as const satisfies ReadonlyArray<{ id: string; name: string; cap?: Cap; grow?: HairCut }>;
export const HATS = [
  { id: 'beanie', name: 'Beanie' },
  { id: 'cap', name: 'Cap' },
  { id: 'bucket', name: 'Bucket hat' },
  { id: 'tophat', name: 'Top hat' },
  { id: 'headband', name: 'Headband' },
  { id: 'headphones', name: 'Headphones' },
  { id: 'crown', name: 'Crown' },
  { id: 'ears', name: 'Cat ears' },
  { id: 'santa', name: 'Santa hat' },
] as const;
export const GLASSES = [
  { id: 'round', name: 'Round' },
  { id: 'square', name: 'Square' },
  { id: 'shades', name: 'Shades' },
  { id: 'wayfarer', name: 'Wayfarer' },
] as const;
export const NECKWEAR = [
  { id: 'chain', name: 'Chain' },
  { id: 'pearls', name: 'Pearls' },
  { id: 'scarf', name: 'Scarf' },
  { id: 'bowtie', name: 'Bow tie' },
] as const;
export type HairStyle = (typeof HAIR_STYLES)[number]['id'];
export type HatId = (typeof HATS)[number]['id'];
export type GlassesId = (typeof GLASSES)[number]['id'];
export type NeckId = (typeof NECKWEAR)[number]['id'];
const ids = (list: ReadonlyArray<{ id: string }>) => new Set(list.map((x) => x.id));
const HAT_IDS = ids(HATS);
const GLASSES_IDS = ids(GLASSES);
const NECK_IDS = ids(NECKWEAR);
/** Hair styles that sit under a hat. Big shapes (afro, puffs, bun) would poke through it. */
const UNDER_HAT: ReadonlySet<string> = new Set(HAIR_STYLES.map((x) => x.id).filter((id) => id !== 'afro' && id !== 'puffs' && id !== 'topbun'));

/** The women: none of them can be bald. */
export const WOMEN: ReadonlySet<string> = new Set(['megan', 'kate', 'elizabeth', 'sophie', 'louise', 'michelle', 'jackie']);
/** What someone wears until they pick a style, when it is not simply the hair they were made with. */
const AT_FIRST: Partial<Record<CharacterName, HairStyle>> = { sophie: 'waves', michelle: 'curls', jackie: 'waves' };
/** Their own hair colours, for a style in the same colour. */
export const NATURAL: Partial<Record<CharacterName, string>> = {
  megan: '#4a2f1e', kate: '#97714a', elizabeth: '#17120f', sophie: '#bfa06c', louise: '#16120f', michelle: '#17120f', jackie: '#8f8bd0',
  remy: '#a88758', leonard: '#17130f', brian: '#3b2a1c', josh: '#1a1410', alex: '#14100d', adam: '#1d1511', bryce: '#2f1f17', james: '#14100d',
};
/** These come with a hat, helmet or puffs that are part of them: long hair is added below it, and the other styles do not fit. */
export const COVERED_HEADS: ReadonlySet<string> = new Set(['michelle', 'jackie', 'james', 'alex']);
const BELOW_A_HAT: ReadonlySet<string> = new Set(['long', 'waves', 'curls', 'braids']);
/** The styles a character can pick from. */
export function stylesFor(c: CharacterName) { return HAIR_STYLES.filter((s) => (COVERED_HEADS.has(c) ? BELOW_A_HAT.has(s.id) : s.id !== 'bald' || !WOMEN.has(c))); }
/** The hair style someone is seen with (none: the hair they were made with). */
export function wornStyle(look: Look): HairStyle | undefined { return look.style ?? AT_FIRST[look.c]; }

export interface Look {
  c: CharacterName;
  top?: string;
  bottom?: string;
  shoes?: string;
  hair?: string;
  skin?: string;
  /** A hair style added to the character, a hat, glasses and neckwear. */
  style?: HairStyle;
  hat?: HatId;
  glasses?: GlassesId;
  neck?: NeckId;
  /** The colour of the hat and neckwear (when it can be coloured). */
  accent?: string;
  /** An earned name tag colour (Seven Oaks perks). */
  tag?: 'gold' | 'green';
  /** The drink in hand, ordered from Bunny at the bar (none: the coffee mug). */
  drink?: 'oaks' | 'lemonade' | 'water';
}

/** Which mesh in each character file is which part (empty: that part cannot be recoloured). */
export const CHARACTER_PARTS: Record<CharacterName, Partial<Record<LookSlot, string>>> = {
  megan: { skin: 'Ch22_Body', top: 'Ch22_Shirt', bottom: 'Ch22_Pants', shoes: 'Ch22_Sneakers', hair: 'Ch22_Hair' },
  kate: { skin: 'Ch21_Body', top: 'Ch21_Shirt', bottom: 'Ch21_Pants', shoes: 'Ch21_Shoes', hair: 'Ch21_Hair' },
  elizabeth: { skin: 'Ch26_Body', top: 'Ch26_Shirt', bottom: 'Ch26__Pants', shoes: 'Ch26_Heels', hair: 'Ch26_Hair' },
  sophie: { skin: 'Ch02_Body', top: 'Ch02_Cloth', shoes: 'Ch02_Sneakers', hair: 'Ch02_Hair' },
  louise: { skin: 'Ch07_Body', top: 'Ch07_Suit', bottom: 'Ch07_Pants', shoes: 'Ch07_Heels', hair: 'Ch07_Hair' },
  remy: { skin: 'Body', top: 'Tops', bottom: 'Bottoms', shoes: 'Shoes', hair: 'Hair' },
  leonard: { skin: 'Ch31_Body', top: 'Ch31_Sweater', bottom: 'Ch31_Pants', shoes: 'Ch31_Shoes', hair: 'Ch31_Hair' },
  brian: { skin: 'Ch01_Body', top: 'Ch01_Shirt', bottom: 'Ch01_Pants', shoes: 'Ch01_Sneakers' },
  josh: { skin: 'Ch23_Body', top: 'Ch23_Suit', bottom: 'Ch23_Pants', shoes: 'Ch23_Shoes', hair: 'Ch23_Hair' },
  alex: {},
  adam: { skin: 'Ch08_Body', top: 'Ch08_Hoodie', bottom: 'Ch08_Pants', shoes: 'Ch08_Sneakers', hair: 'Ch08_Hair' },
  bryce: { skin: 'Ch42_Body1', top: 'Ch42_Shirt', bottom: 'Ch42_Shorts', shoes: 'Ch42_Sneakers', hair: 'Ch42_Hair1' },
  james: {},
  michelle: {},
  jackie: {},
};

/** The mesh that is the whole body, for fitting hats and glasses to the head (Alex is one piece). */
export const BODY_MESH: Record<CharacterName, string> = {
  megan: 'Ch22_Body', kate: 'Ch21_Body', elizabeth: 'Ch26_Body', sophie: 'Ch02_Body', louise: 'Ch07_Body',
  remy: 'Body', leonard: 'Ch31_Body', brian: 'Ch01_Body', josh: 'Ch23_Body', alex: 'Ch18',
  adam: 'Ch08_Body', bryce: 'Ch42_Body1', james: 'Ch06_1', michelle: 'Ch03', jackie: 'Ch29',
};

/** What each part is called in the studio (Sophie's top is a whole outfit). */
export function slotLabel(c: CharacterName, slot: LookSlot): string {
  if (slot === 'top') return c === 'sophie' ? 'Outfit' : 'Top';
  if (slot === 'skin') return 'Skin';
  if (slot === 'bottom') return 'Bottoms';
  if (slot === 'shoes') return 'Shoes';
  return 'Hair';
}

export interface Swatch { name: string; hex: string }

/** Skin tones. */
export const SKIN: readonly Swatch[] = [
  { name: 'Porcelain', hex: '#f6d9c4' },
  { name: 'Fair', hex: '#efc3a0' },
  { name: 'Light', hex: '#e3ab80' },
  { name: 'Golden', hex: '#d19868' },
  { name: 'Tan', hex: '#c0814f' },
  { name: 'Caramel', hex: '#a86a3e' },
  { name: 'Brown', hex: '#8a5230' },
  { name: 'Deep brown', hex: '#6a3d25' },
  { name: 'Espresso', hex: '#4d2c1c' },
  { name: 'Ebony', hex: '#38201a' },
];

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
  { name: 'Burgundy', hex: '#6d1830' },
  { name: 'Olive', hex: '#6b7a3a' },
  { name: 'Mint', hex: '#8fe0b8' },
  { name: 'Sky', hex: '#8cc8ff' },
  { name: 'Lavender', hex: '#b9a4f0' },
  { name: 'Gold', hex: '#d9a93a' },
  { name: 'Coral', hex: '#ff7a6b' },
  { name: 'Cream', hex: '#efe3c8' },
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
  { name: 'Teal', hex: '#1fb5b0' },
  { name: 'Green', hex: '#2f9e6b' },
  { name: 'Honey', hex: '#b9812c' },
  { name: 'Silver', hex: '#c9cdd6' },
];

/** Glowing colours, earned with the Neon colours perk. */
export const NEON: readonly Swatch[] = [
  { name: 'Neon pink', hex: '#ff2e8f' },
  { name: 'Neon green', hex: '#39ff88' },
  { name: 'Neon blue', hex: '#2ee6ff' },
  { name: 'Neon gold', hex: '#ffd23f' },
  { name: 'Neon violet', hex: '#b56bff' },
];

/** What a hair style may be worn with: big shapes need the hat off. */
export function styleFitsHat(style: HairStyle | undefined): boolean {
  return !style || UNDER_HAT.has(style);
}

export function swatchesFor(slot: LookSlot, neon = false): readonly Swatch[] {
  if (slot === 'skin') return SKIN;
  const base = slot === 'hair' ? HAIR : CLOTHES;
  return neon ? [...base, ...NEON] : base;
}

const ALLOWED = new Set([...SKIN, ...CLOTHES, ...HAIR, ...NEON].map((s) => s.hex));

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
  // (the bun of the first version is the top bun now)
  const asked = r.style === 'bun' ? 'topbun' : r.style;
  const style = stylesFor(name).find((s) => s.id === asked)?.id;
  for (const slot of LOOK_SLOTS) {
    const v = r[slot];
    // a hair style can be coloured even on a character with no hair of its own
    const has = parts[slot] || (slot === 'hair' && ((style && style !== 'bald') || AT_FIRST[name]));
    if (typeof v === 'string' && ALLOWED.has(v.toLowerCase()) && has) look[slot] = v.toLowerCase();
  }
  if (style) look.style = style;
  if (typeof r.hat === 'string' && HAT_IDS.has(r.hat)) look.hat = r.hat as HatId;
  if (typeof r.glasses === 'string' && GLASSES_IDS.has(r.glasses)) look.glasses = r.glasses as GlassesId;
  if (typeof r.neck === 'string' && NECK_IDS.has(r.neck)) look.neck = r.neck as NeckId;
  if (typeof r.accent === 'string' && ALLOWED.has(r.accent.toLowerCase())) look.accent = r.accent.toLowerCase();
  if (look.hat && look.style && !UNDER_HAT.has(look.style)) delete look.style;
  if (r.tag === 'gold' || r.tag === 'green') look.tag = r.tag;
  if (r.drink === 'oaks' || r.drink === 'lemonade' || r.drink === 'water') look.drink = r.drink;
  return look;
}

/** A short text that changes whenever the look changes (for caching). */
export function lookKey(look: Look | null | undefined): string {
  if (!look) return '';
  return [
    look.c, look.top ?? '', look.bottom ?? '', look.shoes ?? '', look.hair ?? '', look.tag ?? '', look.drink ?? '',
    look.skin ?? '', look.style ?? '', look.hat ?? '', look.glasses ?? '', look.neck ?? '', look.accent ?? '',
  ].join('|');
}

export function sameLook(a: Look | null | undefined, b: Look | null | undefined): boolean {
  return lookKey(a) === lookKey(b);
}
