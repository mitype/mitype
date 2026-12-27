'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import Link from 'next/link';
import { toast } from '../lib/toast';
import { isReservedUsername, RESERVED_USERNAME_MESSAGE } from '../lib/reservedUsernames';
import { isAtLeast18, maxDobIso, minDobIso } from '../lib/age';

const ALL_CATEGORIES = [
  '♾️ Oddcast',
  // Creative Arts
  '🎨 Painter', '✍️ Writer', '📸 Photographer', '🎭 Actor',
  '💃 Dancer', '🎬 Filmmaker', '🖌️ Illustrator', '🗿 Sculptor',
  '📖 Poet', '🎙️ Storyteller', '✏️ Graphic Designer', '🖼️ Art Director',
  '🪶 Tattoo Artist', '🎚️ Music Producer', '🎬 Film Producer',
  '🎤 Comedian', '🎪 Entertainer', '🃏 Magician',
  // Music
  '🎵 Musician', '🎹 Pianist', '🎸 Guitarist', '🎤 Singer',
  '🥁 Drummer', '🎻 Violinist', '🎺 Brass Player', '🎧 DJ',
  '🎼 Composer', '🎷 Saxophonist',
  // Digital & Content
  '📱 Content Creator', '🎮 Gamer', '📺 YouTuber', '🤳 Influencer',
  '💻 Blogger', '🎙️ Podcaster', '📡 Streamer', '👾 Esports Player',
  '🖥️ Web Developer', '📲 App Developer', '🤖 AI Enthusiast',
  '🎙️ Motivational Speaker', '📻 Radio Personality',
  // Healthcare
  '🩺 Doctor', '👩‍⚕️ Nurse', '🦷 Dentist', '🧠 Therapist',
  '💊 Pharmacist', '🏃 Physical Therapist', '🧬 Scientist',
  '🥗 Nutritionist', '🌿 Herbalist',
  // Education
  '👩‍🏫 Teacher', '👨‍🎓 Professor', '📚 Tutor', '🏫 School Counselor',
  '🔬 Researcher', '📜 Historian',
  // Fitness & Outdoors
  '🏋️ Athlete', '🧘 Yoga Instructor', '🚴 Cyclist', '🏊 Swimmer',
  '⛷️ Skier', '🏄 Surfer', '🧗 Rock Climber', '🥊 Boxer',
  '🏇 Equestrian', '🎾 Tennis Player', '⚽ Soccer Player',
  '🏋️ Personal Trainer', '🎣 Angler', '🏕️ Camper', '🏔️ Hiker',
  // Food & Lifestyle
  '👨‍🍳 Chef', '🧁 Baker', '🍷 Sommelier', '🌿 Foodie',
  '🌱 Vegan', '☕ Barista', '🍕 Food Blogger',
  // Animals & Nature
  '🐶 Dog Walker', '🐱 Cat Lover', '🐾 Pet Trainer',
  '🌿 Gardener', '🦋 Nature Lover', '🐠 Marine Biologist',
  '🏡 Homesteader', '🌾 Farmer', '🐝 Beekeeper',
  // Enthusiasts
  '🏎️ Car Enthusiast', '🏍️ Motorcyclist', '✈️ Pilot',
  '⛵ Sailor', '🚀 Space Enthusiast', '📷 Film Photographer',
  // Professional
  '👔 Entrepreneur', '⚖️ Lawyer', '🏛️ Architect',
  '🏗️ Engineer', '📊 Finance Professional', '🎯 Marketing Creative',
  '🏠 Real Estate Agent', '👗 Fashion Designer', '💈 Stylist',
  '💇 Hair Stylist', '💅 Nail Artist', '🔧 Mechanic',
  '🔨 Contractor', '⚡ Electrician', '🚒 Firefighter',
  '👮 Law Enforcement', '🪖 Military',
  '🎫 Event Organizer', '👟 Sneaker Reseller',
  // Travel & Culture
  '✈️ Traveler', '🌍 Expat', '🗺️ Adventurer',
  '📿 Cultural Enthusiast', '🛕 Spiritual Seeker',
  // Pop Culture & Fandoms
  '🐉 Anime Fan', '🎴 Pokémon Fan', '🎬 Movie Buff', '📺 TV Show Fan',
  '🦸 Marvel Fan', '🦇 DC Fan', '⭐ Star Wars Fan', '🏰 Disney Adult',
  '🎤 K-Pop Fan', '📚 Comic Book Fan',
  // Sports Fans
  '🏈 Football Fan', '⚾ Baseball Fan', '🏀 Basketball Fan',
  '⚽ Soccer Fan', '🏒 Hockey Fan', '🥊 MMA Fan', '🏎️ Racing Fan',
  // Hobbies
  '♟️ Chess Player', '🎲 Board Gamer', '📚 Book Lover', '📖 Book Club Member',
  '🔭 Astronomer', '🎯 Collector', '🧩 Puzzle Enthusiast',
  '🪴 Plant Parent', '🧶 Knitter', '🪵 Woodworker',
  '🎴 Card Collector', '🎴 Pokémon Collector', '🧱 Lego Collector',
  '👟 Sneakerhead', '💿 Vinyl Collector', '⌚ Watch Collector',
  // Mindset & Lifestyle
  '🌐 Free Thinker', '📡 Alternative Media', '🔍 Truth Seeker',
  '🌱 Minimalist', '💡 Visionary',
  '✝️ Faith Based', '☮️ Activist', '🌍 Environmentalist',
];

