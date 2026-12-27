'use client';

// Loaded with the page itself, before any 3D code: keep it small.

import { useState, type ReactNode } from 'react';
import Link from 'next/link';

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

/** What would help, for the kind of device this is. */
function advice(): string {
  const n = navigator.userAgent;
  if (/xbox|playstation|nintendo|smart-?tv|smarttv|tizen|web0s|webos|bravia|\baft/i.test(n)) return 'The browser on this console or TV cannot show the 3D club. Open Seven Oaks on your phone or computer. The rest of Mitype works here.';
  if (/iphone|ipad|android|mobile/i.test(n) || window.matchMedia('(pointer: coarse)').matches) return 'This phone or tablet cannot show the 3D club. Update it and its browser, then try again.';
  return 'This browser cannot show the 3D club. Turn on graphics acceleration in your browser settings, restart the browser, then try again.';
}

/** Shows Seven Oaks only where it can be drawn, and says what to do where it cannot. Mount on the client only. */
export function Drawable({ children }: { children: ReactNode }) {
  const [able] = useState(canDraw);
  const [help] = useState(() => (able ? '' : advice()));
  if (able) return children;
  return (
    <div className="lb-center lb-cannot">
      <p>{help}</p>
      <Link href="/dashboard">Back to Mitype</Link>
    </div>
  );
}
