'use client';
import { hasActiveAccess } from '../lib/access';
import { useState, useEffect } from 'react';
import { FeatureInfoButton } from '../components/FeatureInfoButton';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import Link from 'next/link';
import { Coachmark } from '../components/Coachmark';
import { BackButton } from '../components/BackButton';
import { SiteNav } from '../components/SiteNav';
import { PhotoManager } from '../components/PhotoManager';
import { BannerPicker } from '../components/BannerPicker';
import { deleteUploadedBanner } from '../lib/banners';
import { PetEditor } from '../components/PetEditor';
import { BusinessRecommendationsEditor } from '../components/BusinessRecommendationsEditor';
import { FeatureTutorial } from '../components/FeatureTutorial';
import { toast } from '../lib/toast';
import { dateToDay } from '../lib/dates';
import { isReservedUsername, RESERVED_USERNAME_MESSAGE } from '../lib/reservedUsernames';
import { liquidGlass } from '../lib/liquidGlass';
import { isAtLeast18, maxDobIso, minDobIso } from '../lib/age';
import { normalizePhotos, type ProfilePhoto } from '../lib/photos';
import {
  PROFILE_PROMPTS,
  MAX_PROMPTS,
  MAX_ANSWER_LENGTH,
  normalizePrompts,
  type ProfilePrompt,
} from '../lib/profilePrompts';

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

const PORTFOLIO_TYPES = [
  { value: 'music',     label: '🎵 Music',       placeholder: 'SoundCloud, Spotify, Apple Music...' },
  { value: 'video',     label: '🎬 Video',        placeholder: 'YouTube, Vimeo, TikTok...' },
  { value: 'photo',     label: '📸 Photography',  placeholder: 'Instagram, Flickr, 500px...' },
  { value: 'writing',   label: '✍️ Writing',      placeholder: 'Blog, Medium, Substack...' },
  { value: 'art',       label: '🎨 Art',          placeholder: 'Behance, DeviantArt, ArtStation...' },
  { value: 'gaming',    label: '🎮 Gaming',       placeholder: 'Twitch, Steam, YouTube Gaming...' },
  { value: 'podcast',   label: '🎙️ Podcast',     placeholder: 'Spotify, Apple Podcasts...' },
  { value: 'business',  label: '💼 Business',     placeholder: 'LinkedIn, company website...' },
  { value: 'social',    label: '📱 Social',       placeholder: 'Any social media link...' },
  { value: 'other',     label: '🔗 Other',        placeholder: 'Any other link...' },
];

const STATUS_SUGGESTIONS = [
  '🎵 Recording my first album',
  '📸 Shooting a wedding this weekend',
  '✍️ Writing my first novel',
  '🎨 Working on a new art series',
  '🎬 Editing my latest film project',
  '🎮 Streaming every night this week',
  '🏋️ Training for my first marathon',
  '💡 Building a new startup',
  '🎤 Preparing for an open mic night',
  '📚 Reading everything I can get my hands on',
  '🌍 Planning my next big trip',
  '🍕 Experimenting with new recipes',
  '🚀 Launching something exciting soon',
  '🎹 Learning a new song',
  '📱 Growing my content channel',
];

interface PortfolioLink {
  type: string;
  url: string;
  title: string;
}

