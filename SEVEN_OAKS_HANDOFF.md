# Seven Oaks Social Club: handoff

Paste this into a new chat to keep working on Seven Oaks, the 3D social club inside Mitype.

## Who and where
- Owner: Ledrue Williams, Mitype username @yasom, the only admin.
- Live site: https://www.mitypeapp.com. The club is at /lobby.
- Project folder on the Mac: `/Users/ledruewilliams/Documents/mitypee`. There is no GitHub link; work from the local folder.
- The club is admin only while `LOBBY_LIVE = false` in `app/lib/momentsFlags.ts`. Nobody else can open it or see the menu entry and dashboard card. To launch for everyone, set it to `true` (also opens `app/api/lobby/ice`).

## Working rules (keep these)
- Do not commit or push, and do not run SQL against Supabase. Give any SQL as a file for me to run. At the end of a change, give me the git commands to push (`git add ...`, `git commit -m ...`, `git push`).
- Ignore the referral link SQL process in CLAUDE.md unless I name a profile.
- User facing copy: no dashes, never "free", no subscription mentions, say "for all members of Mitype".
- Put `data-no-swipe-back="true"` on gesture surfaces (the 3D canvas, the joystick).
- Double check work, do not break anything else, fix errors right away.
- No need for progress updates; tell me when there is code to push.
- Security: the git remote URL has a GitHub token in plain text. Rotate it and run `git remote set-url origin https://github.com/mitype/mitype.git`. Never print the token.

## Stack and checks
- Next.js 16.2.4 (Turbopack, read AGENTS.md first), React 19.2.4, Supabase (auth, Realtime presence and broadcast, Postgres), three 0.187, @react-three/fiber 9, drei 10, bvhecctrl (walking and collisions), postprocessing.
- Checks before handing back code: `npx tsc --noEmit -p .`, `npx eslint app/lobby` (only `<img>` warnings are expected), `npm test` (85 tests pass, in `tests/lobby.test.mjs` and `tests/sevenOaks.test.mjs`).
- Lint is the React Compiler rule set (react-hooks 7). What trips it:
  - writing to props or to values returned by hooks inside components (use small module level helper functions, e.g. `setOpacity(mat, v)`, `holdDrink(acts, on)`);
  - calling `Date.now()` or `performance.now()` during render (use `useState(() => ...)`);
  - `useMemo` dependency lists that are not simple names;
  - calling setState synchronously in an effect body (do it in callbacks, timers or promise `.then`);
  - a plain handler that writes to a ref after an effect that used the same ref ("value used previously in an effect"): define those handlers before the effects, or route the write through a module helper.
- SiteNav and dashboard have older lint errors unrelated to the club; leave them.
- Visual testing: a production style check works well with Claude in Chrome on the live site (I am logged in). For local renders, a scratch copy of the app with a smoke page that mounts `LobbyScene` directly is handy; in development builds `window.__devCam = [x, y, z, tx, ty, tz]` holds the camera still, and `window.__lobbyScene` exposes the scene. These hooks are stripped from production.

