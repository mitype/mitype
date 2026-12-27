'use client';

// Loaded with the page itself, before any 3D code: keep it small.

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { drewBefore, isConsole, rememberDrew } from './drew';

type Can = 'yes' | 'old' | 'no';
function canDraw(): Can {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      const old = document.createElement('canvas').getContext('webgl');
      old?.getExtension('WEBGL_lose_context')?.loseContext();
      return old ? 'old' : 'no';
    }
    // the room is painted in this kind of picture before it reaches the screen
    const ok = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (ok) rememberDrew();
    return ok ? 'yes' : 'old';
  } catch { return 'no'; }
}

/** What would help, for the kind of device this is. */
function advice(can: Can): string {
  // it could a moment ago, or nothing 3D works at all: the browser has shut it off
  if (can === 'no' && drewBefore()) return 'The graphics stopped while the club was opening. Press the refresh button of your browser to come back in. If that does not help, close the browser completely and open it again.';
  const n = navigator.userAgent;
  if (isConsole(n)) return can === 'no' ? 'The browser has turned 3D off for now. Close it completely, open it again, then come back to Seven Oaks.' : 'The browser on this console or TV cannot show the 3D club. Open Seven Oaks on your phone or computer. The rest of Mitype works here.';
  if (/iphone|ipad|android|mobile/i.test(n) || window.matchMedia('(pointer: coarse)').matches) return 'This phone or tablet cannot show the 3D club. Update it and its browser, then try again.';
  return 'This browser cannot show the 3D club. Turn on graphics acceleration in your browser settings, restart the browser, then try again.';
}

/** Shows Seven Oaks only where it can be drawn, and says what to do where it cannot. Mount on the client only. */
export function Drawable({ children }: { children: ReactNode }) {
  const [can] = useState(canDraw);
  const [help] = useState(() => (can === 'yes' ? '' : advice(can)));
  if (can === 'yes') return children;
  return (
    <div className="lb-center lb-cannot">
      <p>{help}</p>
      <Link href="/dashboard">Back to Mitype</Link>
      {/* so a photo of the screen tells us which of these it was */}
      <small>{can === 'old' ? 'Code 1' : drewBefore() ? 'Code 3' : 'Code 2'}</small>
    </div>
  );
}
