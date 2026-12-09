// Central library of "how this feature works" descriptions.
// One source of truth for every info modal across the site so
// tuning copy is a one-file change.
//
// Never use em-dashes in these descriptions per user request.

export interface FeatureDescription {
  key: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

export const FEATURE_DESCRIPTIONS: Record<string, FeatureDescription> = {
  dashboard: {
    key: 'dashboard',
    title: 'Your dashboard',
    paragraphs: [
      'The dashboard is your home base on Mitype. Everything you can do on the platform lives one tap away from here.',
      'The Daily Spark card at the top surfaces one hand picked creator per day with a personalized icebreaker written for you. The Weekly Prompt card shows the community writing prompt of the week. Below that, the Explore Mitype grid lets you jump into every major feature: Discover, Wave Feed, The Current, Messages, Spotlight, Brand Deals, Collab Board, Meetups, Project Rooms, Small Businesses, and Mi Home Goods.',
      'Whenever a card pulses with a bright ring and a NEW pill, that feed has fresh content since your last visit.',
    ],
  },
  black_sheep_university: {
    key: 'black_sheep_university',
    title: 'Black Sheep University',
    paragraphs: [
      'Black Sheep University is Mitype\'s creator education program, included with your membership. Its masterclasses are designed to help creators build success on the other networks they use, not only on Mitype.',
      'Each masterclass is organized into modules and lessons, with a progress tracker and the freedom to move between lessons at your own pace. New masterclasses are added over time.',
      'Lesson content stays inside Mitype. There is no download option, and lessons carry a faint watermark of your own account so the content stays traceable if it is ever shared outside the app.',
    ],
  },
  discover: {
    key: 'discover',
    title: 'Discover',
    paragraphs: [
      'Discover is where you find people to connect with. Every creator on Mitype is here, ranked by how well their craft, city, and interests match yours.',
      'Use the filter panel to narrow by category (Photographers, Musicians, Writers, and 100+ more), by ZIP code or city, or by distance. You can also switch tabs to browse Rooms (public interest hangouts) or Small Businesses in your area.',
      'Tap any profile card to see the person in full. Tap the Message button on their profile to open a connection request. Every message request has to be approved by the recipient before the conversation starts, so nobody gets spammed.',
    ],
  },
  wave: {
    key: 'wave',
    title: 'The Wave Feed',
    paragraphs: [
      'The Wave Feed is a vertical scrolling video feed. Every video is a short creator moment, 60 seconds or less, from someone whose craft overlaps with yours.',
      'Swipe up to see the next video. Double tap the video to like it. Tap the heart to like without the animation. Tap Chat to message the creator directly. Tap Save to download the video to your phone. Tap Skip to hide it from your feed, with a 5 second undo window in case you change your mind.',
      'To post your own Wave video, tap the plus icon in the top right. You can trim the clip, add a caption, pick a category, and even link the video to a Mi Home Goods listing or your Small Business page.',
    ],
  },
  currents: {
    key: 'currents',
    title: 'The Current',
    paragraphs: [
      'The Current is a text based feed. Members drop short posts up to 500 characters, other members reply in threads, and everyone can Echo posts they like (similar to a repost).',
      'The Current has one signature move: rich mention embeds. Type @username, @business-handle, or @goods-listing-id inside your post, and the feed automatically renders a beautiful card for that entity right inside your post.',
      'Posting to The Current requires an active Mitype subscription. Reading is free for everyone.',
    ],
  },
  messages: {
    key: 'messages',
    title: 'Messages',
    paragraphs: [
      'Messages is your inbox for every conversation on Mitype: one on one DMs, group chats with your crew, and public Rooms organized by interest.',
      'Any new conversation from someone you have never messaged before shows up as a Request first. You approve or decline before the thread opens. Approved conversations move to your Conversations list.',
      'Inside any conversation you can send voice notes, share photos, and start one of 14 built in mini games (Would You Rather, Trivia Battle, Chess, Battleship, Word Duel, Pictionary, Story Builder, and more). Every attachment and voice note auto deletes 24 hours after sending.',
    ],
  },
  brandDeals: {
    key: 'brandDeals',
    title: 'Brand Deals',
    paragraphs: [
      'Brand Deals is a marketplace where Mitype small businesses post paid creator briefs and Mitype creators apply.',
      'A subscribed business owner can post a brief with a title, description, budget, timeline, deliverables (Instagram post, TikTok video, blog article, etc.), and location. Subscribed creators browse the open briefs, apply to the ones that fit, and negotiate directly with the business through your existing Messages inbox.',
      'Only subscribed members can post or apply. Mitype introduces the two sides and steps back. Payment happens directly between the business and the creator.',
    ],
  },
  collab: {
    key: 'collab',
    title: 'Collab Board',
    paragraphs: [
      'Collab Board is creator to creator project matching. Post a brief describing what you are building and what kind of creator you need to help finish it. Other subscribed creators browse and apply.',
      'Every brief has a compensation type: Paid, Trade (you help me, I help you), Revenue Share, or Credit. Set your timeline, location preference, and what you are looking for. Applicants send an intro message that opens straight into your Messages inbox.',
      'Great for finding a music video director, an illustrator for a book cover, a stylist for a shoot, or a co host for a podcast episode. Only subscribed creators can post or apply.',
    ],
  },
  meetups: {
    key: 'meetups',
    title: 'Local Meetups',
    paragraphs: [
      'Local Meetups is where Mitype creators meet up in person. Any subscribed member can host a meetup: coffee chats, portfolio review nights, gallery visits, studio sessions, whatever.',
      'Browse upcoming meetups filtered by ZIP code so you only see what is nearby. Tap into a meetup to see the venue, time, host, and current RSVP count. Tap RSVP to lock in your spot. If a meetup has a capacity limit, it fills first come first served.',
      'To host one yourself, tap Host a meetup, fill in the details, and post. Other subscribers in your area will see your event automatically.',
    ],
  },
  projects: {
    key: 'projects',
    title: 'Project Rooms',
    paragraphs: [
      'Project Rooms are shared workspaces for when you have agreed to collaborate with another creator. Instead of scattering the work across DMs, Google Docs, and email, keep everything in one place.',
      'Each Project Room has a title, description, deadline, and a task checklist that both collaborators can add to, check off, or delete. Every participant sees the full picture whenever they open the room.',
      'To start a room, tap Start a project room, enter a collaborator by @username, and set an optional deadline. Only subscribed members can start rooms.',
    ],
  },
  editProfile: {
    key: 'editProfile',
    title: 'Edit Profile',
    paragraphs: [
      'Edit Profile is your control panel for everything about how you appear on Mitype. Add up to 6 photos, write your bio, pick your creative categories, set your city and ZIP, add portfolio links, and answer profile prompts to give your profile personality.',
      'Two important newer sections: Availability toggles (mark yourself as "Available for new work" or "Available for coffee chats" so other creators see it on your profile) and Skill Tags (up to 12 specific tools or specialties like Ableton, Adobe Premiere, 35mm film, Spanish, wedding photography, so other creators can find you in Discover).',
      'Your profile needs a photo to be saved. Everything else is optional.',
    ],
  },
  profile: {
    key: 'profile',
    title: 'Public profile',
    paragraphs: [
      'Your public profile is what everyone else on Mitype sees when they tap your name. It shows your photos, bio, categories, city, prompts, portfolio links, endorsements from other members, your Positivity Score, and your most recent Wave videos.',
      'If you have opted in as available for work or coffee chats, small green pills appear next to your username so people know you are open to hear from them.',
      'Your Positivity Score is an 8 star meter built from anonymous votes by people who have interacted with you. It rewards you for being a good community member.',
      'Between your photos and your Positivity Score you can show up to six Top Friends. They appear as round photos with usernames and only show once they approve your request.',
    ],
  },
  homeGoods: {
    key: 'homeGoods',
    title: 'Mi Home Goods',
    paragraphs: [
      'Mi Home Goods is a peer to peer local marketplace for Mitype members. Furniture, electronics, vintage finds, free stuff, whatever you want to sell or give away.',
      'Every listing can have up to 4 photos, a title, description, condition (New, Like New, Gently Used, Used, For Parts), a price (or Free, or OBO), and your general area. Buyers can save listings, message you through the platform, and meet in person to complete the deal.',
      'Mitype does not handle payment. The platform introduces the two of you, safety guidelines are built in, and the rest is between you and the buyer.',
    ],
  },
  businesses: {
    key: 'businesses',
    title: 'Small Businesses',
    paragraphs: [
      'Small Businesses was built to solve one problem: independent businesses struggle to get discovered and struggle to afford the marketing that big brands take for granted. Mitype turns your small business into a first class citizen on a platform full of real potential customers and creators who can help you grow.',
      'Setup is free. Any Mitype member can build a full business page in minutes: logo, business name, category, services list, hours, contact buttons, social links, physical address (or mark as online only), and upcoming events. Your business appears in Discover for members in your ZIP code and city, so locals find you first.',
      'Every day, one small business gets featured as the Daily Business Spotlight on the Discover page. This is a real free marketing surface seen by every Mitype member on rotation. No ad spend required. Your business rotates in automatically.',
      'Customers can leave recommendations right on your page. This is word of mouth made visible: each recommendation shows up as social proof, and the recommender member gets credit as a trusted voice. Businesses with recommendations get labeled and outrank plain listings in discovery.',
      'Online only businesses are welcome. Etsy shops, Shopify stores, coaches, consultants, online course creators, digital product sellers all show up in Discover just like local shops do. You can toggle the online only badge to signal you serve customers anywhere.',
      'Once your Mitype subscription is active, you unlock the Brand Deals surface from your business page. Post a creator brief with your budget, and Mitype creators apply directly. This is how a small business can get an Instagram Reel, a TikTok, product photography, or written content without paying agency rates.',
      'The goal is simple: give small businesses the discovery, social proof, and creator access that big brands buy. All in one place, all built into the same platform your customers are already on.',
    ],
  },
  subscription: {
    key: 'subscription',
    title: 'Subscription',
    paragraphs: [
      'Your Mitype subscription unlocks the entire earning and collaboration layer of the platform: posting to The Current, applying to Brand Deals, using the Collab Board, hosting or RSVPing to Meetups, starting Project Rooms, and opting in to the Founders 50 referral program.',
      'Your subscription is $5/month, billed starting the day you subscribe. Cancel anytime through PayPal.',
      'The Founders 50 is our referral program. Opt in on this page and your profile share link becomes a tracked referral link, with every signup listed on your Mi Referrals page. If you opt out or your subscription payment lapses, you are removed from the program.',
    ],
  },
  moments: {
    key: 'moments',
    title: 'MI Moments',
    paragraphs: [
      'MI Moments is a full screen photo carousel for members. Photos from the whole Mitype community spin past on a 3D carousel, mixed together, and every photo is shown before any repeats.',
      'Swipe left or right to move through photos. Double tap a photo to like it, and double tap again to unlike. Tap the username on a photo to visit that profile. Tap the plus at the bottom to post your own: crop and zoom it, add a filter, adjust the brightness, then share. There is no limit on how many you post.',
      'You can delete your own photos any time. Tap the flag to report a photo that does not belong. Tap the X to leave.',
    ],
  },
  bookClub: {
    key: 'bookClub',
    title: 'The Book Club',
    paragraphs: [
      'The Book Club is a reading room for Mitype members. Books written by members sit on a 3D ring in the middle of the room. Swipe or drag to spin it, one book at a time. The author of the book in front shows up as a small hologram with their photo, title and Mitype username.',
      'Tap a cover, a title, a summary or an author name to see more. Tap About the author for their page. Tap Buy to open the seller in a small window. Mitype takes no cut and never handles payment, and links marked affiliate may earn the author a commission.',
      'Recommend a book you like, and add it to your Reading now, Want to read or Finished shelf. Your shelves show on your profile. Books recommended by your Top Friends are highlighted. You get an alert when a Top Friend adds a book or recommends one. Switch the room between night and day from the Browse menu.',
      'For authors, the Book Club is free promotion. Add your book and it goes on the ring in front of every member automatically, no matter where you sell it. Amazon, Barnes and Noble, Bookshop.org, Etsy, your own website and other stores all work. Only you can edit or remove your books and your author page.',
    ],
    bullets: [
      'To add a book: open the Book Club and tap Add your book. Upload a cover, enter the title, pick a category, write a short summary, paste the link to where it is sold, and add the price if you like.',
      'Tap Preview to see your card, then Put it on the shelf. It appears on the ring right away.',
      'To fill in your author page: tap About the author, then Edit my author page. Add your photo, name, title and bio, plus an Amazon author page link if you have one. Members see it whenever your book is in front.',
      'To change or remove a book: tap Manage on your card. You can edit it, hide it from the room, or delete it. Other members cannot change your books.',
      'Who is told about a new book: your first book sends a notification to every member. For later books, a switch on the Add your book screen, Tell every member, decides. Switched on, every member is notified (once every 24 hours). Left off, only members you are in approved messaging with are notified.',
      'To promote a book: tap it, then tap Promote this book. You get your link, ready-to-paste posts for The Current, social media and messages, and one-tap copy.',
      'To see how your book is doing: open My books and stats for views and clicks.',
      'To buy a book: tap Buy. The seller opens in a small window. Mitype takes no cut and never handles payment.',
      'To keep track of your reading: tap a book, then add it to Reading now, Want to read or Finished, or tap Recommend.',
    ],
  },
  notifications: {
    key: 'notifications',
    title: 'Phone notifications',
    paragraphs: [
      'Phone notifications let Mitype alert you when other members interact with you, even when the app is closed. They are free and you can turn them off any time.',
      'To turn them on, open the menu and switch on Phone notifications, then allow notifications when your phone asks.',
      'On an iPhone, first add Mitype to your Home Screen: tap the Share button in Safari, choose Add to Home Screen, then open Mitype from the new icon. On Android it works right from your browser.',
    ],
  },
  topFriends: {
    key: 'topFriends',
    title: 'Top Friends',
    paragraphs: [
      'Top Friends lets you show up to six of your closest friends on your profile. Each friend appears as a round photo with their username, in a block just above your Positivity Score. Tap any friend to open their profile.',
      'Nobody can be listed without saying yes. When you add someone, they get a Top Friends request in their notifications. If they approve, they appear on your profile. If they deny, you get a notification letting you know the request was denied, and you are free to try again later.',
      'Top Friends is a members only feature, so both people need an active subscription.',
    ],
    bullets: [
      'To add a friend: open the menu, tap Top Friends, search a username, and tap Send request.',
      'To answer a request: open the notification or the Top Friends page and tap Approve or Deny.',
      'To change the order: use the up and down arrows next to each friend. The first friend shows first on your profile.',
      'To remove someone: tap Remove next to their name. A pending request can be cancelled with Cancel.',
      'If you are listed on someone\'s profile and want off, open the Top Friends page and tap Remove me. They are told a spot opened up.',
      'You can have six spots in total. Requests that are still waiting count toward the six.',
    ],
  },
  profileBanners: {
    key: 'profileBanners',
    title: 'Profile banners',
    paragraphs: [
      'A profile banner is a wide photo across the top of your profile. Your profile color fades smoothly into it, so it looks right on any theme.',
      'Choose from the library, which has more than 80 high quality banners from city skylines and countries to mountains, beaches and night skies, or upload your own. When you upload, drag to position and zoom, and the banner stays sharp on phones, tablets and desktops. Photos at least 1600 pixels wide look best, and anything under 800 pixels wide is not accepted.',
      'Want a place that is not in the library yet? Send a direct message to the official Mitype profile with your suggestion and it can be added to the catalog.',
    ],
    bullets: [
      'Go to Edit Profile and find Profile banner at the top.',
      'Tap Choose from library, pick a category, then pick a banner. Or tap Upload your own to use your own photo.',
      'Tap Save at the bottom of Edit Profile to publish it.',
      'You can change or remove your banner any time.',
    ],
  },
  positivityScore: {
    key: 'positivityScore',
    title: 'Positivity Score',
    paragraphs: [
      'The Positivity Score is an 8 star meter on every profile. Other members can give you a positivity vote, and each vote fills half a star. Sixteen votes fill the whole bar.',
      'Votes are anonymous. Nobody, including you, can see who voted. You can vote once per member by tapping the stars on their profile, and you cannot vote for yourself.',
      'When a member reaches sixteen votes their profile reads Voted highly positive.',
    ],
  },
  spotlight: {
    key: 'spotlight',
    title: 'Spotlight',
    paragraphs: [
      'Spotlight is the portfolio surface of Mitype. Members feature their strongest work here and other members browse for inspiration or to hire someone.',
      'Every Spotlight card links to that creator profile. Use it to discover who is doing the kind of work you want to do more of, then reach out.',
    ],
  },
  rooms: {
    key: 'rooms',
    title: 'Rooms',
    paragraphs: [
      'Rooms are public group chats organized by interest. Film geeks, beat makers, plant parents, indie filmmakers, and dozens more. Anyone can join any Room.',
      'Every Room has a daily prompt to keep conversation alive. Room moderators can pin messages, remove content, or update the prompt.',
      'To find Rooms, tap "Looking for a room to join?" on Discover. To create a Room, use the plus icon in Messages.',
    ],
  },
  miReferrals: {
    key: 'miReferrals',
    title: 'Mi Referrals',
    paragraphs: [
      'Mi Referrals is your CMO leaderboard. Every profile created on Mitype through your personal share link (mitypeapp.com/?ref=@yourhandle) is tracked here automatically.',
      'You will see each referred user by their username, when they joined, and whether they are currently subscribed to Mitype or not yet subscribed. That is the complete scope of user data you have access to on the platform. You cannot see any user outside of the ones you brought in.',
      'To grow your leaderboard, share your personal link wherever you post: TikTok bio, Instagram Story swipe-ups, X profile, YouTube description, DMs. Anyone who lands on Mitype through that link and creates a profile gets automatically attributed to you.',
      'Attribution is set once at signup and is permanent. If someone lands on your link but does not sign up right away, they still have a 30 day window before the attribution expires. Once they create a profile with your link active, they belong to your referral list forever.',
    ],
  },
  admin: {
    key: 'admin',
    title: 'Admin Control Center',
    paragraphs: [
      'The Admin Control Center is your operator dashboard. Only accounts with the is_admin flag can see it or reach the URL.',
      'Four tabs: All (every user account), Subscribed (active + trialing subscribers), Unsubscribed (everyone else), and Founders 50 (opted in members). Each tab shows a total count.',
      'Tap any user row to jump straight to their public profile. Use the search box to find a specific username fast.',
    ],
  },
};
