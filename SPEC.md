# Spikeball Tournament Rating & Matchmaking — Project Spec

This document is the source of truth for *what* to build and *why* the key
decisions were made. Read it fully before planning. The "why" notes exist so
these decisions don't get relitigated mid-build — they were reasoned through
deliberately.

---

## 1. What this is

A web app for running a one-day 2v2 spikeball (roundnet) tournament with
**random partners each round**. It:

- generates each round's matchups (who partners whom, who plays whom, who sits),
- lets players see the live leaderboard, the current round's matchups, and past
  results from their phones,
- lets players report their own game scores (inline in the current-round view),
- computes a skill rating per *individual* (not per team) from the game results,
- selects the **top 4 players for a final** at the end.

Scale: ~20–30 players, ~12 rounds, games to **15**. Small stakes,
for fun. Simplicity strongly preferred over accuracy.

There is a **second future use case** (an ongoing ad-hoc league) — out of scope
for this build, but don't make choices that would make it impossible later. The
rating logic should be reusable.

---

## 2. The rating model (the core algorithm)

Each player has a latent skill rating. **Team strength = sum of the two members'
ratings.** The predicted point margin of a game is:

    predicted_margin = (rating_a1 + rating_a2) - (rating_b1 + rating_b2)

Fit by **ridge regression on observed point margins**. This is a closed-form
linear solve, not an iterative trainer:

    theta = (X^T X + lambda*I)^-1  X^T  m

where:
- `X` has one row per game, one column per player. Entries: +1 for team A's two
  members, -1 for team B's two members, 0 for everyone not in that game.
- `m` is the vector of observed margins, **clipped** before fitting.
- `theta` is the vector of player ratings, in units of "points of margin".

### Parameters (only two matter, both forgiving)
- **lambda (ridge penalty): default 2.** Behaves like N phantom average games
  pulling each player toward the mean — this is what stops an undefeated player
  running off to infinity on thin data. Usable range ~0.5–5. If in doubt, go
  higher, not lower (too-low is the only real failure mode; too-high just
  compresses the board harmlessly).
- **margin clip C: default ±10.** Caps a single blowout's influence. A 15–2 isn't
  proportionally more informative than 15–6. Loose: ±5 to ±10 all fine.
  *(Was ±7 through the first tournament. Its results showed margins are spread
  near-uniformly out to 12 rather than clustered with a blowout tail, so ±7 was
  truncating 54% of games — trimming signal, not outliers. ±10 measurably improved
  both split-half reliability and out-of-sample prediction; both plateau at 10–11
  and turn over by 15, so the clip still earns its keep. See `archive/`.)*

### Things that are handled for free — do NOT add code for these
- **Identifiability / anchoring:** ridge pins the mean rating at ~0 automatically.
  No need to anchor a player or subtract means.
- **Singular matrix / fit failure:** `X^T X + lambda*I` is always invertible, so
  the fit always returns. No special-casing for early rounds or barely-played
  players.

### Display
Cosmetic only, does not affect ranking: `display = 1500 + 100 * theta`. Round to
integer. Also show each player's win/loss record **alongside** the rating (see §6).

### Why ridge regression on margin, not Elo/TrueSkill
- Margin carries ~3x the signal of win/loss — critical when each player only gets
  ~6–12 games. Elo/TrueSkill (off the shelf) are win/loss only.
- Batch fit is order-independent. Incremental Elo is order-dependent, which is a
  real artifact at ~70 total games.
- It's a millisecond solve, so recomputing from scratch on every read is free
  (see §4) — no need for the incremental machinery TrueSkill provides.
- TrueSkill *is* the better pick for the future league (incremental, uncertainty-
  aware). Keep the rating code modular so that swap is possible, but don't build
  it now.

---

## 3. The round matcher

Once per round, on the organizer's command, generate the round: assign players
into games (teams of 2 vs 2), choose pairings within each foursome, and pick
sit-outs. **Optimize for variety and balance** via a single cost function +
local search. (Bubble/cutoff-aware matchmaking was discussed but is OUT of scope
— this build only does variety + balance.)

### State carried between rounds
- `partner_count[i][j]` — times i and j partnered
- `opp_count[i][j]` — times i and j were opponents
- `sit_count[i]` — times i sat out
- current `rating[i]` — from latest fit (all equal in round 1)

### Cost of a proposed round (sum of penalties, lower = better)
Per game {a,b} vs {c,d}:
- **Partner-repeat**: `partner_count[a][b]^2 + partner_count[c][d]^2`,
  **large** weight. Large-but-finite (not a hard reject) so a forced repeat picks
  the least-bad option. Squared so a 2nd repeat hurts far more than a 1st.
- **Opponent-repeat**: sum of `opp_count` over the 4 cross pairs (a-c,a-d,b-c,b-d),
  **medium** weight, squared.
- **Imbalance**: `((rating_a+rating_b) - (rating_c+rating_d))^2`, **low** weight.
  Inert in round 1 (equal ratings) and wakes up automatically as ratings spread —
  same code path, no special-casing.

