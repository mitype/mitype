'use client';
// The look studio: pick your character and the colours of your clothes and
// hair. Opens the first time you come into the lobby, and any time from the
// "My look" button. The camera turns to face you, so every change shows on
// your own character as you make it; drag to turn around yourself.
//
// Saved on your account (auth user metadata), so it follows you everywhere.

import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { CHARACTERS } from './lobbyMath';
import {
  CHARACTER_PARTS, LOOK_SLOTS, cleanLook, slotLabel, swatchesFor,
  type CharacterName, type Look, type LookSlot,
} from './avatarLook';
import { PERKS, TONE_PERK, type PerkId, type TagTone } from './clubPerks';

const TAG_CHOICES: Array<{ tone: TagTone | undefined; name: string; colour: string }> = [
  { tone: undefined, name: 'Classic', colour: '#38d6ff' },
  { tone: 'gold', name: 'Gold', colour: '#ffc94d' },
  { tone: 'green', name: 'Emerald', colour: '#3dff9b' },
];
const needFor = (id: PerkId) => PERKS.find((p) => p.id === id)?.need ?? '';

/** Saves the look on the member's account. Resolves to an error message, or null when saved. */
export async function saveLook(look: Look): Promise<string | null> {
  const clean = cleanLook(look);
  if (!clean) return 'That look could not be saved.';
  try {
    const { data } = await supabase.auth.getUser();
    const meta = (data.user?.user_metadata ?? {}) as Record<string, unknown>;
    const { error } = await supabase.auth.updateUser({ data: { ...meta, lobby_look: clean } });
    if (error) return 'Your look could not be saved. Check your connection and try again.';
    return null;
  } catch {
    return 'Your look could not be saved. Check your connection and try again.';
  }
}

interface Props {
  look: Look;
  /** True the first time: there is no previous look to go back to. */
  first: boolean;
  /** Called on every change, so your character updates as you choose. */
  onChange: (look: Look) => void;
  onSaved: (look: Look) => void;
  onCancel: () => void;
  /** Perks this member has earned in Seven Oaks. */
  perks: ReadonlySet<PerkId>;
}

export function LookStudio({ look, first, onChange, onSaved, onCancel, perks }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const index = Math.max(0, CHARACTERS.indexOf(look.c));
  const parts = CHARACTER_PARTS[look.c];
  const slots = LOOK_SLOTS.filter((s) => parts[s]);

  const pickCharacter = (step: number) => {
    const next = CHARACTERS[(index + step + CHARACTERS.length) % CHARACTERS.length] as CharacterName;
    // Keep colours the new character can wear.
    const kept: Look = { c: next, ...(look.tag ? { tag: look.tag } : {}), ...(look.drink ? { drink: look.drink } : {}) };
    for (const s of LOOK_SLOTS) if (look[s] && CHARACTER_PARTS[next][s]) kept[s] = look[s];
    onChange(kept);
  };

  const pickColour = (slot: LookSlot, hex: string | undefined) => {
    const next: Look = { ...look };
    if (hex) next[slot] = hex;
    else delete next[slot];
    onChange(next);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    const problem = await saveLook(look);
    setSaving(false);
    if (problem) setError(problem);
    else onSaved(look);
  };

  return (
    <div className="lk-studio" role="dialog" aria-label="Your look">
      <div className="lk-head">
        <div className="lk-title">{first ? 'Create your look' : 'Your look'}</div>
        <div className="lk-hint">This is you in Seven Oaks. Drag to turn around.</div>
      </div>

      <div className="lk-pick">
        <button type="button" className="lk-arrow" onClick={() => pickCharacter(-1)} aria-label="Previous character">‹</button>
        <span className="lk-count">Character {index + 1} of {CHARACTERS.length}</span>
        <button type="button" className="lk-arrow" onClick={() => pickCharacter(1)} aria-label="Next character">›</button>
      </div>

      <div className="lk-rows">
        {slots.length === 0 && <div className="lk-fixed">This character&apos;s colours are set.</div>}
        {slots.map((slot) => (
          <div key={slot} className="lk-row">
            <span className="lk-label">{slotLabel(look.c, slot)}</span>
            <div className="lk-swatches" role="radiogroup" aria-label={`${slotLabel(look.c, slot)} colour`}>
              <button
                type="button"
                className="lk-swatch lk-original"
                role="radio"
                aria-checked={!look[slot]}
                aria-label="Original"
                title="Original"
                onClick={() => pickColour(slot, undefined)}
              />
              {swatchesFor(slot, perks.has('neon')).map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  className="lk-swatch"
                  role="radio"
                  aria-checked={look[slot] === sw.hex}
                  aria-label={sw.name}
                  title={sw.name}
                  style={{ background: sw.hex }}
                  onClick={() => pickColour(slot, sw.hex)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="lk-rows lk-perks">
        <div className="lk-row">
          <span className="lk-label">Name tag</span>
          <div className="lk-swatches" role="radiogroup" aria-label="Name tag colour">
            {TAG_CHOICES.map((t) => {
              const locked = !!t.tone && !perks.has(TONE_PERK[t.tone]);
              return (
                <button
                  key={t.name}
                  type="button"
                  className={`lk-tagchip${locked ? ' lk-locked' : ''}`}
                  role="radio"
                  aria-checked={look.tag === t.tone}
                  aria-disabled={locked}
                  title={locked && t.tone ? `Earn it: ${needFor(TONE_PERK[t.tone])}` : t.name}
                  style={{ borderColor: t.colour, color: t.colour }}
                  onClick={() => {
                    if (locked) return;
                    const next: Look = { ...look };
                    if (t.tone) next.tag = t.tone; else delete next.tag;
                    onChange(next);
                  }}
                >
                  {locked ? `${t.name} (locked)` : t.name}
                </button>
              );
            })}
          </div>
        </div>
        <div className="lk-row">
          <span className="lk-label">Drink</span>
          <div className="lk-swatches" role="radiogroup" aria-label="Your drink">
            <button type="button" className="lk-tagchip" role="radio" aria-checked={!look.drink} onClick={() => { const next: Look = { ...look }; delete next.drink; onChange(next); }}>
              Coffee
            </button>
            <button
              type="button"
              className={`lk-tagchip lk-gold${perks.has('drink') ? '' : ' lk-locked'}`}
              role="radio"
              aria-checked={look.drink === 'oaks'}
              aria-disabled={!perks.has('drink')}
              title={perks.has('drink') ? 'The Seven Oaks Old Fashioned' : `Earn it: ${needFor('drink')}`}
              onClick={() => { if (perks.has('drink')) onChange({ ...look, drink: 'oaks' }); }}
            >
              {perks.has('drink') ? 'Seven Oaks Old Fashioned' : 'Old Fashioned (locked)'}
            </button>
          </div>
        </div>
        {!perks.has('neon') && <div className="lk-fixed">Neon colours unlock when you {needFor('neon').toLowerCase()}.</div>}
      </div>

      {error && <div className="lk-error" role="alert">{error}</div>}

      <div className="lk-actions">
        {!first && (
          <button type="button" className="lk-btn" onClick={onCancel} disabled={saving}>Cancel</button>
        )}
        <button type="button" className="lk-btn lk-save" onClick={() => void save()} disabled={saving}>
          {saving ? 'Saving' : first ? 'Save and enter' : 'Save look'}
        </button>
      </div>
      {first && <div className="lk-note">You can change your look any time with My look.</div>}
    </div>
  );
}
