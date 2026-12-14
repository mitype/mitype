# Seven Oaks two account test notes

Date: Dec 14, 2026. Live site, LOBBY_LIVE = false. Accounts: @yasom (built in browser) and @mitype (Chrome, granted is_admin with supabase-seven-oaks-test-access.sql). Remember to run the revoke line in that SQL file after testing.

## How the test was driven
Plain clicks and key presses barely move an avatar from automation, so two helpers were injected into each page:
- Held keys: dispatch a `keydown` for `KeyW` etc on `document`, wait, then `keyup`.
- Touch taps and drags: dispatch touch `PointerEvent`s on the `.lb-look` layer (a quick pointerdown and pointerup is a tap, pointermove is look).
- Buttons (Play pool, Start, Shoot, answers) were clicked through the DOM.

## Worked
| Area | Result |
|---|---|
| Entry and access | Both accounts open /lobby. Look studio opens for a new account and saves. |
| Host | Welcomes each account by its own name (bubble). First visit card shows for @yasom. |
| Presence | "2 here now" correct on both. |
| Seeing each other | Avatars and name tags show on both sides, moving smoothly. |
| Chat | Message from @mitype appeared on @yasom with sender name. |
| Person card | Tap on a person opens a card (photo, bio, shared categories, Message, Wave, Invite to play, View full profile, Mute, Block, Report). |
| Wave | @yasom wave arrived as "@yasom waved at you" with a Wave back button. |
| Game invite | "@yasom wants to play a game with you" with Go to the games button, which walks you to the lanes. |
| Club menu | Opens, Take me to the stage walks you there, Start a trivia round works. |
| Pool | Both seat at one table (seat names match on both sides), Start from either, break shot, turns pass back and forth correctly in sync. |
| Trivia | Full 8 question round on both accounts. Questions and countdown in sync, faster correct answers score more (134 vs lower for a later answer), wrong answers 0. Final screen: "You finished number 1 of 2 with 557 points." and "number 2 of 2 with 235 points." |

## Problems and suggested fixes
1. Chat bar covers other panels. With the chat box open, its bar sits on top of the game panel (Start, Restart, Leave game) and the person card's bottom row (Mute, Block, Report, View full profile). Fix: hide the chat bar while a game panel or card is open, or lift those panels above it (z-index or bottom offset in lobby.css).
2. The game panel badge read PLAYING as soon as you sat down, even before Start, which looked like the game was running. It actually meant "you are a player" (the other badge is Watching). Fix: badge now reads Player.
3. Person card opens late on remote taps. A tap on a distant avatar did nothing, and the card appeared a few seconds later after another tap. Likely the pick range or frame throttling. Worth testing on a real phone; if range is the cause, show a hint such as "Walk closer to see their card".
4. Game room is very dark. Pool room, darts wall and private booth areas are nearly black away from the lamps, so signs and people are hard to see. Suggest raising ambient or fill light in the game room.
5. Play buttons flicker while walking past tables (Play chess, Play pool, Watch appear and disappear). Acceptable, but consider a short delay before showing them.
6. Trivia end screen only shows your own placement ("number 1 of 2 with 557 points"). Suggest also naming the winner and showing the top 3 so everyone sees who won. The invite toast for a game was seen only when not already seated; not checked whether it shows while already in a game.
7. Automation note, not a user issue: background tabs throttle the 3D loop, so each browser must be in front for movement and screenshots.

## Not yet tested
Chess, checkers, darts, bowling (Lane 2 lobby opened and showed Start and Leave game with open seats, but no second player joined), drinks from Bunny, sitting, Moves, private booth voice walls (needs real microphones), Message button, Block and Report (should be undone after testing), arrival pop-ups, perks and leaderboard after games, invite while already in a game.

Cleanup after testing: run the revoke line in supabase-seven-oaks-test-access.sql so @mitype is no longer an admin. The test also left small records in the real database (visit counts, a pool and trivia result for both accounts).

## Fixes built from this test (not yet pushed)
- Chat box moves to the top whenever a game panel or person card is open (Social.tsx, LobbyScene.tsx, lobby.css).
- Game badge reads Player or Watching (games/GameHud.tsx).
- Trivia results show the top three with points under your own placement (TriviaGame.tsx, lobby.css).
- Plant beds: removed the glowing beam tubes that read as a line of light. Each bed now has a soft warm spill over the soil, the corner pucks stay, and on high quality a real spotlight washes up through the leaves, the ceiling and the wall behind (ClubExtras.tsx). Review on a phone and a computer after the push.
- Game room lighting: one more wide soft fill on high quality, brighter single light on low quality (games/Games.tsx).

## Checks run
tsc: no errors. eslint app/lobby: 0 errors (only the expected img warnings). npm test: 85 of 85 pass.

## Still to test by hand after the push
Bowling and chess with two players, darts, Bunny's drinks and cups, sitting, private booth voice walls with real microphones, Message, Block and Report, perks and leaderboard after games, and how the new plant bed lighting looks.

## Official Mitype host (added)
- The @mitype avatar now walks Seven Oaks at all times (`mitypeNpc.ts`, `ClubMitype.tsx`). Its route comes from the clock, so everyone sees it in the same place. It is not a real session: no network traffic, no voice, and it is skipped by the voice driver.
- Set lines only (no AI): replies to nearby chat by keyword, welcomes people who walk up, joins your dance, toasts when you hold a drink, answers waves and play invites. Message on its card goes to the real @mitype account. Mute, Block and Report are hidden for it.
- Hidden for the @mitype account itself, and for anyone who blocked it.
- Not yet seen in a browser: check the walk path clears the furniture, the card opens on tap, and replies show in chat.

### Mitype host live test (from @yasom)
Worked: appears and walks, greets and waves, keyword replies in chat, card (Mute/Block/Report hidden), Wave reply, Invite reply. Fixed after the test: reply range raised from 6 m to 10 m, join/greet ranges raised, and Mitype now stays put for 12 s on your screen after you tap, wave, invite or chat to it. Dance join and drink toast not yet seen live.