Round-level:
- **Forced sit-outs (unavailable players)**: before generating a round the organizer
  may mark players unavailable for it (stepped away, injured, arrived late). Those are
  sat unconditionally and removed from the playing pool *first*, so the round is built
  over the remaining **available** players: games = `floor(A/4)`, A = available count.
  Forced sits **do** count toward `sit_count` like any other sit — deliberate, and the
  behavior you want: an absent player accrues sits, so on return their higher count
  protects them from being fairness-sat again right away. The unavailable selection is
  a transient input to the matcher, not a new piece of stored state.
- **Sit-out fairness**: the sit slots left after forced sit-outs (i.e. `A mod 4`) are
  filled from the *available* players with the *lowest* `sit_count`; tie-break to avoid
  back-to-back sit-outs, then random.

**Weight ordering is the thing that matters, not exact values:
partner >> opponent > balance.** This ordering is load-bearing: it keeps partner
variety dominant, which is what makes individual ratings *identifiable* (a player
must appear with varied partners to separate their skill from teammates'). Do NOT
let balance outweigh partner variety, or you degrade the ratings the matcher runs
on.

### Seeded players (opening-rounds separation)

The organizer can mark players as **seeded** (the known-strong ones) and set
"don't pair seeded players for the first **N** rounds" (N = 0 turns it off). While
`round_no <= N`, a team made of two seeded players carries its own penalty, added
to the game cost as a flat charge (a team either is such a pair or isn't — nothing
to square).

- It is a **soft** constraint, like partner-repeat: large-but-finite, so if it ever
  collides with something it can't satisfy the matcher picks the least-bad round
  rather than failing.
- It slots into the ordering **below partner-repeat and above opponent-repeat**:
  `partner >> seededPair > opponent > balance`. Trading a repeat partnership for a
  split seeded pair is a net loss and gets rejected — partner variety, which the
  ratings' identifiability rests on, still wins. In practice the two never collide
  (few seeded players, few rounds with the constraint on).
- Seeded is **organizer-only**: it is a matcher input, never shown in a
  player-facing view, and it never touches the rating fit. It is roster metadata
  (a `players.seeded` column), and N lives in `meta`.
- Only *partnering* is constrained. Seeded players meeting as **opponents** is
  fine — desirable, even — and is left to the ordinary opponent-variety term.

### Algorithm: greedy seed + random-swap hill-climbing
1. Seed a valid round (forced sit-outs first, then fairness sit-outs from the
   available pool, then a random legal assignment of the remaining players).
2. Repeatedly propose a swap (two playing players swap slots; or a sitting player
   swaps with a playing one), keep it if total round cost drops.
3. Restart from a few random seeds, keep the best round.

A few thousand swaps x a handful of restarts is instant at N=24. Don't reach for
anything fancier (min-weight matching was considered; it's more code, a dependency,
and doesn't actually buy optimality). Randomize seeds/tie-breaks so early rounds
(balance inert) don't deterministically funnel into one structure.

### Feasibility notes (expected, not bugs)
- No-repeat-partners is achievable (needs games-per-player <= N-1; always true here).
- Opponent repeats become *forced* by pigeonhole in late rounds (2*games > N-1).
  So: partner variety perfect, opponent variety merely good. Don't treat a late
  rematch as a failure.

---

## 4. State architecture — the spine

**Split state into derived vs persisted.**

- **Ratings are DERIVED.** They are a pure function of the games. **Do not store
  them.** Compute the fit on every board read, from the games in the DB. The fit
  is milliseconds; 30 phones polling is trivial load. This eliminates an entire
  class of staleness bugs and means the live board IS the official number (no
  end-of-day recalculation surprise). This also fits serverless perfectly — each
  board request is a stateless function that reads games and computes.

- **Matchups are PERSISTED.** The matcher is stochastic and forward-looking, so it
  can't be recomputed on read. It runs once per round on the organizer's command
  and writes that round's games as `scheduled` rows.

### Live updates — settled decision
The live board should reflect **unconfirmed (`reported`) scores too**, not only
confirmed ones. Because the fit is derived-on-read, there is no "recompute job" to
schedule — you just choose whether the fit query includes `reported` games. It
should. Reasoning: during regular rounds nothing irreversible happens, so letting
reported scores move the board costs only mild (fun) jitter and gives liveness for
free. **The only moment integrity matters is the final-four cutoff**, and that is
gated by the confirm step (§5), which reads **confirmed games only**.

So: board fit includes `reported` + `confirmed`. Final-four selection includes
`confirmed` only.

---

## 5. Data model & round lifecycle

Tables (use the Postgres on Vercel — see §7):
- **players**: id, name, seeded (organizer's seed mark; matcher input only)
- **games**: id, round_no, team_a (2 player ids), team_b (2 player ids),
  score_a, score_b, status (`scheduled` -> `reported` -> `confirmed`)
- **rounds**: round_no, status (`active` / `locked`), sit_out (player ids — holds
  both forced and fairness sit-outs; no need to record which was which)
- **meta**: current_round, phase (`rounds` / `final`), final_four,
  seed_separation_rounds (the N above)

No ratings table.

Lifecycle (organizer keeps a human in the loop at the lock step):
1. Organizer optionally marks any unavailable players (forced to sit this round),
   then triggers the matcher -> writes `scheduled` games for the round. Forced and
   fairness sit-outs both land in `rounds.sit_out`; `sit_count` is read back from
   prior rounds' `sit_out`, so the matcher needs no new persisted state.
2. Players report scores from phones -> rows go `reported`, count toward live board
   immediately.
3. Organizer locks the round -> games go `confirmed`. Corrections happen *before*
   the lock, i.e. before the board's official state moves and before the next
   round is matched off it.
4. Repeat. After round 12 confirm, read top 4 off confirmed data -> the final.

**Cancelling a round.** While a round is still `active` the organizer can discard it
outright — the usual reason being that someone should have been marked unavailable
and wasn't. This deletes the round's games and its `rounds` row and rewinds
`current_round`, after which the round is simply generated again (with the sit-out
now set). Deleting the rows is the entire operation: partner/opponent/sit counts,
ratings and the standings grid are all derived from those rows on read (§4), so they
stop counting the round the moment it is gone — including `sit_count`, so its
sit-outs are owed a sit again, and the round pointer, so an opening-rounds seeding
constraint (§3) applies to the regenerated round exactly as it did to the original.
Any scores already reported against the round go with it.

Only `active` rounds. A locked round's games are `confirmed` — the integrity gate the
final-four cut reads — so undoing a lock is deliberately not offered.

---

## 6. Score entry (the only genuinely risky UX)

- **Open report + organizer confirm.** Any player in a game can submit its score
  from their phone (-> `reported`); the organizer can override anything from an
  admin view; locking the round is the confirm. This distributes data entry
  without a real permissions system.
- **Validation is what makes open reporting safe, not auth.** The form must reject
  nonsense — a tie, a negative, a game nobody won to 15 — client- and server-side.
  The margin is deliberately NOT checked: games get called short, and a pair who
  can't report what they actually played will report nothing. A legal-but-wrong
  score self-heals at the confirm pass.
- **Conflicting reports:** last-write-wins + organizer override. Do NOT build
  conflict resolution.
- **No player identity, no passwords.** One shared event link, no name-claiming,
  no localStorage device claim. The current-round view lists every game, so any
  phone finds and reports any game directly. (Open reporting + the confirm step,
  not identity, are what keep this safe.)
- **Admin** sits behind a PIN or secret URL — the only real access control.
- Always keep score entry possible from the admin view as a fallback for dead/
  flaky phones. Do NOT build offline sync.

### The three views
1. **Standings**: ranked table, rating + win/loss record side by side. Polls every
   ~3–5s. (Showing both lets divergences surface all day instead of as a cutoff
   surprise — by design, rating is the official sort, record is the sanity check.)
2. **Current round**: all of this round's matchups — each game's two teams and its
   net — with inline, validated score entry. Replaces the old per-player "my next
   game" + separate "report score": a player finds their game in the list and
   reports it there. Anyone can report any game (open-report rule above). Polls so a
   reported score shows up for everyone in the round.
3. **Past matchups**: previous rounds' games with their final scores, for reference.
   Read straight from the games table by `round_no` — purely historical, no new
   state.

---

## 7. Stack & platform

- **Vercel** (organizer is already comfortable with it). Serverless — so NO
  long-lived process, NO in-process SQLite.
- **Database: Postgres via the Vercel Marketplace** (the old first-party "Vercel
  Postgres" no longer exists; new projects install a Marketplace Postgres
  integration — Neon is the simplest, free tier, one-click, injects env vars).
  Note: Neon scale-to-zero has a cold-start on first query after idle — a non-issue
  on tournament day (constant traffic), worth knowing otherwise.
- **One runtime: TypeScript / Next.js.** Port the fitter and matcher to TS rather
  than running a separate Python function — both are small (a ~24x24 ridge solve;
  a local-search loop with no special libs). For the matrix solve use `ml-matrix`
  or a hand-rolled Gaussian elimination for a system this size. Keep the rating
  module isolated and well-tested so the future league can swap in TrueSkill.
- Reads via **polling**, not websockets — data changes are rare and bursty;
  polling tolerates flaky venue wifi (a phone just catches up next poll).

---

## 8. Build order (suggested)

1. Rating module (pure function: games -> ranked ratings) + unit tests. This is the
   highest-risk logic; nail it first, in isolation, with a synthetic results table.
2. Matcher module (pure function: state -> round) + tests for the feasibility
   constraints (no impossible partner repeats, sit-out fairness).
3. DB schema + the lifecycle endpoints.
4. The three frontend views + admin.
5. Deploy to Vercel + Neon, smoke-test the full round loop with fake data.

Test the two pure modules hard and independently — everything else is plumbing.