export default function CreateProfilePage() {
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [zipCode, setZipCode] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  function toggleCategory(cat: string) {
    if (selectedCategories.includes(cat)) {
      setSelectedCategories(selectedCategories.filter((c) => c !== cat));
    } else if (selectedCategories.length < 5) {
      setSelectedCategories([...selectedCategories, cat]);
    } else {
      toast.info('You can select up to 5 categories.');
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      toast.error('Please enter a username.');
      return;
    }
    if (isReservedUsername(username)) {
      toast.error(RESERVED_USERNAME_MESSAGE);
      return;
    }
    if (selectedCategories.length === 0) {
      toast.error('Please select at least one category.');
      return;
    }
    if (!dateOfBirth) {
      toast.error('Please enter your date of birth.');
      return;
    }
    if (!isAtLeast18(dateOfBirth)) {
      toast.error('You must be at least 18 to use Mitype.');
      return;
    }

    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login');
      return;
    }

    // If this signup came from a shared referral link, look up the
    // referrer's user_id from the mitype_ref cookie and stamp it on
    // the new profile. Attribution is server-verified (we look up the
    // referrer by username, not by client-supplied id) and immutable
    // afterward via the profiles trigger.
    let referredById: string | null = null;
    let forgetReferral: (() => void) | null = null;
    try {
      const { readReferralCookie, clearReferralCookie } = await import('../lib/referralCookie');
      const refHandle = readReferralCookie();
      if (refHandle) {
        const { data: refRow } = await supabase
          .from('profiles')
          .select('user_id')
          .eq('username', refHandle)
          .maybeSingle();
        if (refRow?.user_id && refRow.user_id !== user.id) {
          referredById = refRow.user_id;
        }
        // Cleared once the profile is saved, so it can't re-attribute anyone
        // else. Clearing it now would lose the credit if saving fails (for
        // example because the username is taken).
        forgetReferral = clearReferralCookie;
      }
    } catch {
      // Non-fatal — profile still saves without referral attribution.
    }

    const { error } = await supabase.from('profiles').insert({
      user_id: user.id,
      username: username.trim().toLowerCase(),
      bio: bio.trim(),
      categories: selectedCategories,
      zip_code: zipCode.trim(),
      date_of_birth: dateOfBirth,
      website_url: websiteUrl.trim(),
      social_links: [],
      referred_by: referredById,
    });

    if (error) {
      if (error.code === '23505') {
        toast.error('That username is already taken. Please choose another.');
      } else {
        toast.error(error.message);
      }
      setLoading(false);
      return;
    }

    forgetReferral?.();
    router.push('/subscription');
  };

  return (
    <main style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, var(--brand-personal-bg-cream) 0%, var(--brand-personal-bg-cream-deep) 100%)',
      fontFamily: "'Helvetica Neue', Arial, sans-serif",
      padding: '60px 24px',
    }}>
      <div style={{ maxWidth: 600, margin: '0 auto' }}>

        {/* Logo */}
        <Link href="/" style={{ textDecoration: 'none' }}>
          <div style={{
            fontSize: 28,
            fontWeight: 900,
            color: 'var(--brand-personal)',
            letterSpacing: '-1px',
            marginBottom: 40,
          }}>
            mitype
          </div>
        </Link>

        <h1 style={{
          fontSize: 36,
          fontWeight: 800,
          color: 'var(--brand-text-primary)',
          marginBottom: 8,
          letterSpacing: '-1px',
        }}>
          Set up your profile
        </h1>
        <p style={{
          color: 'var(--brand-personal-text-light)',
          fontSize: 16,
          marginBottom: 40,
        }}>
          Tell the world who you are and what you&apos;re passionate about.
        </p>

        <form onSubmit={handleSubmit}>

          {/* Username */}
          <div style={{ marginBottom: 24 }}>
            <label style={{
              display: 'block',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--brand-personal-text-head)',
              marginBottom: 8,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              Username *
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{
                position: 'absolute',
                left: 16,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--brand-personal)',
                fontWeight: 700,
                fontSize: 16,
              }}>@</span>
              <input
                type="text"
                placeholder="yourcreativename"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                required
                maxLength={30}
                style={{
                  width: '100%',
                  padding: '13px 16px 13px 32px',
                  borderRadius: 12,
                  border: '1px solid rgba(200,149,108,0.25)',
                  background: 'white',
                  fontSize: 16,
                  color: 'var(--brand-text-primary)',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 12, marginTop: 6 }}>
              Letters, numbers and underscores only
            </p>
          </div>

          {/* Bio */}
          <div style={{ marginBottom: 24 }}>
            <label style={{
              display: 'block',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--brand-personal-text-head)',
              marginBottom: 8,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              Bio
            </label>
            <textarea
              placeholder="Tell people about yourself, your work, and what you're looking for..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={500}
              rows={4}
              style={{
                width: '100%',
                padding: '13px 16px',
                borderRadius: 12,
                border: '1px solid rgba(200,149,108,0.25)',
                background: 'white',
                fontSize: 16,
                color: 'var(--brand-text-primary)',
                outline: 'none',
                boxSizing: 'border-box',
                resize: 'vertical',
                fontFamily: "'Helvetica Neue', Arial, sans-serif",
              }}
            />
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 12, marginTop: 6, textAlign: 'right' }}>
              {bio.length}/500
            </p>
          </div>

          {/* Categories */}
          <div style={{ marginBottom: 24 }}>
            <label style={{
              display: 'block',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--brand-personal-text-head)',
              marginBottom: 4,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              Your Categories * (pick up to 5)
            </label>
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 13, marginBottom: 16 }}>
              {selectedCategories.length}/5 selected
            </p>
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
            }}>
              {ALL_CATEGORIES.map((cat) => {
                const isSelected = selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 100,
                      border: isSelected
                        ? '1.5px solid var(--brand-personal)'
                        : '1px solid rgba(200,149,108,0.2)',
                      background: isSelected ? 'rgba(200,149,108,0.15)' : 'white',
                      color: isSelected ? 'var(--brand-personal)' : 'var(--brand-personal-text-head)',
                      fontSize: 13,
                      fontWeight: isSelected ? 700 : 400,
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date of Birth */}
          <div style={{ marginBottom: 24 }}>
            <label style={{
              display: 'block',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--brand-personal-text-head)',
              marginBottom: 8,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              Date of Birth *
            </label>
            <input
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              required
              min={minDobIso()}
              max={maxDobIso()}
              style={{
                width: '100%',
                padding: '13px 16px',
                borderRadius: 12,
                border: '1px solid rgba(200,149,108,0.25)',
                background: 'white',
                fontSize: 16,
                color: 'var(--brand-text-primary)',
                outline: 'none',
                boxSizing: 'border-box',
                fontFamily: 'inherit',
              }}
            />
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 12, marginTop: 6 }}>
              You must be 18+ to join Mitype.
            </p>
          </div>

          {/* ZIP Code */}
          <div style={{ marginBottom: 24 }}>
            <label style={{
              display: 'block',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--brand-personal-text-head)',
              marginBottom: 8,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              ZIP Code
            </label>
            <input
              type="text"
              placeholder="e.g. 90210"
              value={zipCode}
              onChange={(e) => setZipCode(e.target.value)}
              maxLength={10}
              style={{
                width: '100%',
                padding: '13px 16px',
                borderRadius: 12,
                border: '1px solid rgba(200,149,108,0.25)',
                background: 'white',
                fontSize: 16,
                color: 'var(--brand-text-primary)',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 12, marginTop: 6 }}>
              Used for local discovery. Never shown publicly.
            </p>
          </div>

          {/* Website */}
          <div style={{ marginBottom: 40 }}>
            <label style={{
              display: 'block',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--brand-personal-text-head)',
              marginBottom: 8,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              Website or Portfolio
            </label>
            <input
              type="url"
              placeholder="https://yourwebsite.com"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              style={{
                width: '100%',
                padding: '13px 16px',
                borderRadius: 12,
                border: '1px solid rgba(200,149,108,0.25)',
                background: 'white',
                fontSize: 16,
                color: 'var(--brand-text-primary)',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '16px',
              background: loading ? 'var(--brand-personal-disabled)' : 'var(--brand-personal)',
              color: 'white',
              border: 'none',
              borderRadius: 100,
              fontSize: 17,
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
              boxShadow: '0 8px 24px rgba(200,149,108,0.3)',
            }}
          >
            {loading ? 'Saving...' : 'Save Profile & Continue →'}
          </button>

        </form>
      </div>
    </main>
  );
}