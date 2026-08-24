# Drift

iOS travel app. Phase 1 is the UI, running on hardcoded seed data.

## Running it

```
npm install
npx expo start
```

Press `w` for web, or scan the QR with Expo Go on an iPhone.

First launch runs three intro slides and a sign in screen, then the passcode.
Neither sign in button authenticates: Clerk is deferred, so both fall through
to the passcode, which is still the real door. The flag lives in
`src/lib/onboarding.ts`, and `resetOnboarding()` replays it while working on
it. On web, clear `drift.onboarded` from localStorage.

The app opens behind a passcode. Phase 1 uses `0707` (see `src/lib/lock.ts`).
That is a build gate for TestFlight testers, not a security boundary, and Clerk
replaces it in Phase 2.

### Over the air updates

JS-only changes ship with:

```
eas update --branch production --environment production
```

Native changes still need a build. The runtime version uses the `fingerprint`
policy, so the two cannot be confused. A build made before `expo-updates` was
added cannot receive updates at all: the update client has to be compiled in.

Two things about that fingerprint have already cost a wasted publish.

`eas.json` is one of its inputs. Adding `ascAppId` to the submit profile changed
the fingerprint, and the update published against a runtime version no
installed build had. Anything published after an `eas.json` edit reaches nothing
until the next build. That is why `ascAppId` is not in the file: it is only
needed at submit time, and putting it back strands every installed build. Add it
alongside the next build, not before one.

Line endings are the other input. Git checks files out as CRLF on Windows, and a
file that was uploaded to a build as LF hashes differently once it comes back as
CRLF, even when `git diff` is clean. If a fingerprint differs for no visible
reason, compare bytes, not diffs.

Check before publishing, rather than finding out afterwards:

```
eas fingerprint:compare --build-id <the installed build>
```

### Web QA

`npx expo start --web` then open <http://localhost:8081/frame.html>. That page
loads the app in a 402x874 iframe so the layout is measured against real phone
dimensions instead of the browser window. Append the route to the hash to jump
straight to a screen, for example `frame.html#/trip/kyoto`.

Web is for fast iteration only. `BlurView` and Inter metrics render differently
there, so the header pill is worth rechecking on device.

## Checks

```
npm run typecheck   # tsc, strict
npm run lint:copy   # hard rule: no em dashes anywhere
```

## Asset scripts

```
npm run heroes      # process destination photos into assets/heroes
npm run logo        # process the mark into glyph, icon, splash, adaptive icon
```

Both read sources from outside the repo and commit only their output. Rerun
either after changing a source or a mapping. `npm run logo` also writes
`assets/brand/qa-sheet.png`, an ignored file showing the glyph over light and
dark checkerboards plus a magnified small render.

## The API

Next.js on Vercel, Neon Postgres, Drizzle. Lives in `api/`, deployed as its own
Vercel project from that subdirectory.

Production: <https://drift-api-cyan.vercel.app>

```
cd api
npm install
cp .env.example .env.local   # fill in, or `vercel env pull .env.local`
npm run dev                  # port 3000
npm run db:push              # apply the schema
npm run db:seed              # reset to the known trips, fetches heroes
npm run db:studio            # browse the data
```

Routes, all under `/api` and all requiring `Authorization: Bearer <key>` except
health:

| Method | Path | |
| --- | --- | --- |
| GET | `/health` | unauthenticated, checks the database |
| GET POST | `/trips` | list with items and documents, create |
| GET PATCH DELETE | `/trips/{id}` | items and documents cascade on delete |
| GET POST | `/trips/{id}/items` | date is validated against the trip range, `time` may be empty |
| PATCH DELETE | `/items/{id}` | |
| GET POST | `/trips/{id}/documents` | |
| GET | `/photos?city=&country=` | hero preview for the creation flow, no download ping |
| PATCH DELETE | `/documents/{id}` | |

### Auth

Clerk is deferred. The API is gated by a shared bearer token and every row
belongs to one seeded owner. The token ships inside the app bundle, so it is
extractable from any build. It exists to keep the database from being world
writable, nothing more. Do not put anything sensitive behind it. See
`api/src/lib/auth.ts` and `src/lib/api.ts`.

### Hero photos

New trips get a photo from Unsplash, cached on the trip row so a destination is
fetched once. Three Unsplash rules are load bearing and must not be dropped,
because production rate limits depend on them: hotlink the original URL, ping
the download endpoint when a photo is used, and show the photographer and
Unsplash credited and linked. `HeroCreditLine` is that credit, not decoration.

Fetched photos are not curated, so `PHOTO_SCRIM` in `src/theme/gradient.ts`
darkens every hero into the app's register. Without it a bright daytime result
wrecks the look and bleeds colour into the frosted header pill.

The bundled photos in `assets/heroes` remain as an offline fallback.

## The marketing site

The same Vercel project serves the public pages at its root: the one page
marketing site, plus `/privacy`, `/support` and `/terms`, which are the three
URLs App Store Connect asks for. The API routes are untouched by it, and the
CORS middleware still matches `/api/:path*` only.

```
api/src/site/         tokens, config, the web twins
api/src/app/page.tsx  the one page
api/src/app/site.css  the whole stylesheet
```

Four things are worth knowing before editing it.

`api/src/site/tokens.ts` is the app's design system, copied by value. Nothing
in the site imports from the app, because that project builds from `api/`
alone, so the two can drift. If a colour or a size stops matching
`src/theme/`, fix it there and nowhere else: the stylesheet reads custom
properties generated from that file.

