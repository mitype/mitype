'use client';

// Phones take the 3D picture away from pages when they need the memory: an
// iPhone or an Android does it when you spend a while in another app. The
// library can start again, but everything that was painted once (shadows,
// light, reflections) is gone, and the member would come back to a black room.
// So Seven Oaks opens afresh, by itself, the moment they are back.

import { useEffect, useState } from 'react';
import { useThree } from '@react-three/fiber';

const LAST_KEY = 'seven_oaks_reopened';
/** Not twice in this long: a phone that keeps losing the picture gets a button, not a loop. */
export const AGAIN_MS = 90_000;

/** May it open again by itself? `last`: when it last did (0 if never). */
export function mayReopen(last: number, now: number): boolean {
  return !(last > 0) || now - last > AGAIN_MS || now < last;
}

function reopenedAt(): number {
  try { return Number(window.sessionStorage.getItem(LAST_KEY)) || 0; } catch { return 0; }
}
function reopen() {
  try { window.sessionStorage.setItem(LAST_KEY, String(Date.now())); } catch { /* ignore */ }
  window.location.reload();
}

/** Inside the canvas: tells when the device takes the picture away. */
export function PictureWatch({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    // (leaving the page also ends the picture, but by then nobody listens)
    canvas.addEventListener('webglcontextlost', onLost);
    return () => canvas.removeEventListener('webglcontextlost', onLost);
  }, [gl, onLost]);
  return null;
}

/** Over the room once the picture is gone. */
export function PictureLost() {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      if (mayReopen(reopenedAt(), Date.now())) reopen();
      else setAsking(true);
    };
    const t = window.setTimeout(look, 600);
    document.addEventListener('visibilitychange', look);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', look); };
  }, []);
  return (
    <div className="lb-loading lb-loading-logo lb-lost" role="status">
      <img src="/seven-oaks/seal-neon.svg" alt="Seven Oaks Social Club" width={200} height={200} />
      <span className="lb-chip">{asking ? 'Your device paused the room' : 'Opening the room again'}</span>
      {asking && <button type="button" className="lb-chip lb-chip-btn" onClick={reopen}>Come back in</button>}
    </div>
  );
}
