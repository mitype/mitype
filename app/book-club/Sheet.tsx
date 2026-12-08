'use client';
// A bottom sheet used by every Book Club panel. Handles the dimmed backdrop,
// the Escape key, moving focus into the panel and back, and keeping its
// content on screen while it slides closed.

import { useEffect, useRef, useState } from 'react';

export function Sheet({ open, onClose, label, children }: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<React.ReactNode>(children);
  if (open && held !== children) setHeld(children);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  return (
    <>
      <div className={`bc-scrim${open ? ' on' : ''}`} onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        className={`bc-sheet${open ? ' on' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        inert={!open}
        data-no-swipe-back="true"
      >
        {open ? children : held}
      </div>
    </>
  );
}
