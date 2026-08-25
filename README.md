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
npm run db:backfill          # fill timezone and coordinates on older trips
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
| POST | `/documents/upload` | presigned URL for one attachment, see Documents |
| GET | `/documents/{id}/link` | a five minute URL the system browser can open |
| GET | `/documents/{id}/file` | token in the query string, redirects to a signed read |
| GET | `/weather?tripId=` | cached daily forecast, empty outside the 10 day window |
| GET | `/photos?city=&country=` | hero preview for the creation flow, no download ping |
| PATCH DELETE | `/documents/{id}` | |
| POST | `/plan/suggest` | NDJSON, deals 6 to 8 verified places for one day |
| POST | `/plan/arrange` | NDJSON, sequences the picks around the day's booked items |
| GET PATCH | `/plan/session` | the active plan for a day, and ending one |

### Auth

Clerk is deferred. The API is gated by a shared bearer token and every row
belongs to one seeded owner. The token ships inside the app bundle, so it is
extractable from any build. It exists to keep the database from being world
writable, nothing more. Do not put anything sensitive behind it. See
`api/src/lib/auth.ts` and `src/lib/api.ts`.

### The timezone rule

Every item time and date is destination-local and stored naive. Nothing
converts one on its way to a screen. "15:19" on a Kyoto trip reads 15:19 in
Kyoto, in Virginia, and in the air between them, because it is a fact about the
trip rather than about the reader.

`trips.timezone` is the single exception and it is not a display value. It is
an IANA zone resolved once when the trip is created, from the same Open-Meteo
geocode that supplies `latitude` and `longitude`, and it exists so a wall clock
time can be turned into a real moment for scheduling a notification. Formatting
anything through it is a bug.

Trips created before this landed have none of the three. `npm run db:backfill`
fills them in and is safe to run repeatedly. A trip that still has no zone
falls back to device local scheduling and shows no weather, so the gap
degrades rather than breaks.

### Documents

Attachments are PDFs and images, up to 20 MB, stored in Vercel Blob and listed
under OTHER DOCUMENTS on Trip Detail.

The bytes never pass through the API. A Vercel function cannot accept a request
body over 4.5 MB, so `POST /documents/upload` returns a presigned PUT URL
instead, scoped to one pathname, one content type and the size cap, and the
device uploads straight to Blob. The constraints ride inside the signed URL, so
Blob enforces them itself.

Presigned rather than the Blob SDK's own client upload flow, because that needs
`@vercel/blob/client` on the device and that package imports `undici` and
`node:crypto`. It does not bundle under Metro. A signed URL is just a URL, and
`expo-file-system` streams the file to it from disk with progress.

The store is private, and nothing about a document is readable from a URL
alone. Opening one is two short lived steps:

1. The app calls `GET /documents/{id}/link` with its usual bearer token and
   gets back a URL to `/documents/{id}/file` carrying a signed token, good for
   five minutes.
2. The browser opens that URL. The `/file` route checks the token, then
   redirects to a five minute signed read of the private blob.

The token exists because the system browser cannot send an Authorization
header, which is the hole that public blob storage would otherwise paper over.
It names one document, expires in five minutes, and is signed with the API key,
so it cannot be forged or edited into a token for a different document. Every
failure on `/file` is the same 404, so probing it reveals nothing.

This is not per user auth and does not pretend to be. It is what stops an
attachment being world readable to anyone who learns its URL, so a leaked link
is worth five minutes and one file rather than permanent access to a passport
scan.

Preview is `expo-web-browser`, which on iOS is SFSafariViewController: native
PDF and image rendering with the system's own share button. The intended
QuickLook module does not exist. There is none in the Expo SDK and the
community `expo-quick-look` package is not published to npm. `openDocument` in
`src/lib/documents.ts` is the only place that would have to change if one ever
ships.

Deleting a document deletes its blob, and deleting a trip deletes the blobs of
every document on it. Both run after the row is gone and neither can fail the
request, because an orphaned blob costs money while a row that will not delete
costs the user their patience.

### Notifications

All local, scheduled on device with `expo-notifications`. There is no push
infrastructure and none is needed: everything Drift has to say is knowable in
advance from the itinerary.

