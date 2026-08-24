# This is not the Next.js you may remember

This version has breaking changes. APIs, conventions and file structure can all
differ from what you recall. Read the relevant guide in
`node_modules/next/dist/docs/` (resolved from this directory, not the repo
root) before writing code against a Next.js API, and heed deprecation notices.

`next dev` normally writes its own AGENTS.md and CLAUDE.md here. That is turned
off via `agentRules: false` in next.config.ts, because the text it generates
contains em dashes and this repo forbids them. This file replaces it.

## Local rules

- No em dashes, anywhere. `npm run lint:copy` at the repo root enforces it.
- Secrets live in `.env.local` and in Vercel env vars. `UNSPLASH_ACCESS_KEY` is
  server side only and must never reach the mobile bundle.
- Zero Vercel crons in this project, in any phase.
- Trip status, day counts and countdowns are derived from dates, never stored.
