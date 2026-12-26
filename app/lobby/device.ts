// What kind of graphics a computer has, so the club opens at a weight it can
// carry. Everyday laptops draw with a small chip inside the processor: they
// start on the light look, the one phones have, and move up if they can.
// Pure rules here (tested); the name itself is read once, before the scene.

/** big: a real graphics card or an Apple chip. small: a laptop's built in graphics. none: no graphics chip in use at all. */
export type Graphics = 'big' | 'small' | 'none';

export function graphicsOf(name: string): Graphics {
  const n = name.toLowerCase();
  if (!n) return 'big';
  if (/swiftshader|llvmpipe|softpipe|basic render|software|warp\b/.test(n)) return 'none';
  if (/apple/.test(n)) return 'big';
  // Intel's separate cards carry a model number (Arc A770, B580); everything else of theirs is built in
  if (/intel/.test(n)) return /arc(\(tm\))? [ab]\d{3}/.test(n) ? 'big' : 'small';
  if (/adreno|mali|powervr|videocore|microsoft/.test(n)) return 'small';
  if (/nvidia|geforce|quadro/.test(n)) return /\b(mx ?\d{3}|gt ?\d{3,4}m?|9[1-4]0mx?|8[1-4]0m|nvs)\b/.test(n) ? 'small' : 'big';
  // AMD: a card says which one it is (RX 6600, Pro 5500M); built in ones only say "Radeon Graphics" or "Vega 8"
  if (/amd|radeon|ati\b/.test(n)) return /\brx ?\d|\bpro (w|v)?\d|radeon vii|firepro|r9 /.test(n) && !/vega \d{1,2} graphics/.test(n) ? 'big' : 'small';
  return 'big';
}

let found: Graphics | null = null;
/** This computer's graphics. Looked up once; the small canvas it needs is given back at once. */
export function graphicsHere(): Graphics {
  if (found) return found;
  let name = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
    if (gl) {
      const more = gl.getExtension('WEBGL_debug_renderer_info');
      name = String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* ignore */ }
  found = graphicsOf(name);
  return found;
}

// --- walking at the right speed however slowly it draws -----------------------------

/**
 * The walking engine counts at most 1/45 of a second for each picture, so at 10
 * pictures a second everyone would crawl. This is how much faster to walk to
 * make up for it: in steps, so it changes rarely, and never so far in one
 * picture that someone could pass through a wall.
 */
export function strideFor(ms: number): number {
  const want = Math.min(5, Math.max(1, (ms / 1000) * 45));
  return want < 1.12 ? 1 : Math.round(want * 4) / 4;
}

// --- one step lighter ---------------------------------------------------------------

export interface Weight { quality: 'high' | 'low'; /** Dots drawn for each point of the screen. */ sharp: number }
/** The least finely it is ever drawn: soft, but smooth. */
export const COARSEST = 0.6;
/**
 * The next lighter way to draw. `ratio`: dots per point of this screen. A
 * setting above that changes nothing, so every step starts from what is really
 * drawn. `far`: hopelessly slow, so go straight to something light. Null when
 * there is nothing lighter left.
 */
export function lighter(w: Weight, ratio: number, far: boolean, touch: boolean): Weight | null {
  const now = Math.min(w.sharp, Math.max(1, ratio));
  if (w.quality === 'high') {
    if (far) return { quality: 'low', sharp: Math.min(now, 0.85) };
    return now > 1.05 ? { quality: 'high', sharp: Math.max(1, now - 0.25) } : { quality: 'low', sharp: Math.min(now, 1) };
  }
  const least = touch ? 0.85 : COARSEST;
  if (now <= least + 0.01) return null;
  return { quality: 'low', sharp: Math.round(Math.max(least, Math.min(now, 1.5) - (far ? 0.4 : 0.2)) * 100) / 100 };
}
