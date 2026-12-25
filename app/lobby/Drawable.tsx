'use client';

// Loaded with the page itself, before any 3D code: keep it small.

import { useState, type ReactNode } from 'react';

function canDraw(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    // the room is painted in this kind of picture before it reaches the screen
    const ok = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch { return false; }
}

/** Shows Seven Oaks only where it can be drawn, and says what to do where it cannot. Mount on the client only. */
export function Drawable({ children }: { children: ReactNode }) {
  const [able] = useState(canDraw);
  if (able) return children;
  return <div className="lb-center">This device or browser cannot show Seven Oaks. Update your phone and its browser, then try again.</div>;
}
