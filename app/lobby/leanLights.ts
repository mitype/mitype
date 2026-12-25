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
const start = (K: string) => `#if ( NUM_${K}_LIGHTS > 0 ) && defined( RE_Direct )`;

/** All the lamps in one loop: which kind is it, does it reach, and only then the sum (which is then in the program once, not three times). */
export function leanLoop(chunk: string): string {
  const from = chunk.indexOf(start('POINT'));
  const spot = chunk.indexOf(start('SPOT'));
  const dir = chunk.indexOf(start('DIR'));
  const to = chunk.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  const call = CALL.exec(chunk);
  if (!call || !(from > 0 && spot > from && dir > spot && to > dir)) return chunk;
  // (the library's own sun light sits between the two, untouched)
  const sun = chunk.indexOf(start('SUN'));
  const between = sun > spot && sun < dir ? chunk.slice(sun, dir) : '';
  return `${chunk.slice(0, from)}#if ( NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS + NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	for ( int lamp = 0; lamp < NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS + NUM_DIR_LIGHTS; lamp ++ ) {
		directLight.visible = false;
		#if NUM_POINT_LIGHTS > 0
			if ( lamp < NUM_POINT_LIGHTS ) getPointLightInfo( pointLights[ lamp ], geometryPosition, directLight );
		#endif
		#if NUM_SPOT_LIGHTS > 0
			if ( lamp >= NUM_POINT_LIGHTS && lamp < NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS ) getSpotLightInfo( spotLights[ lamp - NUM_POINT_LIGHTS ], geometryPosition, directLight );
		#endif
		#if NUM_DIR_LIGHTS > 0
			if ( lamp >= NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS ) {
				getDirectionalLightInfo( directionalLights[ lamp - NUM_POINT_LIGHTS - NUM_SPOT_LIGHTS ], directLight );
				directLight.visible = dot( directLight.color, vec3( 1.0 ) ) > 0.0;
			}
		#endif
		if ( directLight.visible ) { ${call[0]} }
	}
#endif
${between}${chunk.slice(to)}`;
}

let done = false;
export function leanLights() {
  if (done) return;
  done = true;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  chunks.lights_fragment_begin = leanLoop(chunks.lights_fragment_begin);
}