export default function EditProfilePage() {
  const [user, setUser] = useState<any>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [username, setUsername] = useState('');
  const [originalUsername, setOriginalUsername] = useState('');
  const [bio, setBio] = useState('');
  const [zipCode, setZipCode] = useState('');
  // Location fields. City + state are display-friendly + filter-friendly
  // companions to the canonical zip_code. Travel mode is an optional
  // temporary override (with end date) for creators visiting another
  // area for a shoot, festival, conference, etc.
  const [city, setCity] = useState('');
  const [stateField, setStateField] = useState('');
  const [travelCity, setTravelCity] = useState('');
  const [travelState, setTravelState] = useState('');
  const [travelEndsAt, setTravelEndsAt] = useState(''); // YYYY-MM-DD
  // Open-to-collab toggle + free-text pitch. Surfaces as a bronze
  // pill on the profile page so visitors immediately see they're
  // looking for collaborators.
  const [openToCollab, setOpenToCollab] = useState(false);
  const [collabPitch, setCollabPitch] = useState('');
  // Featured Wave video id. Pinned at the top of the profile page.
  // Loaded from the user's own Wave catalog below.
  const [featuredWaveId, setFeaturedWaveId] = useState<string | null>(null);
  const [myWaveVideos, setMyWaveVideos] = useState<Array<{
    id: string;
    caption: string | null;
    created_at: string;
  }>>([]);
  const [websiteUrl, setWebsiteUrl] = useState('');
  // "Latest Project" (formerly "Creative Status"). Stored as `creative_status`
  // text plus an optional clickable URL that displays on the public profile.
  const [creativeStatus, setCreativeStatus] = useState('');
  const [latestProjectUrl, setLatestProjectUrl] = useState('');
  // Tracks whether this user has a published Mi Home Goods shop set up
  // (any home_goods_listing row, regardless of status). Drives the
  // "Set up Mi Home Goods shop" vs "Manage your Mi Home Goods shop" CTA.
  const [hasHomeGoodsShop, setHasHomeGoodsShop] = useState(false);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [photos, setPhotos] = useState<ProfilePhoto[]>([]);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [savedBannerUrl, setSavedBannerUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [portfolioLinks, setPortfolioLinks] = useState<PortfolioLink[]>([]);
  const [profilePrompts, setProfilePrompts] = useState<ProfilePrompt[]>([]);
  const [showStatusSuggestions, setShowStatusSuggestions] = useState(false);
  // Availability + skill tags (new)
  const [availableForWork, setAvailableForWork] = useState(false);
  const [availableForCoffee, setAvailableForCoffee] = useState(false);
  const [skillTagsInput, setSkillTagsInput] = useState('');
  const [skillTags, setSkillTags] = useState<string[]>([]);
  const router = useRouter();

  useEffect(() => {
    const getData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }
      // Hard paywall gate — every authed surface requires an active or
      // trialing subscription. Paused / cancelled / expired subs get
      // bounced to /subscription along with anyone who never subscribed.
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('status')
        .eq('user_id', user.id)
        .maybeSingle();
      const subscribed = hasActiveAccess(sub?.status);
      // Unsubscribed members may edit their profile (photo etc.); Save
      // then sends them on to the paywall.
      setIsSubscribed(subscribed);
      setUser(user);

      const { data: profile, error: profileError } = await supabase
        .from('profiles_directory')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();
      if (profileError) {
        // Never show an empty form here: saving it would erase the profile.
        console.error('[edit-profile] load failed:', profileError);
        setLoadFailed(true);
        return;
      }
      // Birth date is private: only its owner can read it, via this call.
      const { data: myDob } = await supabase.rpc('get_my_date_of_birth');

      if (profile) {
        setUsername(profile.username || '');
        setOriginalUsername((profile.username || '').toLowerCase());
        setBio(profile.bio || '');
        setZipCode(profile.zip_code || '');
        setCity(profile.city || '');
        setStateField(profile.state || '');
        setTravelCity(profile.travel_city || '');
        setTravelState(profile.travel_state || '');
        setTravelEndsAt(
          profile.travel_ends_at
            ? dateToDay(new Date(profile.travel_ends_at))
            : ''
        );
        setOpenToCollab(!!profile.open_to_collab);
        setCollabPitch(profile.collab_pitch ?? '');
        setFeaturedWaveId(profile.featured_wave_id ?? null);
        // Pull the user's Wave catalog so they can pick a featured one.
        try {
          const { data: waves } = await supabase
            .from('wave_videos')
            .select('id, caption, created_at')
            .eq('user_id', user.id)
            .eq('is_removed', false)
            .order('created_at', { ascending: false })
            .limit(20);
          setMyWaveVideos(waves ?? []);
        } catch {
          // Non-fatal — picker just stays empty.
        }
        setWebsiteUrl(profile.website_url || '');
        setCreativeStatus(profile.creative_status || '');
        setLatestProjectUrl(profile.latest_project_url || '');
        setDateOfBirth((typeof myDob === 'string' ? myDob : '') || '');
        setSelectedCategories(profile.categories || []);
        setAvatarUrl(profile.avatar_url || '');
        setPhotos(normalizePhotos(profile.photos));
        setBannerUrl(profile.banner_url || null);
        setSavedBannerUrl(profile.banner_url || null);
        setPortfolioLinks(profile.portfolio_links || []);
        setProfilePrompts(normalizePrompts(profile.profile_prompts));
        setAvailableForWork(!!profile.available_for_work);
        setAvailableForCoffee(!!profile.available_for_coffee);
        setSkillTags(Array.isArray(profile.skill_tags) ? profile.skill_tags : []);
      }

      // Has this user ever set up a Mi Home Goods shop? One cheap count.
      try {
        const { count } = await supabase
          .from('home_goods_listings')
          .select('id', { count: 'exact', head: true })
          .eq('seller_id', user.id);
        setHasHomeGoodsShop((count ?? 0) > 0);
      } catch {
        // Non-fatal — CTA just stays in "Set up" mode.
      }

      setLoading(false);
    };
    getData();
  }, []);

  function toggleCategory(cat: string) {
    if (selectedCategories.includes(cat)) {
      setSelectedCategories(selectedCategories.filter((c) => c !== cat));
    } else if (selectedCategories.length < 5) {
      setSelectedCategories([...selectedCategories, cat]);
    } else {
      toast.info('You can select up to 5 categories');
    }
  }

  function addPortfolioLink() {
    setPortfolioLinks([...portfolioLinks, { type: 'music', url: '', title: '' }]);
  }

  function removePortfolioLink(index: number) {
    setPortfolioLinks(portfolioLinks.filter((_, i) => i !== index));
  }

  function updatePortfolioLink(index: number, field: keyof PortfolioLink, value: string) {
    setPortfolioLinks(portfolioLinks.map((link, i) =>
      i === index ? { ...link, [field]: value } : link
    ));
  }

  function addProfilePrompt() {
    if (profilePrompts.length >= MAX_PROMPTS) {
      toast.info(`You can pick up to ${MAX_PROMPTS} prompts.`);
      return;
    }
    // Default to the first prompt that's not already taken.
    const taken = new Set(profilePrompts.map((p) => p.prompt));
    const fallback = PROFILE_PROMPTS.find((p) => !taken.has(p)) ?? PROFILE_PROMPTS[0];
    setProfilePrompts([...profilePrompts, { prompt: fallback, answer: '' }]);
  }

  function removeProfilePrompt(index: number) {
    setProfilePrompts(profilePrompts.filter((_, i) => i !== index));
  }

  function updateProfilePrompt(index: number, field: keyof ProfilePrompt, value: string) {
    setProfilePrompts(
      profilePrompts.map((p, i) => (i === index ? { ...p, [field]: value } : p)),
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) {
      toast.error('Username is required.');
      return;
    }
    if (username.trim().toLowerCase() !== originalUsername && isReservedUsername(username)) {
      toast.error(RESERVED_USERNAME_MESSAGE);
      return;
    }
    // Hard gate: profile photo is required. A profile counts as having
    // a photo if either the multi-photo array holds at least one entry
    // OR the legacy single avatar_url is set.
    const hasPhoto = photos.some((p) => (p.url ?? '').trim()) || !!(avatarUrl && avatarUrl.trim());
    if (!hasPhoto) {
      toast.error('Add a profile photo to save your profile.');
      // Scroll the user back to the top where PhotoManager lives so the
      // required action is right in front of them.
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    if (dateOfBirth && !isAtLeast18(dateOfBirth)) {
      toast.error('You must be at least 18 to use Mitype.');
      return;
    }
    setSaving(true);

    // Mirror the first photo into avatar_url so legacy code paths
    // (Discover cards, Daily Spark, conversation header, etc.) keep working
    // without any changes. If the user has no photos but had an old avatar,
    // we keep the old avatar around.
    const primaryAvatar = photos[0]?.url ?? avatarUrl;

    const { error } = await supabase.from('profiles').upsert({
      user_id: user.id,
      username: username.trim().toLowerCase(),
      bio: bio.trim(),
      categories: selectedCategories,
      zip_code: zipCode.trim(),
      city: city.trim() || null,
      state: stateField.trim() || null,
      travel_city: travelCity.trim() || null,
      travel_state: travelState.trim() || null,
      // Travel mode is only persisted if there's both a destination
      // AND an end date. Anything else clears it.
      travel_ends_at:
        travelEndsAt && (travelCity.trim() || travelState.trim())
          ? new Date(travelEndsAt + 'T23:59:59').toISOString()
          : null,
      open_to_collab: openToCollab,
      collab_pitch: openToCollab ? (collabPitch.trim().slice(0, 240) || null) : null,
      featured_wave_id: featuredWaveId,
      website_url: websiteUrl.trim(),
      creative_status: creativeStatus.trim(),
      latest_project_url: latestProjectUrl.trim() || null,
      avatar_url: primaryAvatar,
      photos,
      // Only sent when changed, so saving other fields never depends on it.
      ...(bannerUrl !== savedBannerUrl ? { banner_url: bannerUrl } : {}),
      portfolio_links: portfolioLinks.filter((p) => p.url.trim()),
      profile_prompts: profilePrompts
        .filter((p) => p.prompt.trim() && p.answer.trim())
        .slice(0, MAX_PROMPTS),
      available_for_work: availableForWork,
      available_for_coffee: availableForCoffee,
      skill_tags: skillTags.slice(0, 12),
    }, { onConflict: 'user_id' });

    if (error) {
      toast.error(error.code === '23505' ? 'That username is already taken. Please choose another.' : error.message);
      setSaving(false);
      return;
    }

    // Birth date is saved on its own: it is a private column that only its
    // owner may change, and keeping it out of the bulk save above means the
    // database never needs to read it back.
    const { error: dobError } = await supabase
      .from('profiles')
      .update({ date_of_birth: dateOfBirth || null })
      .eq('user_id', user.id);
    if (dobError) {
      toast.error(dobError.message);
      setSaving(false);
      return;
    }

    if (savedBannerUrl && savedBannerUrl !== bannerUrl) {
      void deleteUploadedBanner(savedBannerUrl);
    }

    toast.success('Profile saved!');
    router.push(isSubscribed ? '/dashboard' : '/subscription');
  }

  if (loading) return (
    <main style={{
      minHeight: '100vh',
      background: 'var(--brand-personal-bg-cream)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: "'Helvetica Neue', Arial, sans-serif",
    }}>
      {loadFailed ? (
        <div style={{ textAlign: 'center', padding: 24 }}>
          <p style={{ color: 'var(--brand-text-primary)', marginBottom: 16 }}>
            Your profile could not be loaded. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ minHeight: 44, padding: '10px 24px', borderRadius: 100, border: 'none', background: 'var(--brand-personal)', color: 'white', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            Try again
          </button>
        </div>
      ) : (
        <p style={{ color: 'var(--brand-personal)' }}>Loading...</p>
      )}
    </main>
  );

  return (
    <main style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, var(--brand-personal-bg-cream) 0%, var(--brand-personal-bg-cream-deep) 100%)',
      fontFamily: "'Helvetica Neue', Arial, sans-serif",
      paddingBottom: 80,
    }}>

      <Coachmark storageKey="mitype-coachmark-edit-profile-v1" title="Make your profile shine">
        Strong <strong>prompts</strong>, a real <strong>bio</strong>, and a
        <strong> portfolio link</strong> all feed into the personalized openers
        people send through your Daily Spark. Fill them in to get noticed.
      </Coachmark>

      <SiteNav userId={user?.id} showBack backFallbackHref="/dashboard" />

      <div style={{ maxWidth: 600, margin: '0 auto', padding: '48px 24px' }}>
        <h1 style={{
          fontSize: 36,
          fontWeight: 800,
          color: 'var(--brand-text-primary)',
          marginBottom: 8,
          letterSpacing: '-1px',
        }}>
          Edit Profile
        </h1>
        <p style={{ color: 'var(--brand-personal-text-light)', fontSize: 16, marginBottom: 40 }}>
          Update your info, photo, categories and creative portfolio.
        </p>

        <form onSubmit={handleSave}>

          {/* Banner */}
          {user && (
            <BannerPicker userId={user.id} value={bannerUrl} onChange={setBannerUrl} />
          )}

          {/* Photos */}
          {user && (
            <PhotoManager userId={user.id} photos={photos} onChange={setPhotos} />
          )}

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
              }}>@</span>
              <input
                type="text"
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
              placeholder="Tell people about yourself..."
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
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 12, marginTop: 4, textAlign: 'right' }}>
              {bio.length}/500
            </p>
          </div>

          {/* Latest Project */}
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
              Latest Project
            </label>
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 13, marginBottom: 10 }}>
              What are you currently working on or excited about? Paste a link to share it.
            </p>
            <input
              type="text"
              placeholder="e.g. Recording my first album 🎵"
              value={creativeStatus}
              onChange={(e) => setCreativeStatus(e.target.value)}
              maxLength={100}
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
                marginBottom: 8,
              }}
            />
            {/* Optional clickable link rendered next to the status on
                the public profile. Pasting in a full https:// URL is the
                cleanest path, but we also accept bare links and prepend
                https:// on save if missing. */}
            <input
              type="url"
              inputMode="url"
              placeholder="https://link-to-your-project.com (optional)"
              value={latestProjectUrl}
              onChange={(e) => setLatestProjectUrl(e.target.value.slice(0, 300))}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: 12,
                border: '1px solid rgba(200,149,108,0.25)',
                background: 'white',
                fontSize: 16,
                color: 'var(--brand-text-primary)',
                outline: 'none',
                boxSizing: 'border-box',
                marginBottom: 8,
              }}
            />
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: showStatusSuggestions ? 12 : 0,
            }}>
              <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 12 }}>
                {creativeStatus.length}/100
              </p>
              <button
                type="button"
                onClick={() => setShowStatusSuggestions(!showStatusSuggestions)}
                style={{
                  padding: '4px 14px',
                  background: 'transparent',
                  border: '1px solid rgba(200,149,108,0.3)',
                  borderRadius: 100,
                  color: 'var(--brand-personal)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {showStatusSuggestions ? 'Hide ideas' : '💡 Get ideas'}
              </button>
            </div>

            {/* Status suggestions */}
            {showStatusSuggestions && (
              <div style={{
                background: 'white',
                border: '1px solid rgba(200,149,108,0.2)',
                borderRadius: 14,
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}>
                <p style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--brand-personal-text-light)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  marginBottom: 4,
                }}>
                  Tap to use
                </p>
                {STATUS_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setCreativeStatus(suggestion);
                      setShowStatusSuggestions(false);
                    }}
                    style={{
                      padding: '10px 14px',
                      background: 'var(--brand-personal-bg-cream)',
                      border: '1px solid rgba(200,149,108,0.15)',
                      borderRadius: 10,
                      color: 'var(--brand-personal-text-head)',
                      fontSize: 13,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Small Business Profile entry — purple to set it apart from
              the personal profile. Tapping opens the dedicated editor. */}
          <Link
            href="/edit-business-profile"
            style={{
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              background: 'linear-gradient(135deg, var(--brand-business) 0%, var(--brand-business-light) 100%)',
              color: 'white',
              textDecoration: 'none',
              borderRadius: 20,
              padding: '18px 22px',
              boxShadow: '0 10px 30px rgba(139,92,246,0.32)',
            }}
          >
            <span style={{
              width: 44, height: 44, borderRadius: 14, fontSize: 24,
              background: 'rgba(255,255,255,0.18)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              🏪
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 800, letterSpacing: '-0.2px' }}>
                Run a small business?
              </span>
              <span style={{ display: 'block', fontSize: 13, opacity: 0.92, marginTop: 2, lineHeight: 1.4 }}>
                Set up a business profile. Local Mitype members in your zip will see it.
              </span>
            </span>
            <span aria-hidden="true" style={{ fontSize: 22, fontWeight: 800, flexShrink: 0 }}>→</span>
          </Link>

          {/* Small Business Recommendations — sits with the rest of the
              business section so all small-business controls are grouped
              together. Auto-saves on each action. */}
          {user?.id && <BusinessRecommendationsEditor userId={user.id} />}

          {/* Mi Home Goods shop entry — soft green outline matching the
              tone of the Mi Home Goods CTA elsewhere on the site. Tap to
              start your own listings (subscription-gated downstream). */}
          <Link
            href={hasHomeGoodsShop ? '/home-goods/mine' : '/home-goods/new'}
            style={{
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              background: 'white',
              color: 'var(--brand-market)',
              textDecoration: 'none',
              borderRadius: 20,
              padding: '18px 22px',
              border: '1px solid rgba(21,128,61,0.4)',
              boxShadow: '0 10px 24px rgba(21,128,61,0.18)',
            }}
          >
            <span style={{
              width: 44, height: 44, borderRadius: 14, fontSize: 24,
              background: 'rgba(21,128,61,0.12)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              🏡
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 800, letterSpacing: '-0.2px' }}>
                {hasHomeGoodsShop ? 'Manage your Mi Home Goods shop' : 'Set up Mi Home Goods shop'}
              </span>
              <span style={{ display: 'block', fontSize: 13, color: 'var(--brand-market-text-mid)', marginTop: 2, lineHeight: 1.4 }}>
                {hasHomeGoodsShop
                  ? 'View, edit, mark sold, or post a new listing.'
                  : 'Post things for sale to your Mitype community. Furniture, electronics, vintage finds.'}
              </span>
            </span>
            <span aria-hidden="true" style={{ fontSize: 22, fontWeight: 800, flexShrink: 0 }}>→</span>
          </Link>

          {/* Pets — sits above Categories per spec. Rendered inside the
              form but the PetEditor has its own Save button. */}
          {user?.id && <PetEditor userId={user.id} />}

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
              Categories (up to 5)
            </label>
            <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 13, marginBottom: 16 }}>
              {selectedCategories.length}/5 selected
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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
              Date of Birth
            </label>
            <input
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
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
              {dateOfBirth
                ? 'Used to show your age. You must be 18+.'
                : 'Optional. Add it to show your age on your profile. You must be 18+.'}
            </p>
            {dateOfBirth && (
              <button
                type="button"
                onClick={() => {
                  setDateOfBirth('');
                  toast.success('Birthday removed. Save your profile to apply it.');
                }}
                style={{
                  marginTop: 8,
                  background: 'none',
                  border: 'none',
                  padding: '6px 0',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--brand-personal)',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Remove my birthday
              </button>
            )}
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
          </div>

          {/* City + State */}
          <div style={{ marginBottom: 24, display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div>
              <label style={fieldLabel}>City</label>
              <input
                type="text"
                placeholder="Los Angeles"
                value={city}
                onChange={(e) => setCity(e.target.value.slice(0, 60))}
                style={fieldInput}
              />
            </div>
            <div>
              <label style={fieldLabel}>State</label>
              <input
                type="text"
                placeholder="CA"
                value={stateField}
                onChange={(e) => setStateField(e.target.value.slice(0, 40))}
                style={fieldInput}
              />
            </div>
          </div>

          {/* Travel mode */}
          <div style={{
            marginBottom: 24,
            padding: 16,
            background: 'rgba(255,213,168,0.12)',
            border: '1px solid rgba(200,149,108,0.25)',
            borderRadius: 16,
          }}>
            <div style={{ ...fieldLabel, marginBottom: 4 }}>
              Travel mode <span style={{ color: 'var(--brand-personal-text-light)', fontWeight: 600, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
            </div>
            <p style={{ fontSize: 12, color: 'var(--brand-personal-text-amber)', margin: '0 0 12px', lineHeight: 1.4 }}>
              Heading somewhere for a shoot, festival, or visit? Set where and when so creators there can find you.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 10 }}>
              <div>
                <label style={subLabel}>Destination city</label>
                <input
                  type="text"
                  placeholder="New York"
                  value={travelCity}
                  onChange={(e) => setTravelCity(e.target.value.slice(0, 60))}
                  style={fieldInput}
                />
              </div>
              <div>
                <label style={subLabel}>State</label>
                <input
                  type="text"
                  placeholder="NY"
                  value={travelState}
                  onChange={(e) => setTravelState(e.target.value.slice(0, 40))}
                  style={fieldInput}
                />
              </div>
            </div>
            <div>
              <label style={subLabel}>Travel ends</label>
              <input
                type="date"
                value={travelEndsAt}
                onChange={(e) => setTravelEndsAt(e.target.value)}
                style={fieldInput}
              />
            </div>
            {(travelCity || travelState || travelEndsAt) && (
              <button
                type="button"
                onClick={() => { setTravelCity(''); setTravelState(''); setTravelEndsAt(''); }}
                style={{
                  marginTop: 10,
                  padding: '6px 12px',
                  background: 'transparent',
                  border: '1px solid rgba(200,149,108,0.35)',
                  borderRadius: 100,
                  color: 'var(--brand-personal-text-mid)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Clear travel mode
              </button>
            )}
          </div>

          {/* Open to collab */}
          <div style={{
            marginBottom: 24,
            padding: 16,
            background: 'rgba(255,213,168,0.12)',
            border: '1px solid rgba(200,149,108,0.25)',
            borderRadius: 16,
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: openToCollab ? 12 : 0,
            }}>
              <div>
                <div style={fieldLabel}>Open to collab</div>
                <p style={{ fontSize: 12, color: 'var(--brand-personal-text-amber)', margin: 0, lineHeight: 1.4 }}>
                  Show a bronze pill on your profile so visitors know you&apos;re looking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenToCollab((v) => !v)}
                aria-pressed={openToCollab}
                aria-label="Toggle open to collab"
                style={{
                  width: 44,
                  height: 26,
                  borderRadius: 100,
                  background: openToCollab ? 'var(--brand-personal)' : 'rgba(200,149,108,0.25)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  flexShrink: 0,
                  fontFamily: 'inherit',
                  transition: 'background 0.2s',
                }}
              >
                <span style={{
                  position: 'absolute',
                  top: 3,
                  left: openToCollab ? 21 : 3,
                  width: 20,
                  height: 20,
                  background: 'white',
                  borderRadius: '50%',
                  transition: 'left 0.2s',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                }} />
              </button>
            </div>
            {openToCollab && (
              <>
                <label style={subLabel}>Looking for (optional)</label>
                <textarea
                  value={collabPitch}
                  onChange={(e) => setCollabPitch(e.target.value.slice(0, 240))}
                  placeholder="A photographer + MUA for a September shoot in Brooklyn…"
                  rows={2}
                  style={{ ...fieldInput, fontFamily: 'inherit', resize: 'vertical', minHeight: 56 }}
                />
                <div style={{ fontSize: 11, color: 'var(--brand-personal-text-light)', marginTop: 4 }}>
                  {collabPitch.length}/240
                </div>
              </>
            )}
          </div>

          {/* Featured Wave video */}
          <div style={{ marginBottom: 24 }}>
            <label style={fieldLabel}>Featured Wave</label>
            <p style={{ fontSize: 12, color: 'var(--brand-personal-text-amber)', margin: '0 0 10px', lineHeight: 1.4 }}>
              Pin one of your recent Wave videos to the top of your profile.
            </p>
            {myWaveVideos.length === 0 ? (
              <div style={{
                padding: 14,
                background: 'rgba(255,255,255,0.5)',
                border: '1px dashed rgba(200,149,108,0.3)',
                borderRadius: 12,
                color: 'var(--brand-personal-text-light)',
                fontSize: 13,
              }}>
                No Wave videos yet. Post one and come back to feature it.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setFeaturedWaveId(null)}
                  style={waveRowStyle(featuredWaveId === null)}
                >
                  <span style={{ fontSize: 14, fontWeight: 800 }}>No featured video</span>
                  <span style={{ fontSize: 11, color: 'var(--brand-personal-text-amber)' }}>
                    Don&apos;t pin anything to the top.
                  </span>
                </button>
                {myWaveVideos.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setFeaturedWaveId(v.id)}
                    style={waveRowStyle(featuredWaveId === v.id)}
                  >
                    <span style={{
                      fontSize: 14, fontWeight: 800, color: 'var(--brand-text-primary)',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {v.caption || 'Untitled Wave'}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--brand-personal-text-amber)' }}>
                      {new Date(v.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Website */}
          <div style={{ marginBottom: 32 }}>
            <label style={{
              display: 'block',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--brand-personal-text-head)',
              marginBottom: 8,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              Website or Portfolio URL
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

          {/* Creative Portfolio Section */}
          <div style={{ marginBottom: 40 }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}>
              <div>
                <label style={{
                  display: 'block',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--brand-personal-text-head)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                }}>
                  Creative Portfolio
                </label>
                <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 13, marginTop: 4 }}>
                  Share your music, art, writing, videos and more
                </p>
              </div>
              <button
                type="button"
                onClick={addPortfolioLink}
                style={{
                  padding: '8px 18px',
                  background: 'var(--brand-personal)',
                  color: 'white',
                  border: 'none',
                  borderRadius: 100,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                + Add Link
              </button>
            </div>

            {portfolioLinks.length === 0 && (
              <div style={{
                background: 'white',
                border: '1px dashed rgba(200,149,108,0.3)',
                borderRadius: 16,
                padding: '32px',
                textAlign: 'center',
                color: 'var(--brand-personal-text-light)',
              }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>🎨</div>
                <p style={{ fontSize: 14 }}>No portfolio links yet.</p>
                <p style={{ fontSize: 13, marginTop: 4 }}>Click Add Link to share your creative work!</p>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
              {portfolioLinks.map((link, index) => (
                <div
                  key={index}
                  style={{
                    background: 'white',
                    border: '1px solid rgba(200,149,108,0.2)',
                    borderRadius: 16,
                    padding: '20px',
                  }}
                >
                  <div style={{ marginBottom: 12 }}>
                    <label style={{
                      display: 'block',
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--brand-personal-text-head)',
                      marginBottom: 6,
                      textTransform: 'uppercase',
                      letterSpacing: '0.5px',
                    }}>
                      Type
                    </label>
                    <select
                      value={link.type}
                      onChange={(e) => updatePortfolioLink(index, 'type', e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: '1px solid rgba(200,149,108,0.25)',
                        background: 'var(--brand-personal-bg-cream)',
                        fontSize: 14,
                        color: 'var(--brand-text-primary)',
                        outline: 'none',
                      }}
                    >
                      {PORTFOLIO_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <label style={{
                      display: 'block',
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--brand-personal-text-head)',
                      marginBottom: 6,
                      textTransform: 'uppercase',
                      letterSpacing: '0.5px',
                    }}>
                      Title
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. My SoundCloud, Photography Portfolio..."
                      value={link.title}
                      onChange={(e) => updatePortfolioLink(index, 'title', e.target.value)}
                      maxLength={50}
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: '1px solid rgba(200,149,108,0.25)',
                        background: 'var(--brand-personal-bg-cream)',
                        fontSize: 16,
                        color: 'var(--brand-text-primary)',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <label style={{
                      display: 'block',
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--brand-personal-text-head)',
                      marginBottom: 6,
                      textTransform: 'uppercase',
                      letterSpacing: '0.5px',
                    }}>
                      Link URL
                    </label>
                    <input
                      type="url"
                      placeholder={PORTFOLIO_TYPES.find(t => t.value === link.type)?.placeholder ?? 'https://...'}
                      value={link.url}
                      onChange={(e) => updatePortfolioLink(index, 'url', e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: '1px solid rgba(200,149,108,0.25)',
                        background: 'var(--brand-personal-bg-cream)',
                        fontSize: 16,
                        color: 'var(--brand-text-primary)',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => removePortfolioLink(index)}
                    style={{
                      padding: '6px 16px',
                      background: 'var(--brand-danger-bg)',
                      border: '1px solid rgba(220,100,100,0.2)',
                      borderRadius: 100,
                      color: 'var(--brand-danger-text)',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Profile Prompts Section */}
          <div style={{ marginBottom: 40 }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}>
              <div>
                <label style={{
                  display: 'block',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--brand-personal-text-head)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                }}>
                  Profile Prompts
                </label>
                <p style={{ color: 'var(--brand-personal-text-lighter)', fontSize: 13, marginTop: 4 }}>
                  Pick up to {MAX_PROMPTS} prompts. Short, fun answers work best.
                </p>
              </div>
              {profilePrompts.length < MAX_PROMPTS && (
                <button
                  type="button"
                  onClick={addProfilePrompt}
                  style={{
                    padding: '8px 18px',
                    background: 'var(--brand-personal)',
                    color: 'white',
                    border: 'none',
                    borderRadius: 100,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  + Add Prompt
                </button>
              )}
            </div>

            {profilePrompts.length === 0 && (
              <div style={{
                background: 'white',
                border: '1px dashed rgba(200,149,108,0.3)',
                borderRadius: 16,
                padding: '32px',
                textAlign: 'center',
                color: 'var(--brand-personal-text-light)',
              }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>💬</div>
                <p style={{ fontSize: 14 }}>No prompts yet.</p>
                <p style={{ fontSize: 13, marginTop: 4 }}>Pick a prompt to give people a fun way in.</p>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
              {profilePrompts.map((p, index) => {
                // Show the user every prompt, but disable any that are
                // already taken in another row to prevent duplicates.
                const taken = new Set(
                  profilePrompts.map((x, i) => (i === index ? null : x.prompt)).filter(Boolean) as string[],
                );
                const remaining = MAX_ANSWER_LENGTH - p.answer.length;
                return (
                  <div
                    key={index}
                    style={{
                      background: 'white',
                      border: '1px solid rgba(200,149,108,0.2)',
                      borderRadius: 16,
                      padding: '20px',
                    }}
                  >
                    <div style={{ marginBottom: 12 }}>
                      <label style={{
                        display: 'block',
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--brand-personal-text-head)',
                        marginBottom: 6,
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                      }}>
                        Prompt
                      </label>
                      <select
                        value={p.prompt}
                        onChange={(e) => updateProfilePrompt(index, 'prompt', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: '1px solid rgba(200,149,108,0.25)',
                          background: 'var(--brand-personal-bg-cream)',
                          fontSize: 14,
                          color: 'var(--brand-text-primary)',
                          outline: 'none',
                        }}
                      >
                        {PROFILE_PROMPTS.map((opt) => (
                          <option key={opt} value={opt} disabled={taken.has(opt)}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ marginBottom: 12 }}>
                      <label style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--brand-personal-text-head)',
                        marginBottom: 6,
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                      }}>
                        <span>Your answer</span>
                        <span style={{ color: remaining < 20 ? 'var(--brand-danger-text)' : 'var(--brand-personal-text-light)', fontWeight: 600 }}>
                          {remaining}
                        </span>
                      </label>
                      <textarea
                        value={p.answer}
                        onChange={(e) => updateProfilePrompt(index, 'answer', e.target.value.slice(0, MAX_ANSWER_LENGTH))}
                        maxLength={MAX_ANSWER_LENGTH}
                        rows={2}
                        placeholder="Keep it short and you. One or two sentences."
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: '1px solid rgba(200,149,108,0.25)',
                          background: 'var(--brand-personal-bg-cream)',
                          fontSize: 16,
                          color: 'var(--brand-text-primary)',
                          outline: 'none',
                          fontFamily: 'inherit',
                          resize: 'vertical',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => removeProfilePrompt(index)}
                      style={{
                        padding: '6px 16px',
                        background: 'var(--brand-danger-bg)',
                        border: '1px solid rgba(220,100,100,0.2)',
                        borderRadius: 100,
                        color: 'var(--brand-danger-text)',
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Availability signal + skill tags */}
          <div style={{ background: 'white', border: '1px solid rgba(200,149,108,0.2)', borderRadius: 20, padding: '22px 24px', marginTop: 32, marginBottom: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--brand-text-primary)', marginBottom: 6 }}>Availability</h2>
            <p style={{ fontSize: 13, color: 'var(--brand-personal-text-mid)', marginBottom: 16, lineHeight: 1.5 }}>
              Signal to other creators whether you are open to new work or a coffee chat. Green pills appear on your profile and in Discover so people know to reach out.
            </p>
            <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', cursor: 'pointer' }}>
              <input type="checkbox" checked={availableForWork} onChange={(e) => setAvailableForWork(e.target.checked)} style={{ width: 20, height: 20, cursor: 'pointer' }} />
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--brand-text-primary)', margin: 0 }}>Available for new work</p>
                <p style={{ fontSize: 12, color: 'var(--brand-personal-text-light)', margin: '2px 0 0' }}>Open to briefs, gigs, and collaborations.</p>
              </div>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', cursor: 'pointer' }}>
              <input type="checkbox" checked={availableForCoffee} onChange={(e) => setAvailableForCoffee(e.target.checked)} style={{ width: 20, height: 20, cursor: 'pointer' }} />
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--brand-text-primary)', margin: 0 }}>Available for coffee chats</p>
                <p style={{ fontSize: 12, color: 'var(--brand-personal-text-light)', margin: '2px 0 0' }}>Open to informal networking, no project needed.</p>
              </div>
            </label>
          </div>

          <div style={{ background: 'white', border: '1px solid rgba(200,149,108,0.2)', borderRadius: 20, padding: '22px 24px', marginBottom: 32 }}>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--brand-text-primary)', marginBottom: 6 }}>Skill tags</h2>
            <p style={{ fontSize: 13, color: 'var(--brand-personal-text-mid)', marginBottom: 12, lineHeight: 1.5 }}>
              Up to 12 short tags for specific tools, styles, or specialties. Other creators use these to find you in Discover. Example: Ableton, Adobe Premiere, 35mm film, Spanish, wedding photography.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {skillTags.map((tag, i) => (
                <span key={`${tag}-${i}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', background: 'rgba(56,189,248,0.10)', border: '1px solid rgba(56,189,248,0.28)', borderRadius: 100, fontSize: 12, fontWeight: 700, color: '#0369a1' }}>
                  {tag}
                  <button type="button" onClick={() => setSkillTags(skillTags.filter((_, j) => j !== i))} aria-label={`Remove ${tag}`}
                    style={{ background: 'transparent', border: 'none', color: '#0369a1', fontSize: 14, cursor: 'pointer', padding: 0, lineHeight: 1 }}>×</button>
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={skillTagsInput} onChange={(e) => setSkillTagsInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    const t = skillTagsInput.trim().replace(/,$/,'').trim();
                    if (t && !skillTags.includes(t) && skillTags.length < 12) {
                      setSkillTags([...skillTags, t]);
                      setSkillTagsInput('');
                    }
                  }
                }}
                placeholder={skillTags.length >= 12 ? 'Maximum 12 tags' : 'Type a tag and press Enter'}
                disabled={skillTags.length >= 12}
                style={{ flex: 1, padding: '10px 12px', border: '1px solid rgba(200,149,108,0.28)', borderRadius: 10, fontSize: 15, fontFamily: 'inherit', outline: 'none' }} />
            </div>
          </div>

          {/* Save Button — primary CTA on the page, full glass. */}
          <button
            type="submit"
            disabled={saving}
            style={{
              ...liquidGlass({ tone: 'warm' }),
              width: '100%',
              padding: '16px',
              color: 'var(--brand-text-primary)',
              fontSize: 17,
              fontWeight: 800,
              cursor: saving ? 'not-allowed' : 'pointer',
              opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>

        </form>
      </div>

      {/* One-time tour of the new Edit Profile additions. */}
      <FeatureTutorial
        storageKey="mitype-edit-profile-features-v2"
        eyebrow="New in Edit Profile"
        slides={[
          {
            icon: '📸',
            title: 'Full photo editor',
            body: 'Every photo you upload now opens in a built-in editor. Crop with aspect locks, rotate, flip, color filters, adjustment sliders, and beauty enhancements. Tap "Edit" on any existing photo to re-edit it later.',
          },
          {
            icon: '🏪',
            title: 'Small Business profile',
            body: 'Run a business? The purple "Run a small business?" card opens a dedicated editor. Logo, services, contact info, social, and upcoming events.',
          },
          {
            icon: '🌐',
            title: 'Online-only businesses',
            body: 'Brick-and-mortar isn’t required. Flip the new "online-only" toggle inside the business editor and pick a label like Online Store, Boutique, Service, or Coaching. Your website becomes your storefront.',
          },
          {
            icon: '🏪',
            title: 'Recommend small businesses',
            body: 'Save a business on Mitype, then recommend it on your profile. Up to 10 picks. They appear in a purple section on your profile to help your favorite small businesses reach more people.',
          },
          {
            icon: '🐾',
            title: 'Got a pet? Add Mipet tags',
            body: 'Flip the "Got a pet?" toggle to add your pet. Name, type, birthday, favorite activity, food, photo, and a 200-char bio. A bronze Mipet dog tag will hang from your profile card.',
          },
          {
            icon: '🎨',
            title: 'Pick your tag bezel color',
            body: 'Choose any of 10 outer-ring colors for your pet’s tag. Gold, silver, rose, black, pink, red, blue, teal, green, or purple.',
          },
        ]}
      />
          <FeatureInfoButton featureKey="editProfile" />
    </main>
  );
}

const fieldLabel: React.CSSProperties = {
  display: 'block',
  fontSize: 13,
  fontWeight: 700,
  color: 'var(--brand-personal-text-head)',
  marginBottom: 8,
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
};
const subLabel: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--brand-personal-text-amber)',
  marginBottom: 4,
  textTransform: 'uppercase',
  letterSpacing: '0.4px',
};
function waveRowStyle(active: boolean): React.CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    padding: '10px 14px',
    background: active ? 'rgba(200,149,108,0.18)' : 'white',
    border: `1px solid ${active ? 'var(--brand-personal)' : 'rgba(200,149,108,0.22)'}`,
    borderRadius: 12,
    cursor: 'pointer',
    textAlign: 'left',
    fontFamily: 'inherit',
  };
}
const fieldInput: React.CSSProperties = {
  width: '100%',
  padding: '11px 14px',
  borderRadius: 12,
  border: '1px solid rgba(200,149,108,0.25)',
  background: 'white',
  fontSize: 16,
  color: 'var(--brand-text-primary)',
  outline: 'none',
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};