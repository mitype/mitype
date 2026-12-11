// Mitype's music library: royalty free tracks we can play inside the app.
//
// Every track here is from Pixabay (pixabay.com/music) under the Pixabay
// Content License: free for commercial use, no payment and no credit
// required. The one rule that matters for us: the files may not be offered
// on their own (as downloads or as a music library people take away). They
// only ever play as background inside Mitype, which the license allows.
// Raw downloads are kept in lobby-assets/music (not committed); the copies in
// public/lobby/music are volume levelled, faded and compressed (128 kbps).
//
// To add a track: download it from Pixabay, run it through the same ffmpeg
// line (see lobby-assets/LICENSES.md), put it in public/lobby/music and add a
// row below. Credit is optional, but we show artist names anyway.

export interface Track {
  id: string;
  title: string;
  artist: string;
  /** Path under /public. */
  src: string;
  /** The track's page, for our records. */
  source: string;
  seconds: number;
}

const base = '/lobby/music';

export const HOUSE_TRACKS: Track[] = [
  { id: 'forgiven', title: 'Forgiven', artist: '9JackJack8', src: `${base}/forgiven.mp3`, source: 'https://pixabay.com/music/deep-house-forgiven-melodic-deep-house-582111/', seconds: 201 },
  { id: 'solar-reverie', title: 'Solar Reverie', artist: 'OpenMindAudio', src: `${base}/solar-reverie.mp3`, source: 'https://pixabay.com/music/house-melodic-organic-house-music-solar-reverie-524250/', seconds: 207 },
  { id: 'organic-house', title: 'Organic House', artist: 'Aurec', src: `${base}/organic-house.mp3`, source: 'https://pixabay.com/music/house-organic-house-589703/', seconds: 263 },
  { id: 'ember', title: 'Ember', artist: '9JackJack8', src: `${base}/ember.mp3`, source: 'https://pixabay.com/music/upbeat-ember-classical-deep-house-463686/', seconds: 224 },
  { id: 'ashen-palms', title: 'Ashen Palms', artist: 'OpenMindAudio', src: `${base}/ashen-palms.mp3`, source: 'https://pixabay.com/music/house-deep-club-organic-house-music-ashen-palms-524258/', seconds: 194 },
  { id: 'groovy-instrumental', title: 'Melodic House Groovy Instrumental', artist: 'rediskasound', src: `${base}/groovy-instrumental.mp3`, source: 'https://pixabay.com/music/house-melodic-house-groovy-instrumental-565691/', seconds: 248 },
  { id: 'amber-terrain', title: 'Amber Terrain', artist: 'OpenMindAudio', src: `${base}/amber-terrain.mp3`, source: 'https://pixabay.com/music/house-deep-club-organic-house-remix-amber-terrain-524273/', seconds: 229 },
  { id: 'classic-deep-house', title: 'Classic Deep House', artist: 'SunSet', src: `${base}/classic-deep-house.mp3`, source: 'https://pixabay.com/music/deep-house-classic-deep-house-562924/', seconds: 152 },
  { id: 'deep-house-relax', title: 'Deep House Relax', artist: 'cornist', src: `${base}/deep-house-relax.mp3`, source: 'https://pixabay.com/music/deep-house-deep-houserelax-487441/', seconds: 320 },
  { id: 'sacred-drift', title: 'Sacred Drift', artist: 'OpenMindAudio', src: `${base}/sacred-drift.mp3`, source: 'https://pixabay.com/music/upbeat-deep-organic-house-club-remix-sacred-drift-524235/', seconds: 212 },
  { id: 'modern-deep-house', title: 'Modern Deep House', artist: 'ArtIssizm', src: `${base}/modern-deep-house.mp3`, source: 'https://pixabay.com/music/deep-house-modern-deep-house-602927/', seconds: 174 },
  { id: 'just-fly', title: 'Just Fly', artist: 'Rockot', src: `${base}/just-fly.mp3`, source: 'https://pixabay.com/music/soft-house-just-fly-warm-organic-house-amp-travel-music-647184/', seconds: 188 },
];

/** A shuffled play order that starts somewhere different each visit. */
export function shuffledOrder(count: number, rand: () => number = Math.random): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