## How the club is built (app/lobby)
- `page.tsx`: access check (active member, admin while not live), blocked users, saved look, loads `LobbyScene` lazily. Loading screen shows the neon seal.
- `LobbyScene.tsx`: the hub. Canvas, HUD, chat, voice, games, and all Seven Oaks social logic (toasts, person card, Club menu, trivia, perks, cups, drink menu, staff cues, first visit, places to walk to).
- `Club.tsx`: the room (stage, LED wall, bar, lounges, planters, neon seals, colliders). `clubLayout.ts`: positions and sizes (ROOM, STAGE, BAR, LOUNGES, PLANTERS, SEATS). `clubTextures.ts`, `atriumTextures.ts`: canvas textures (welcome screen with neon seal).
- `ClubExtras.tsx`: topic tables and cards, private booth signs, bowling leaderboard board over the lanes, trivia board in front of the LED wall, first visit guide (beacons and floor chevrons), plant bed lights.
- `ClubStaff.tsx`: the staff. DJ Neo (robot DJ, name tag hides during trivia), Bunny the bartender (Louise model recoloured: warm skin, black hair with a rounded long hair piece on the head bone, wine jacket, curvier figure by moving rest pose vertices), the host (Josh model in a black tuxedo, `HOST_SPOT` inside the door). Cues: `staffWave`, `staffSay` (speech bubble), `staffServe`.
- `clubVoice.ts`: spoken lines with the device's built in voices (British male for the host, natural female for Bunny; ranks Natural, Premium and Enhanced voices; waits for the first tap). Quiet mode silences it.
- `LocalPlayer.tsx`: you (first person, walking, sitting, drinks, tap to walk, tap a person, walk to a place and turn to face it, look studio camera and fill light). `LookLayer.tsx`: drag to look, tap, pointer lock and crosshair click.
- `RemotePlayers.tsx`, `Character.tsx` (Mixamo figures, recolouring via `paintPart`/look, held drinks), `Avatar.tsx`, `Social.tsx` (name tags with earned colours, bubbles, chat, mic).
- `useLobbyChannel.ts`: Supabase Realtime per instance (`lobby-1`, `lobby-2`...). Presence carries `{ joined_at, look, cups }`; broadcast `pose` (movement) and `game` (games, chat, voice signalling, trivia, waves, invites). Announces arrivals after the first 3 seconds.
- `lobbyVoice.ts`: peer to peer WebRTC proximity voice; private booths wall voices off (no audio is even sent across a booth wall); mute, quiet mode.
- Games in `games/` (chess, checkers, pool, darts, bowling) with `gameStore.ts`; `games/results.ts` works out wins and bowling scores for perks and the leaderboard.
- Pure logic with tests: `clubEvents.ts` (Friday nights), `clubPerks.ts`, `socialMath.ts` (booths, topic tables, guide, tap picking), `trivia.ts`, `clubCups.ts`, `avatarLook.ts`, `lobbyMath.ts`.
- UI pieces: `ClubSocial.tsx` (toasts, person card, Club menu with Friday night, Invite, Perks, Leaders, quiet mode, drink menu, host's first visit card), `TriviaGame.tsx` (round clock, answers, panel), `LookStudio.tsx`, `CupsLayer.tsx`, `MusicControls.tsx`. Styles in `lobby.css` (`.so-*` classes for Seven Oaks).
- Logo: `sevenOaksLogo.ts` (canvas neon seal), `public/seven-oaks/` (seal.svg, seal-neon.svg, mark.svg). Menu entry "Seven Oaks" in `app/components/SiteNav.tsx`; dashboard card in `app/dashboard/page.tsx`.

## Features (what members get)
- Entry: the host welcomes you by name (bubble and voice); first visit: neon flickers on, welcome card, gold beacons to the bar, stage and games. "@name entered the club" pop-ups when others arrive.
- Look studio: 10 characters, colours, earned name tag colours (gold, emerald) and neon colours. Saved in auth `user_metadata.lobby_look`.
- Bunny's bar: greets you at the counter ("Hola @name! What will we be having to drink today?"), drink menu (coffee, lemonade, sparkling water, Seven Oaks Old Fashioned when earned). She pours, the cup slides along the counter, you pick it up; put it down and it stays on the nearest table, the counter or the floor (up to 3 cups, everyone sees them).
- Tap a person (or aim and click): card with photo, bio, shared categories, Message (opens Mitype messages, starting a request like the profile page), Wave, Invite to play, View profile, Mute, Block, Report (stored in `blocked_users` with a reason, and blocks).
- Club menu: Friday Night at Seven Oaks (Fridays 7 PM Pacific: trivia on the stage, then the bowling tournament and DJ night with DJ Neo; Remind me), Invite friends (sends a Mitype message to approved conversations), Perks progress, Bowling leaders, Quiet mode.
- Trivia: questions on the big screen, answer on your screen, faster right answers score more. Auto rounds on Friday trivia night; anyone can start one any time.
- Perks: neon colours (3 days visited), gold tag (5 games), emerald tag (3 wins against members), the Old Fashioned (10 days). Weekly bowling champion gets a gold star tag.
- Topic tables with weekly topics and daily starter questions; private booths (two lounges and two game room booths); plant bed uplights.
- Moves (wave, clap, cheer, dance), sit anywhere, chat bubbles, proximity voice, music with DJ booth visualiser.

## Data
- `supabase-seven-oaks.sql` (already run): tables `seven_oaks_stats`, `seven_oaks_bowling`, `seven_oaks_reminders`; functions `seven_oaks_visit()`, `seven_oaks_game(p_won, p_bowling)`, `seven_oaks_board()`, `seven_oaks_week_start()`, `seven_oaks_send_reminders()` (service role only). The leaderboard week runs Friday 7 PM to Friday 7 PM Pacific.
- Reminders: `app/api/cron/seven-oaks-reminders/route.ts`, scheduled in `vercel.json` (`*/15 0-4 * * 6` UTC), sends about 15 minutes before 7 PM Pacific (notification row plus phone push).
- Uses existing tables: `profiles`, `blocked_users`, `conversations`, `messages`, `matches`, `notifications`, `subscriptions`.
- Assets: `public/lobby/characters/*.glb` (Mixamo, meshopt quantized: positions are normalised, so read rest positions with `getVertexPosition`), `public/lobby/anims/`, `public/lobby/music/`. `lobby-assets/` is git ignored (tools, `tour/_to_delete/`). File deletes are not allowed from the assistant's shell, so unwanted files go to `lobby-assets/tour/_to_delete/`.

## Easy things to change
- Event day, time and parts: `clubEvents.ts`.
- Topics and starter questions: `TOPICS` in `socialMath.ts`.
- Perk goals: `PERKS` in `clubPerks.ts`.
- Drinks: `DRINK_MENU` in `ClubSocial.tsx` and models in `houseDrink.ts` (add the kind to `avatarLook.ts`, `clubCups.ts` and `CUP_BASE`).
- Staff looks, lines and spots: `ClubStaff.tsx`, `LobbyScene.tsx` (greeting text), `HOST_SPOT`, `BARTENDER_SPOT` in `clubLayout.ts`.
- "Take me there" spots and facing: `PLACES` in `LobbyScene.tsx`.
- Booth areas: `BOOTH_ZONES` in `socialMath.ts`.

## Open items
- Multiplayer has only been tested alone. A second test account (admin) would let us test other members' name tags, the person card, waves, invites, arrivals and booth voices. Offer a SQL file to make one.
- Natural voices use built in device voices. On iPhone: Settings, Accessibility, Spoken Content, Voices, English: download Daniel (Enhanced) for UK and Ava (Premium) for US. A voice service (ElevenLabs or OpenAI) was offered and declined for now.
- `MITYPE_VIRTUAL_LOBBY_HANDOFF.md` in the project root is the original planning doc and is out of date; this file replaces it.
- Before launch: set `LOBBY_LIVE = true`, test with several people on phones, check performance on older iPhones.
- Check `git status` in a new chat to see whether the last changes (walk-through fixes, Bunny's rounded hair, plant bed lights) were pushed.
