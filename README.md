# Drift

iOS travel app. Phase 1 is the UI, running on hardcoded seed data.

## Running it

```
npm install
npx expo start
```

Press `w` for web, or scan the QR with Expo Go on an iPhone.

The app opens behind a passcode. Phase 1 uses `0707` (see `src/lib/lock.ts`).
That is a build gate for TestFlight testers, not a security boundary, and Clerk
replaces it in Phase 2.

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

## Layout

```
app/                 routes (expo-router)
  index.tsx          home, or the empty state when there are no trips
  trip/[id].tsx      trip detail
  trips.tsx          the VIEW ALL destination
src/theme/           colors, type scale, layout constants, the easing gradient
src/components/      shared UI, see below
src/lib/             derived trip state, date helpers, icon mapping, the lock
src/data/            seed data and the types that mirror the Phase 2 schema
```

Three primitives are shared by every screen and must not be forked per screen:
`HeroPhoto`, `ListRow`, `SectionLabel`.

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

## Phases

1. UI on seed data. Current.
2. Next.js API routes on Vercel, Neon Postgres, Drizzle, Clerk auth. No crons.
3. Document attachments.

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
