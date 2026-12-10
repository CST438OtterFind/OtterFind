# OtterFind app code

The map, the listings, the messages and the routes for the OtterFind app. This folder is an npm workspace of the Expo app
at the repo root, so install and run everything from the root. See the root `README.md`.

## What you can try

Signed out:

- See the campus map with a marker for each building. The buildings come from the API.
- Choose **East Campus**, or drag over to it, to see its streets and parks in place of the main campus buildings.
- Drag and zoom. The map stops at the campus limit, and everything off campus is shaded.
- Choose a building, search for one, or tap the map to drop a pin. Tapping off campus is refused.
- Signed in, open someone else's listing and choose **Message** to start a conversation, or open **Messages** in
  the header to see your inbox and reply. Your own listings have no **Message** button.

With the test account, as described in the root `README.md`:

- See every listing, newest first, with its age.
- See every saved pin on the whole-campus map, colored by age.
- Open a listing to see its details and a map centered on its pin.
- Name a dropped pin and save it. It's still there after a reload.
- Delete your own listing.

## Pages

| URL | Page | API call |
|---|---|---|
| `/` | Listings when signed in, otherwise the sign-in page in the root `App.tsx` | `GET /api/items` |
| `/map` | The whole-campus map. `?item=42` centers it on that listing | `GET /api/buildings`, `GET /api/items` |
| `/items/42` | One listing | `GET /api/items/42` |
| `/messages` | Your conversations, most recent first | `GET /api/conversations` |
| `/messages/<id>` | One conversation, with a box to send a message | `GET /api/conversations/{id}`, `GET` and `POST /api/conversations/{id}/messages` |

## Test it

From the repo root:

```bash
npm run typecheck
npm test                 # logic tests
npm run test:coverage    # the same, and fails under the coverage threshold

npx playwright install chromium    # first time only
npm run e2e                        # needs the compose.e2e.yml stack running
```

The Playwright tests cover the web client. They don't run on Android, so check Android by hand.

## How the code is organized

| Path | What it holds |
|---|---|
| `src/app/` | Screens. Expo Router turns each file into a route |
| `src/lib/api.ts` | The one module that calls the API. Add new endpoints here |
| `src/lib/session.tsx`, `src/lib/tokenStore.ts` | Who's signed in, and where the access token is kept |
| `src/features/listings/` | The listing screens, the save form, and how ages are worded |
| `src/features/map/campus.ts` | The campus limits and the pin rules |
| `src/features/map/mapData.ts` | Colors, and converting data to GeoJSON for the map |
| `src/features/map/CampusMap.web.tsx` | The map on web (`maplibre-gl`) |
| `src/features/map/CampusMap.native.tsx` | The map on Android (`@maplibre/maplibre-react-native`) |
| `src/features/map/MapScreen.tsx`, `MapPanel.tsx` | The screen around the map, shared by both platforms |
| `src/features/messages/format.ts` | The message rules (1 to 1000 characters) and the times and labels the screens show |
| `src/features/messages/useConversations.ts`, `useConversation.ts` | Loading the inbox and one conversation, and sending |
| `src/features/messages/InboxScreen.tsx`, `ConversationScreen.tsx` | The messaging screens, shared by both platforms |
| `e2e/` | The Playwright test |

## Things to know

- **The two maps differ on purpose.** On web, `maxBounds` limits everything visible, so the web limit
  has padding that lets a phone-sized browser fit the whole campus. On Android it limits only the map's
  center, so Android uses the exact campus limit. The real rule is `isOnCampus` in `campus.ts`.
- **Web needs a worker file.** `npm install` copies it into `public/` at the repo root. Without it the page looks fine,
  but the map never finishes loading.
- **The API has the final say.** The campus check here only gives quick feedback. `CampusBounds.kt` in the
  API makes the real decision, so change both together.
- **Connecting real sign-in:** call `signIn(token)` from `useSession()` with the API's token, where the token's
  subject is the user's ID. Then remove the "Use test account" button from `src/app/index.tsx`.
- **Messaging needs sign-in.** The messaging pages show a sign-in prompt when nobody is signed in. The API decides
  who's in a conversation, and answers 404 for one that isn't yours, so the app shows that message as it is.
- **Messages update by polling, not push.** While a conversation or the inbox is on screen, `usePolling`
  (`src/lib/usePolling.ts`) checks the API every 4 or 15 seconds, and stops while the app or tab is hidden. The
  intervals are `THREAD_POLL_MS` and `INBOX_POLL_MS`. Instant delivery would need WebSockets or server-sent events.
- **Unread badges.** The API keeps each person's read point per conversation (`conversation_reads`, a message ID).
  An open conversation marks itself read up to the other person's newest message on screen, the inbox shows
  `unreadCount`, and the home page's Messages link checks `GET /api/conversations/unread-count` every 30 seconds
  (`BADGE_POLL_MS`).
- **Credit:** the map data is © OpenStreetMap contributors, and that credit must stay visible.
