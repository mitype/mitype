'use client';
// What you see while taking a canoe selfie: a story shaped viewfinder, the
// countdown, and then the photo with a button to save it.

import { useEffect, useMemo, useState } from 'react';
import { PHOTO, windowOn, type Selfie } from './selfie';

const MARK = '/seven-oaks/mark.svg';
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

function loadMark(): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const i = new Image();
    i.onload = () => done(i);
    i.onerror = () => done(null);
    i.src = MARK;
  });
}

/** Adds a small Seven Oaks line at the foot of the photo, and turns it into a picture file. */
export async function finishPhoto(photo: HTMLCanvasElement, when: Date): Promise<File | null> {
  const ctx = photo.getContext('2d');
  if (ctx) {
    const { w, h } = PHOTO;
    const g = ctx.createLinearGradient(0, h - 330, 0, h);
    g.addColorStop(0, 'rgba(4, 8, 18, 0)');
    g.addColorStop(1, 'rgba(4, 8, 18, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, h - 330, w, 330);
    const mark = await loadMark();
    const y = h - 128;
    if (mark) ctx.drawImage(mark, 64, y - 44, 88, 88);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff4df';
    ctx.font = `600 42px ${FONT}`;
    ctx.fillText('Seven Oaks Garden', mark ? 176 : 64, y - 4);
    ctx.fillStyle = 'rgba(255, 244, 223, 0.78)';
    ctx.font = `400 30px ${FONT}`;
    ctx.fillText(when.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }), mark ? 176 : 64, y + 38);
    ctx.textAlign = 'right';
    ctx.fillText('Mitype', w - 64, y + 38);
    ctx.textAlign = 'left';
  }
  const blob = await new Promise<Blob | null>((done) => photo.toBlob(done, 'image/jpeg', 0.93));
  return blob ? new File([blob], 'Seven-Oaks-selfie.jpg', { type: 'image/jpeg' }) : null;
}

/** Phones offer "Save Image" from their own share sheet; everywhere else it goes to Downloads. */
async function save(file: File, url: string, touch: boolean): Promise<void> {
  if (touch && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) {
      // closing the sheet is an answer, not a problem
      if ((e as Error)?.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

interface Props {
  shot: Selfie;
  /** You hold the camera. */
  mine: boolean;
  holderName: string;
  touch: boolean;
  photo: File | null;
  failed: boolean;
  onSnap: () => void;
  onRetake: () => void;
  onClose: () => void;
}

export function SelfieHud({ shot, mine, holderName, touch, photo, failed, onSnap, onRetake, onClose }: Props) {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [now, setNow] = useState(() => 0);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const onSize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onSize);
    return () => window.removeEventListener('resize', onSize);
  }, []);
  useEffect(() => {
    if (!shot.at) return;
    const t = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(t);
  }, [shot.at]);
  const url = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  if (photo && url) {
    return (
      <div className="so-photo" role="dialog" aria-label="Your canoe selfie">
        <img className="so-photo-img" src={url} alt="Your selfie in the canoe, with the glowing forest behind you" />
        <div className="so-photo-row">
          <button type="button" className="lb-action lb-action-game" onClick={() => { void save(photo, url, touch).then(() => setSaved(true)); }}>{saved ? 'Download again' : 'Download'}</button>
          {mine && <button type="button" className="lb-action" onClick={() => { setSaved(false); onRetake(); }}>Retake</button>}
          <button type="button" className="lb-action" onClick={onClose}>Done</button>
        </div>
      </div>
    );
  }
  const win = windowOn(size.w, size.h);
  const left = shot.at && now ? Math.ceil((shot.at - now) / 1000) : 0;
  const flash = !!shot.at && now > 0 && now >= shot.at - 60;
  return (
    <div className="so-selfie" role="dialog" aria-label="Canoe selfie">
      <div className="so-selfie-window" style={{ width: win.w, height: win.h }}>
        {left > 0 && left <= 3 && <span key={left} className="so-selfie-count" aria-live="assertive">{left}</span>}
        {flash && <span className="so-selfie-flash" aria-hidden="true" />}
        <div className="so-selfie-words">
          {flash && <span className="so-selfie-say so-selfie-wait">One moment</span>}
          {failed && <span className="so-selfie-say">That one did not come out. Try again.</span>}
          {!mine && !shot.at && <span className="so-selfie-say">{holderName} is taking a selfie with you. Smile!</span>}
        </div>
        <div className="so-selfie-foot">
          {!shot.at && (
            <div className="so-selfie-row">
              <button type="button" className="lb-action" onClick={onClose}>{mine ? 'Cancel' : 'Not now'}</button>
              {mine && <button type="button" className="so-shutter" onClick={onSnap} aria-label="Take the picture"><i /></button>}
              {mine && <span className="so-selfie-gap" aria-hidden="true" />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