`src/lib/schedule.ts` decides what fires and when, and is deliberately pure and
free of `expo-notifications` so the trigger matrix can be read and tested on
its own. `src/lib/notifications.ts` is the thin layer that hands the result to
iOS. `NotificationSync` rebuilds the whole schedule whenever trips or items
change and again on foreground, because a schedule also goes stale when
midnight passes or the phone crosses a timezone and nothing in the app happens.

Cancel and reschedule everything, rather than diffing. The schedule is small
and a diff would have to be right about every edit and deletion to avoid
leaving a notification behind for an item that no longer exists.

Which clock a notification uses depends on where the user is standing:

| | |
| --- | --- |
| Eve of departure, 18:00 | device local, the user is still at home |
| 3 hours before the first departure | device local, same reason |
| Morning of each in-trip day, 08:00 | destination local |
| 45 minutes before a timed item | destination local |

Departure day is the seam between the two, and it is worth knowing why two
things are missing there. There is no morning summary on day one, because
08:00 at the destination is the evening before back home and it would land an
hour after the eve notification. The departing item gets no 45 minute reminder
either, because it already has the departure one on the clock the user is
actually reading.

Days with more than six timed items get the morning summary and no per item
reminders. iOS also keeps at most 64 pending local notifications per app, so
the plan is sorted by time and truncated to the soonest 64.

There is deliberately no `expo-notifications` entry in `app.json`, and adding
one breaks the iOS build. Its config plugin sets the `aps-environment`
entitlement unconditionally and offers no way to opt out, so the build fails
against a provisioning profile with no Push Notifications capability, and it
would claim an entitlement backing no code. The module is still a dependency
and still autolinked: local scheduling needs no entitlement. Restore the plugin
only alongside real remote push, enabling the App ID capability and
regenerating the provisioning profile in the same change, or when Android
ships, since the Android half carries the notification icon and colour.

That profile regeneration already cost three failed builds. Enabling a
capability on the App ID invalidates every provisioning profile issued before
it, so builds keep failing on "Provisioning profile doesn't include the Push
Notifications capability" even after the plugin is removed again, and
`--clear-cache` does nothing because the stale profile is the problem rather
than the app's entitlements. If you see that error and the plugin is not in
`app.json`, regenerate the profile with `eas credentials` before changing any
code. `src/lib/notifications.ts` says the same thing at the point
someone would undo it.

Permission is requested on first trip creation, not on first launch, because
asking before there is a trip is the fastest way to a permanent no. The master
toggle lives in the profile sheet under PREFERENCES, and a denied permission
turns that row into a link to iOS Settings rather than a switch that silently
does nothing.

### Maps handoff

An item with an address gets one dim pin at the right of its row, which opens
Apple Maps at that address. An item without one gets nothing, because an
affordance that opens an empty search is worse than no affordance.

`ListRow` gained an `action` slot for it rather than a second row component.
`placeId` is reserved for the planner and is not usable yet: Apple Maps takes a
query string rather than an opaque id, so `locationOf` in `src/lib/maps.ts` is
the single place that has to learn about place ids when the planner starts
supplying names or coordinates with them.

### Weather

Open-Meteo, fetched server side and cached per trip in Postgres for six hours,
so there is one shared cache rather than one per device. The client never calls
the provider.

Shown only on Trip Detail, as one dim temperature for the selected day at the
calendar strip boundary. Celsius is stored and Fahrenheit is a display
conversion from the device locale, so there is no unit setting.

Weather never shows a placeholder, never blocks anything, never surfaces an
error and never appears on Home. A day outside the 10 day window, a past day, a
trip with no coordinate, an unreachable provider and airplane mode all render
nothing at all.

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
src/lib/             derived trip state, dates, icons, the lock, the scheduler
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
| `SheetField` | one form row, micro-label above the value, hairline below, optional right `accessory` |
| `PillButton` | the white pill that commits a sheet, plus `outline` and the `dashed` Add slot |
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
5. Trip companion: the timezone rule, structured items, document attachments,
   local notifications, weather, Maps handoff. Done. Live Activity is the
   remaining piece of that package and is not started, because it needs a
   native widget extension target rather than JavaScript.

Real auth behind the sign in screen is still deferred with Clerk. The profile
sheet is no longer a pure stub, it carries the notification toggle, but it has
no account in it until Clerk lands.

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
