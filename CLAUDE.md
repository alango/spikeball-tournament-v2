## What this is
Web app for running a one-day 2v2 spikeball tournament with random partners.
Generates round matchups; three player-facing views (standings table, the current
round's matchups with inline score entry, and past results); takes player-reported
scores, computes per-player skill ratings, picks a top-4 final. ~20–30 players, ~12 rounds, games to 15. For fun; favor
simplicity over accuracy.

**Read `SPEC.md` in full before planning or writing code.** It contains the
design decisions and the reasoning behind them — don't relitigate them.

## Stack
- Next.js + TypeScript on Vercel (serverless — no long-lived process, no SQLite)
- Postgres via Vercel Marketplace (Neon)
- Polling for reads (no websockets)

## Commands
- Test: `npm run test` (Vitest) · watch: `npm run test:watch` · single file:
  `npx vitest run src/lib/rating.test.ts`
- Typecheck: `npm run typecheck` (`tsc --noEmit`)
- Lint: `npm run lint` (ESLint flat config)
- Dev: `npm run dev` (Next.js) · build: `npm run build`
- Browser (Playwright MCP, for checking UI changes): `npm run setup:playwright` once,
  then use the `playwright` MCP tools. Prefer looking at the rendered page over
  reasoning about CSS — layout bugs (wrapping, overflow, columns running together)
  don't show up in the stylesheet. See `scripts/playwright-mcp.sh` for why the config
  is the shape it is.
- DB: set `DATABASE_URL` (Neon) and `ADMIN_PIN` in `.env` (see `.env.example`); apply
  `schema.sql` once to create the tables. Admin endpoints expect the PIN in the
  `x-admin-pin` header. UI (the three views + Tailwind) is still pending — Phase 3.

## Two load-bearing rules (see SPEC for why)
- **Ratings are derived, never stored.** Compute the ridge fit on every board read
  from the games table. Live board includes `reported` games; final-four selection
  uses `confirmed` only.
- **Matcher cost weights: partner >> seededPair > opponent > balance.** This
  ordering protects rating identifiability — do not let balance dominate partner
  variety, and keep the seeded-separation term below partner-repeat.

## Where the real risk is
The rating fitter and the round matcher are the only non-trivial code. Build them
as pure, independently-tested modules first (synthetic data), before any DB or UI.
Everything else is plumbing.

## Conventions
- Keep the rating module swappable (a future league use case may replace ridge
  regression with TrueSkill).
- Don't build: conflict resolution for scores, offline sync, auth/passwords,
  bubble-aware matchmaking. All deliberately out of scope — see SPEC.
