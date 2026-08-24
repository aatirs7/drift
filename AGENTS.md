# Working in this repo

Expo SDK 57. Read the versioned docs at
https://docs.expo.dev/versions/v57.0.0/ before writing code against an Expo
module. The API surface has changed and older recollections are unreliable.

Hard rules, in order of how easily they are broken:

1. No em dashes. Not in code, comments, UI copy, or commit messages. Use
   commas, periods, or parentheses. `npm run lint:copy` enforces it.
2. Colors live only in `src/theme/colors.ts`. The UI is monochrome and the
   hero photo is the only source of color. A hue anywhere else is a bug.
3. `HeroPhoto`, `ListRow` and `SectionLabel` are shared by every screen. Do not
   fork them per screen. Extend them with props instead.
4. Trip status, day counts and countdowns are derived from dates in
   `src/lib/trips.ts`. Never store them.
5. Item times and dates are destination-local and stored naive. Nothing ever
   converts one for display: "15:19" on a Kyoto trip reads 15:19 everywhere, on
   every device, in every timezone. `trips.timezone` exists only so a wall
   clock time can be turned into a real moment for scheduling, and
   `src/lib/schedule.ts` is the only legitimate reader.
6. Zero Vercel crons in this project, in any phase.
7. `UNSPLASH_ACCESS_KEY` is server side only. Anything in an `EXPO_PUBLIC_`
   variable is inlined into the app bundle and is therefore public.
8. The Unsplash hotlink, download ping and credit line are required by the API
   guidelines, not optional polish. Removing any of them risks production
   access.

See README.md for the rest.
