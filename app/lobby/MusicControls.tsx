'use client';
// The music button and its panel: sound on or off, mute, volume, skip, and
// what is playing. Music starts on the first tap or key press (a browser
// rule), and the settings are remembered on this device.

import { useEffect, useRef, useState } from 'react';
import { LobbyMusic, music, readMusicPrefs, saveMusicPrefs, type MusicPrefs } from './lobbyAudio';
import type { Track } from '../lib/musicLibrary';
import { onUserGesture } from './audioUnlock';

export function MusicControls() {
  const [prefs, setPrefs] = useState<MusicPrefs>(readMusicPrefs);
  const [open, setOpen] = useState(false);
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const player = useRef<LobbyMusic | null>(null);

  // One player for as long as the lobby is open.
  useEffect(() => {
    const p = new LobbyMusic(readMusicPrefs());
    p.onTrack = (t) => { setTrack(t); setPlaying(true); };
    player.current = p;
    music.player = p;
    // Start on a tap or key press anywhere (browsers need one; on phones the
    // tap counts when the finger lifts). Every tap tries again until it plays.
    const stopListening = onUserGesture(() => p.start());
    // (an app opened from the Home Screen does not always send the first of these when you come back)
    const onVisibility = () => p.setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onVisibility);
    window.addEventListener('focus', onVisibility);
    if (process.env.NODE_ENV !== 'production') Object.assign(window, { __music: p });
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onVisibility);
      window.removeEventListener('focus', onVisibility);
      stopListening();
      if (music.player === p) music.player = null;
      p.dispose();
      player.current = null;
    };
  }, []);

  const update = (next: MusicPrefs) => {
    setPrefs(next);
    saveMusicPrefs(next);
    player.current?.setPrefs(next);
    if (!next.on) setPlaying(false);
  };

  const label = !prefs.on ? 'Music off' : prefs.muted ? 'Muted' : 'Music';

  return (
    <>
      <button
        type="button"
        className="lb-chip lb-music-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Music settings"
      >
        <span className={`lb-eq${playing && prefs.on && !prefs.muted ? ' lb-eq-on' : ''}`} aria-hidden="true">
          <i /><i /><i />
        </span>
        {label}
      </button>

      {open && (
        <div className="lb-music" role="dialog" aria-label="Music">
          <div className="lb-music-now">
            {prefs.on && track ? (
              <>
                <span className="lb-music-title">{track.title}</span>
                <span className="lb-music-artist">{track.artist}</span>
              </>
            ) : (
              <span className="lb-music-artist">{prefs.on ? 'Tap anywhere to start the music' : 'Music is off'}</span>
            )}
          </div>

          <div className="lb-music-row">
            <button type="button" className="lb-move" onClick={() => update({ ...prefs, on: !prefs.on })}>
              {prefs.on ? 'Turn off' : 'Turn on'}
            </button>
            <button
              type="button"
              className="lb-move"
              onClick={() => update({ ...prefs, muted: !prefs.muted })}
              aria-pressed={prefs.muted}
              disabled={!prefs.on}
            >
              {prefs.muted ? 'Unmute' : 'Mute'}
            </button>
            <button type="button" className="lb-move" onClick={() => player.current?.next()} disabled={!prefs.on}>
              Next
            </button>
          </div>

          <label className="lb-music-volume">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(prefs.volume * 100)}
              onChange={(e) => update({ ...prefs, volume: Number(e.target.value) / 100, muted: false })}
              disabled={!prefs.on}
              aria-label="Music volume"
            />
          </label>
          <div className="lb-music-note">House music by artists on Pixabay.</div>
        </div>
      )}
    </>
  );
}