The showcase blocks are hand built web twins of `ListRow` and `CalendarStrip`
at the app's own metrics, not screenshots and not react-native-web. They are
meant to survive being held up next to a device. They are also announced to
screen readers as a single image, which is both honest and what keeps the
app's dimmer tints out of the contrast audit.

`api/src/site/config.ts` holds the domain, the contact address and a `features`
flag per section that describes something the app does not ship yet. The ticket
showcase and the paste a confirmation column are off. Turn one on when the
feature is live in the App Store build, not before.

The privacy policy describes Clerk sign in and AI extraction of pasted
confirmations. Neither has shipped yet, and the page is live saying they have.
Ship both, or edit the page.

Local run, after `npm run build` in `api/`:

```
cd api
npx next start --port 3300
```

## Layout

```
api/                 Next.js API, its own package and deployment
app/                 routes (expo-router)
  index.tsx          home, or the empty state when there are no trips
  trip/[id].tsx      trip detail
  trips.tsx          the VIEW ALL destination
src/theme/           colors, type scale, layout constants, the easing gradient
src/components/      shared UI, see below
src/lib/             derived trip state, date helpers, icon mapping, the lock
src/data/            store (API with bundled fallback), seed data, types
```

`useTrips()` in `src/data/store.ts` is the single data entry point. It reads
from the API and shows nothing else. There is no fake-data fallback: inventing
trips means a user cannot tell which of them are theirs, which is the exact
problem it used to cause. The bundled seed is still in the repo but is reachable
only with `__DEV__ && EXPO_PUBLIC_USE_SEED=1`, and `__DEV__` is false in a
production build, so Metro strips the branch and the seed cannot ship.

It is backed by `TripsProvider`, mounted once in `app/_layout.tsx`, rather than
being per screen state. Writes have to be visible everywhere at once: adding a
trip has to appear on Home without a refetch, and deleting one has to remove it
from Home and All Trips together. Writes are optimistic, and a failed request
rolls the row back and sets `error` instead of leaving the list lying.

Three primitives are shared by every screen and must not be forked per screen:
`HeroPhoto`, `ListRow`, `SectionLabel`.

The input flows share their own set, on the same rule:

| | |
| --- | --- |
| `Sheet` | modal chrome: dimmed backdrop, translucent panel, handle, micro-label |
| `SheetField` | one form row, micro-label above the value, hairline below |
| `PillButton` | the white pill that commits a sheet |
| `InlineCalendar` | scrolled months, `range` and `single` modes, min and max |

Trip creation is `NewTripFlow`, a full-screen two-stage flow (where, then when)
rather than a sheet, and it is the only way to create a trip. It reuses the
destination search and `InlineCalendar`; only the container and pacing differ.
The backdrop crossfades to the destination's own hero on select, which is why
`GET /photos` exists: `UNSPLASH_ACCESS_KEY` is server side only, so the client
cannot do that lookup itself. That preview deliberately does not ping the
Unsplash download endpoint, because the photo is only being looked at. It does
mean a created trip costs two searches, which is another reason to apply for
Unsplash production access before real traffic.

Onboarding pages are rows in a horizontal pager, so each one is given an
explicit pixel width and height. `flex: 1` grows a row along the main axis and
fights its width, and a percentage height has no definite parent to resolve
against, which is what leaves the sign in buttons floating mid screen.

`InlineCalendar` draws the range fill as two half width bars behind each day
rather than one bar per row. That is what lets a range wrap across rows: the
start fills only its right half, the end only its left, and a run gets rounded
ends where it breaks at a row edge or a month edge. `single` mode never draws
a fill at all.

Destination search is stubbed against a local list in `src/data/destinations.ts`
because the API has no destinations route. The TODO there is the swap point.

`HeroPhoto` owns the eased fade from photo to background. The stops follow
easeInOutSine and are passed as colors with a separate evenly spaced
`locations` array. Passing them as locations instead re-maps the curve and
brings back the seam the technique exists to remove.

## Rules

- No em dashes anywhere. Code, comments, copy, commit messages. Enforced by
  `npm run lint:copy`.
- Monochrome. Colors live only in `src/theme/colors.ts`. The hero photo is the
  only source of color in the UI. Anything else with a hue is a bug.
- Trip status, day counts and countdowns are derived from dates, never stored.

## Known gap: offline

The app has no offline behaviour at all. Dropping the fake-trip fallback was
right, but it left nothing in its place: a failed load now shows the empty state
with a dim "You're offline" note rather than pretending there are no trips.

That makes Phase 7 offline-first required, not optional. A phone in airplane mode
is the single most likely moment someone opens a travel app. It needs the active
trip and its documents cached locally, cached data shown when offline, and a sync
on reconnect.

## Phases

1. UI on seed data. Done.
2. Next.js API on Vercel, Neon Postgres, Drizzle, Unsplash heroes. Done, except
   Clerk, which is deferred (see Auth below).
3. Add trip and add item sheets, All Trips, delete actions, onboarding. Done.
4. TestFlight feedback round 1: seed data removed, trip creation moved to a
   full-screen guided flow, discoverability and dead buttons fixed. Done.
   Document attachments are still outstanding, so is real auth behind the sign
   in screen, and so is the profile sheet beyond the stub in
   `src/components/ProfileSheet.tsx`.

## TestFlight

```
npm install -g eas-cli
eas login
eas init                      # writes extra.eas.projectId into app.json
eas build --platform ios --profile production
eas submit --platform ios --profile production
```

Before the first submit, fill in `ascAppId` and `appleTeamId` in `eas.json`
under `submit.production.ios`. The bundle identifier is `com.drift.app`.
`autoIncrement` is on for the production profile, and `appVersionSource` is
`remote`, so build numbers come from EAS rather than from `app.json`.
