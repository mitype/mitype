'use client';

// Small things phones and tablets do on their own that get in the way of being
// somewhere: the screen goes dark after half a minute without a touch (a canoe
// ride is longer than that), a long press selects words or opens a menu, and
// the keyboard covers whatever you are writing in.

import { useEffect } from 'react';

type Lock = { release: () => Promise<void>; released?: boolean };
type WithLock = Navigator & { wakeLock?: { request: (kind: 'screen') => Promise<Lock> } };

/** How far the on screen keyboard reaches up over the page. */
export function keyboardHeight(inner: number, view: { height: number; offsetTop: number; scale?: number } | null | undefined): number {
  // (zoomed in, the difference is the zoom and not a keyboard)
  if (!view || (view.scale ?? 1) > 1.05) return 0;
  const h = Math.round(inner - view.height - view.offsetTop);
  // less than this is the browser's own bar sliding away
  return h > 80 ? h : 0;
}

/** `here`: the room is open. */
export function usePhoneManners(here: boolean) {
  useEffect(() => {
    if (!here) return;
    let lock: Lock | null = null;
    let asking = false;
    let gone = false;
    const hold = async () => {
      const { wakeLock } = navigator as WithLock;
      if (!wakeLock || asking || (lock && !lock.released) || document.visibilityState !== 'visible') return;
      asking = true;
      try {
        lock = await wakeLock.request('screen');
        if (gone) void lock.release().catch(() => {});
      } catch { /* low battery, or not allowed: the phone's own habit stays */ }
      asking = false;
    };
    // phones let go of it every time you leave the app, and some want a touch first
    const again = () => { void hold(); };
    void hold();
    document.addEventListener('visibilitychange', again);
    window.addEventListener('pointerup', again, { passive: true });
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('pointerup', again);
      if (lock && !lock.released) void lock.release().catch(() => {});
    };
  }, [here]);

  useEffect(() => {
    const root = document.documentElement;
    const view = window.visualViewport;
    const measure = () => root.style.setProperty('--lb-keys', `${keyboardHeight(window.innerHeight, view)}px`);
    view?.addEventListener('resize', measure);
    view?.addEventListener('scroll', measure);
    // iPhones can leave the page pushed up after the keyboard goes
    const settle = () => { window.setTimeout(() => { if (!document.activeElement?.matches('input, textarea')) window.scrollTo(0, 0); measure(); }, 120); };
    window.addEventListener('focusout', settle);
    // a long press is not a right click
    let touch = false;
    const kind = (e: PointerEvent) => { touch = e.pointerType === 'touch'; };
    const menu = (e: Event) => { if (touch && !(e.target as Element | null)?.closest?.('img.so-photo-img, a, input, textarea')) e.preventDefault(); };
    window.addEventListener('pointerdown', kind, { passive: true, capture: true });
    window.addEventListener('contextmenu', menu);
    return () => {
      view?.removeEventListener('resize', measure);
      view?.removeEventListener('scroll', measure);
      window.removeEventListener('focusout', settle);
      window.removeEventListener('pointerdown', kind, { capture: true });
      window.removeEventListener('contextmenu', menu);
      root.style.removeProperty('--lb-keys');
    };
  }, []);
}
