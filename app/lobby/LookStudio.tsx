'use client';
// The look studio: pick your character and the colours of your clothes and
// hair. Opens the first time you come into the lobby, and any time from the
// "My look" button. The camera turns to face you, so every change shows on
// your own character as you make it; drag to turn around yourself.
//
// Saved on your account (auth user metadata), so it follows you everywhere.

import { useState } from 'react';

type Tab = 'body' | 'clothes' | 'gear' | 'tag';
const TABS: ReadonlyArray<{ id: Tab; name: string }> = [
  { id: 'body', name: 'Skin & hair' },
  { id: 'clothes', name: 'Clothes' },
  { id: 'gear', name: 'Accessories' },
  { id: 'tag', name: 'Name tag' },
];
type Choice = 'style' | 'hat' | 'glasses' | 'neck';
import { supabase } from '../lib/supabaseClient';
import { CHARACTERS } from './lobbyMath';
import {
  CHARACTER_PARTS, COVERED_HEADS, GLASSES, HATS, LOOK_SLOTS, NECKWEAR, cleanLook, slotLabel, styleFitsHat, stylesFor, swatchesFor, wornStyle,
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
  const [tab, setTab] = useState<Tab>('body');
  const index = Math.max(0, CHARACTERS.indexOf(look.c));
  const parts = CHARACTER_PARTS[look.c];
  const worn = wornStyle(look);
  const hasHairColour = !!parts.hair || (!!worn && worn !== 'bald');
  const slotsFor = (wanted: readonly LookSlot[]) =>
    wanted.filter((s) => (s === 'hair' ? hasHairColour : parts[s]));

  const pickCharacter = (step: number) => {
    const next = CHARACTERS[(index + step + CHARACTERS.length) % CHARACTERS.length] as CharacterName;
    // Keep colours the new character can wear.
    const kept: Look = { c: next, ...(look.tag ? { tag: look.tag } : {}), ...(look.drink ? { drink: look.drink } : {}) };
    for (const s of LOOK_SLOTS) if (look[s] && (CHARACTER_PARTS[next][s] || (s === 'hair' && ((look.style && look.style !== 'bald') || COVERED_HEADS.has(next))))) kept[s] = look[s];
    for (const k of ['style', 'hat', 'glasses', 'neck', 'accent'] as const) if (look[k] && !(k === 'style' && !stylesFor(next).some((s) => s.id === look.style))) (kept as unknown as Record<string, unknown>)[k] = look[k];
    onChange(kept);
  };

  const pickColour = (slot: LookSlot, hex: string | undefined) => {
    const next: Look = { ...look };
    if (hex) next[slot] = hex;
    else delete next[slot];
    onChange(next);
  };

  /** Picks a hair style, hat, glasses or neckwear (or none). Big hair styles and hats do not go together. */
  const pickChoice = (key: Choice, id: string | undefined) => {
    const next: Look = { ...look };
    if (id) (next as unknown as Record<string, unknown>)[key] = id;
    else delete next[key];
    if (key === 'style' && id && !styleFitsHat(id as Look['style'])) delete next.hat;
    if (key === 'hat' && id && !styleFitsHat(next.style)) delete next.style;
    if (key === 'style' && id === 'bald') delete next.hair;
    onChange(next);
  };

  const colourRows = (wanted: readonly LookSlot[]) =>
    slotsFor(wanted).map((slot) => (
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
    ));

  const chipRow = (label: string, key: Choice, list: ReadonlyArray<{ id: string; name: string }>, none = 'None') => (
    <div className="lk-row" key={key}>
      <span className="lk-label">{label}</span>
      <div className="lk-swatches" role="radiogroup" aria-label={label}>
        <button type="button" className="lk-chip" role="radio" aria-checked={!look[key]} onClick={() => pickChoice(key, undefined)}>{none}</button>
        {list.map((o) => (
          <button key={o.id} type="button" className="lk-chip" role="radio" aria-checked={look[key] === o.id} onClick={() => pickChoice(key, o.id)}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );

  const accentCanChange = !!look.hat || !!look.neck;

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

      <div className="lk-tabs" role="tablist" aria-label="What to change">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" className="lk-tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.name}
          </button>
        ))}
      </div>

      {tab === 'body' && (
        <div className="lk-rows">
          {parts.skin ? colourRows(['skin']) : <div className="lk-fixed">This character&apos;s skin tone is set.</div>}
          {chipRow('Style', 'style', stylesFor(look.c), 'My own')}
          {colourRows(['hair'])}
        </div>
      )}

      {tab === 'clothes' && (
        <div className="lk-rows">
          {slotsFor(['top', 'bottom', 'shoes']).length === 0 && <div className="lk-fixed">This character&apos;s clothes are set. Try accessories.</div>}
          {colourRows(['top', 'bottom', 'shoes'])}
        </div>
      )}

      {tab === 'gear' && (
        <div className="lk-rows">
          {chipRow('Hat', 'hat', HATS)}
          {chipRow('Glasses', 'glasses', GLASSES)}
          {chipRow('Neck', 'neck', NECKWEAR)}
          {accentCanChange && (
            <div className="lk-row">
              <span className="lk-label">Colour</span>
              <div className="lk-swatches" role="radiogroup" aria-label="Accessory colour">
                <button type="button" className="lk-swatch lk-original" role="radio" aria-checked={!look.accent} aria-label="Original" title="Original"
                  onClick={() => { const n = { ...look }; delete n.accent; onChange(n); }} />
                {swatchesFor('top', perks.has('neon')).map((sw) => (
                  <button key={sw.hex} type="button" className="lk-swatch" role="radio" aria-checked={look.accent === sw.hex} aria-label={sw.name} title={sw.name}
                    style={{ background: sw.hex }} onClick={() => onChange({ ...look, accent: sw.hex })} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'tag' && (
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
          {!perks.has('neon') && <div className="lk-fixed">Neon colours unlock when you {needFor('neon').toLowerCase()}.</div>}
          <div className="lk-fixed">Order drinks from Bunny at the bar.</div>
        </div>
      )}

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
