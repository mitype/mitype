'use client';
// Camera effects that make the room read as real and the club glow.
//
// Computers: bloom on everything bright, a touch of lens colour fringing at the edges, fine film
// grain, a little extra contrast and colour, a vignette and filmic tone
// mapping. Phones: bloom, colour, vignette and tone mapping, with SMAA to
// smooth jagged edges (cheaper than the multisampling computers use).
//
// There is no screen wide ambient occlusion: the shadows where things meet are
// baked (BakedShadows.tsx, gardenBake.ts). Side by side the extra pass could not
// be seen, and it took a quarter of every frame.

import {
  Bloom, BrightnessContrast, ChromaticAberration, EffectComposer, HueSaturation, Noise, SMAA, ToneMapping, Vignette,
} from '@react-three/postprocessing';
import { useEffect, useMemo } from 'react';
import { BlendFunction, Effect, ToneMappingMode } from 'postprocessing';
import { Vector2 } from 'three';
import type { Quality } from './Club';
import { softHair } from './hairEdges';
import { keepComposer } from './SelfieCam';

const FRINGE = new Vector2(0.0005, 0.0004);

/**
 * Keeps colours at zero or above. Boosting the saturation of very bright neon
 * can push its weakest channel below zero, and the next step cannot work with
 * that: the brightest spots would turn black.
 */
class KeepPositive extends Effect {
  constructor() {
    super('KeepPositive', 'void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = vec4(max(inputColor.rgb, vec3(0.0)), inputColor.a); }', { blendFunction: BlendFunction.SRC });
  }
}

/** `quality` is what the visit started with: changing the effects midway would mean preparing everything again. */
export function Effects({ quality }: { quality: Quality }) {
  const safe = useMemo(() => [new KeepPositive(), new KeepPositive()], []);
  useEffect(() => () => safe.forEach((e) => e.dispose()), [safe]);
  useEffect(() => softHair(quality === 'high'), [quality]);
  const bloom = <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.2} intensity={1.15} radius={0.72} />;
  const grade = (
    <>
      <HueSaturation saturation={0.08} />
      <primitive object={safe[0]} />
      <BrightnessContrast contrast={0.06} />
      <primitive object={safe[1]} />
    </>
  );
  const vignette = <Vignette offset={0.3} darkness={0.55} />;
  const tone = <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />;

  if (quality === 'high') {
    return (
      <EffectComposer ref={keepComposer} multisampling={4}>
        {bloom}
        <ChromaticAberration offset={FRINGE} radialModulation modulationOffset={0.45} />
        {grade}
        {vignette}
        {tone}
        <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.07} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer ref={keepComposer} multisampling={0}>
      {bloom}
      {grade}
      {vignette}
      {tone}
      <SMAA />
    </EffectComposer>
  );
}
