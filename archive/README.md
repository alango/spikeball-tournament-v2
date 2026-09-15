# Archive

The database holds **one tournament at a time**, and the admin view's "Reset
database" wipes it. This directory is where a finished tournament goes before that
happens, so past events can still be reviewed.

## Archiving a tournament

Lock the final round, then:

```
npm run archive -- 2026-09-tournament
```

That writes `archive/<name>/snapshot.json` from the live `DATABASE_URL`. Do it
before resetting; afterwards there is nothing left to archive.

## What's in a snapshot

Raw rows from all four tables (`players`, `rounds`, `games`, `meta`), in the DB's
own snake_case spelling so they line up with `schema.sql`. No ratings — those are
derived, never stored (SPEC §4), so any snapshot can be re-fitted with today's
rating code by feeding `games` to `fitRatings`. That is also what makes these files
useful for tuning: a parameter change can be re-tested against every past
tournament.

## Contents

### `2026-09-tournament/`

The first real event. 33 players, 9 rounds, 69 games, every game played to 15 and
all of them confirmed.

- `snapshot.json` — the data.
- `report.html` — analysis of how the format held up. Open it in a browser.

Two findings from it changed the code:

- **The margin clip moved from ±7 to ±10.** Margins turned out to be spread
  near-uniformly out to 12 rather than clustered with a blowout tail, so ±7 was
  truncating 54% of games — cutting signal, not outliers.
- **The matcher weights were left alone**, which was worth establishing rather than
  assuming: across a 16× sweep of the balance weight against known true skills, its
  effect on rating accuracy was within noise. The `partner >> seededPair > opponent
  > balance` ordering (CLAUDE.md) already guarantees the partner variety that
  identifiability rests on.

Two caveats on this snapshot:

- Three players who never played (Daniel, Matthew, Arthur) were deleted from the
  roster before it was taken, so the snapshot has 33 players rather than the 36 the
  roster briefly held.
- `meta.phase` is still `rounds` with an empty `final_four`: the final was played
  but never entered in the app, so the top four in the report is the cut the app
  *would* have made, not a recorded result.

The schema has no timestamps, so the tournament date isn't recoverable from the
data — hence dating these directories by hand.
