// The soft edge of every strand of hair. The full picture is drawn with four
// samples a dot, and strands can cover some of them; the light picture has one,
// and there each dot is either hair or not (half answers would shine white).

import { ShaderChunk, type Material } from 'three';

const all = new Set<Material>();
const now = { soft: typeof matchMedia === 'function' ? !matchMedia('(pointer: coarse)').matches : true };

export function hairEdge(mat: Material) {
  mat.alphaToCoverage = now.soft;
  if (all.has(mat)) return;
  all.add(mat);
  mat.addEventListener('dispose', () => { all.delete(mat); });
}
/**
 * A strand is lit by which way the hair faces, not by which side of the thin
 * card you see: otherwise a light behind someone sparkles through their hair.
 */
export function litAsHair(sh: { fragmentShader: string }) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
}
/** The picture changed between full and light. */
export function softHair(soft: boolean) {
  if (now.soft === soft) return;
  now.soft = soft;
  for (const m of all) { m.alphaToCoverage = soft; m.needsUpdate = true; }
}
