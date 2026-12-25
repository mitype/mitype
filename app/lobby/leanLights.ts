// Lamps that cannot reach a surface cost it nothing.
//
// Left alone, the graphics library writes the full sum for every lamp into
// every material (the club has over twenty), and works all of it out for every
// dot on the screen, including lamps on the far side of the room. Here the
// lamps are gone through one by one instead, and any that adds no light to the
// dot is skipped. The picture is exactly the same. The programs are also far
// shorter, so a first visit spends much less time preparing them.
//
// Must run before the first material is drawn, and assumes no lamp casts live
// shadows (the club bakes its shadows, see BakedShadows.tsx).

import * as THREE from 'three';

const CALL = /RE_Direct\( directLight, [^;]*;/;

/** One kind of lamp's loop: the library's own first lines, then the sum only where the light lands. */
export function leanLoop(chunk: string, kind: 'Point' | 'Spot'): string {
  const K = kind.toUpperCase(); const k = kind.toLowerCase();
  const from = chunk.indexOf(`#if ( NUM_${K}_LIGHTS > 0 ) && defined( RE_Direct )`);
  const to = chunk.indexOf('#pragma unroll_loop_end', from);
  if (from < 0 || to < 0) return chunk;
  const call = CALL.exec(chunk.slice(from, to));
  if (!call) return chunk;
  return `${chunk.slice(0, from)}#if ( NUM_${K}_LIGHTS > 0 ) && defined( RE_Direct )
	for ( int lamp = 0; lamp < NUM_${K}_LIGHTS; lamp ++ ) {
		get${kind}LightInfo( ${k}Lights[ lamp ], geometryPosition, directLight );
		if ( directLight.visible ) { ${call[0]} }
	}
${chunk.slice(to + '#pragma unroll_loop_end'.length)}`;
}

let done = false;
export function leanLights() {
  if (done) return;
  done = true;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  chunks.lights_fragment_begin = leanLoop(leanLoop(chunks.lights_fragment_begin, 'Point'), 'Spot');
}
