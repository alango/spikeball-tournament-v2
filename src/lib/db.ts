// Postgres access layer (Neon serverless, SPEC §7). Thin typed wrappers over raw
// SQL — no ORM. Connection is lazy so importing this module never throws when
// DATABASE_URL is absent (e.g. during typecheck/build); only an actual query does.
//
// Ratings are never persisted here — the rating fit is recomputed on read from the
// games rows (SPEC §4).

import { neon } from "@neondatabase/serverless";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import type {
  Game,
  GameStatus,
  Pair,
  Player,
  PlayerId,
  RoundGame,
} from "./types";

let cached: NeonQueryFunction<false, false> | null = null;

function sql(): NeonQueryFunction<false, false> {
  if (!cached) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    cached = neon(url);
  }
  return cached;
}

// ---- Row shapes ------------------------------------------------------------

export interface GameRow {
  id: number;
  roundNo: number;
  teamA: Pair;
  teamB: Pair;
  net: number;
  scoreA: number | null;
  scoreB: number | null;
  status: GameStatus;
}

export interface RoundRow {
  roundNo: number;
  status: "active" | "locked";
  sitOut: PlayerId[];
}

/** A roster row with its game count, for the admin roster view. */
export interface PlayerWithCount extends Player {
  games: number;
}

export interface Meta {
  currentRound: number;
  phase: "rounds" | "final";
  finalFour: PlayerId[];
  /**
   * Keep seeded players off the same team for rounds 1..N. 0 disables it. Read by
   * the match route, which turns it into the matcher's `separateSeeded` flag.
   */
  seedSeparationRounds: number;
}

type RawGame = {
  id: number;
  round_no: number;
  team_a: number[];
  team_b: number[];
  net: number;
  score_a: number | null;
  score_b: number | null;
  status: GameStatus;
};

const toGameRow = (r: RawGame): GameRow => ({
  id: r.id,
  roundNo: r.round_no,
  teamA: [r.team_a[0], r.team_a[1]],
  teamB: [r.team_b[0], r.team_b[1]],
  net: r.net,
  scoreA: r.score_a,
  scoreB: r.score_b,
  status: r.status,
});

/** Map DB rows to the rating module's {@link Game} shape (scored rows only). */
export function toRatingGames(rows: GameRow[]): Game[] {
  return rows
    .filter((r) => r.scoreA !== null && r.scoreB !== null)
    .map((r) => ({
      teamA: r.teamA,
      teamB: r.teamB,
      scoreA: r.scoreA as number,
      scoreB: r.scoreB as number,
      status: r.status,
    }));
}

// ---- Players ---------------------------------------------------------------

export async function getPlayers(): Promise<Player[]> {
  return (await sql()`select id, name, seeded from players order by id`) as Player[];
}

export async function insertPlayers(names: string[]): Promise<Player[]> {
  const created: Player[] = [];
  for (const name of names) {
    const rows = (await sql()`
      insert into players (name) values (${name}) returning id, name, seeded
    `) as Player[];
    created.push(rows[0]);
  }
  return created;
}

/**
 * The roster plus how many games each player appears in — the admin roster read.
 * The count is what gates removal (only a player with zero games can be deleted),
 * so the organizer never sees a remove button that can only fail.
 */
export async function getPlayersWithCounts(): Promise<PlayerWithCount[]> {
  return (await sql()`
    select p.id, p.name, p.seeded,
           (select count(*)::int from games g
             where p.id = any(g.team_a) or p.id = any(g.team_b)) as games
    from players p order by p.id
  `) as PlayerWithCount[];
}

/**
 * Remove a player who never played. Refuses (returns "played") if any game
 * references them: games carry ids in `team_a`/`team_b` with no FK, so deleting a
 * player who appears in one would leave rows pointing at nothing, and every derived
 * number — ratings, partner/opponent counts, the standings grid — reads those rows.
 *
 * Their id is also stripped from `rounds.sit_out`, which is NOT covered by the
 * games check: a player can accrue sit-outs without ever being in a game (exactly
 * what happened to the three no-shows on the first tournament's roster). Leaving
 * the id behind would keep writing a "sat" square for a player who no longer
 * exists. Both writes share a transaction so one can't land without the other.
 */
export async function deletePlayer(
  id: PlayerId,
): Promise<"deleted" | "played" | "missing"> {
  const found = (await sql()`select id from players where id = ${id}`) as Array<{ id: number }>;
  if (found.length === 0) return "missing";

  const used = (await sql()`
    select 1 from games where ${id} = any(team_a) or ${id} = any(team_b) limit 1
  `) as unknown[];
  if (used.length > 0) return "played";

  const q = sql();
  await q.transaction([
    q`update rounds set sit_out = (
        select coalesce(array_agg(x order by ord), '{}')
        from unnest(sit_out) with ordinality as t(x, ord)
        where x <> ${id})`,
    q`delete from players where id = ${id}`,
  ]);
  return "deleted";
}

/** Organizer toggles a player's seeded mark. Returns null if the id is unknown. */
export async function setPlayerSeeded(
  id: PlayerId,
  seeded: boolean,
): Promise<Player | null> {
  const rows = (await sql()`
    update players set seeded = ${seeded} where id = ${id} returning id, name, seeded
  `) as Player[];
  return rows.length ? rows[0] : null;
}

// ---- Meta ------------------------------------------------------------------

export async function getMeta(): Promise<Meta> {
  const rows = (await sql()`
    select current_round, phase, final_four, seed_separation_rounds from meta where id = 1
  `) as Array<{
    current_round: number;
    phase: "rounds" | "final";
    final_four: number[];
    seed_separation_rounds: number;
  }>;
  const m = rows[0];
  return {
    currentRound: m.current_round,
    phase: m.phase,
    finalFour: m.final_four,
    seedSeparationRounds: m.seed_separation_rounds,
  };
}

export async function setSeedSeparationRounds(rounds: number): Promise<void> {
  await sql()`update meta set seed_separation_rounds = ${rounds} where id = 1`;
}

export async function setCurrentRound(round: number): Promise<void> {
  await sql()`update meta set current_round = ${round} where id = 1`;
}

export async function setFinal(finalFour: PlayerId[]): Promise<void> {
  await sql()`
    update meta set phase = 'final', final_four = ${finalFour} where id = 1
  `;
}

// ---- Rounds ----------------------------------------------------------------

export async function getRounds(): Promise<RoundRow[]> {
  const rows = (await sql()`
    select round_no, status, sit_out from rounds order by round_no
  `) as Array<{ round_no: number; status: "active" | "locked"; sit_out: number[] }>;
  return rows.map((r) => ({ roundNo: r.round_no, status: r.status, sitOut: r.sit_out }));
}

export async function getRound(roundNo: number): Promise<RoundRow | null> {
  const rows = (await sql()`
    select round_no, status, sit_out from rounds where round_no = ${roundNo}
  `) as Array<{ round_no: number; status: "active" | "locked"; sit_out: number[] }>;
  if (rows.length === 0) return null;
  const r = rows[0];
  return { roundNo: r.round_no, status: r.status, sitOut: r.sit_out };
}

export async function insertRound(roundNo: number, sitOut: PlayerId[]): Promise<void> {
  await sql()`insert into rounds (round_no, status, sit_out) values (${roundNo}, 'active', ${sitOut})`;
}

export async function lockRound(roundNo: number): Promise<void> {
  await sql()`update games set status = 'confirmed' where round_no = ${roundNo} and status = 'reported'`;
  await sql()`update rounds set status = 'locked' where round_no = ${roundNo}`;
}

/**
 * Discard a round entirely and rewind the round pointer, so the organizer can
 * regenerate it (e.g. they forgot to sit someone out). Deleting the rows is the
 * whole job: partner/opponent/sit counts, ratings and the standings grid are all
 * derived on read from `games` + `rounds` (SPEC §4), so they simply stop counting
 * this round. Any scores reported against it go with it.
 *
 * Games must go before the round row (`games_round_no_fkey` has no ON DELETE), and
 * all three writes share one transaction so a partial failure can't strand a round
 * with no games or a pointer past the last round.
 */
export async function cancelRound(roundNo: number): Promise<void> {
  const q = sql();
  await q.transaction([
    q`delete from games where round_no = ${roundNo}`,
    q`delete from rounds where round_no = ${roundNo}`,
    q`update meta set current_round = ${roundNo - 1} where id = 1`,
  ]);
}

/** Games in a round that already carry a score — what a cancel would throw away. */
export async function countScored(roundNo: number): Promise<number> {
  const rows = (await sql()`
    select count(*)::int as c from games where round_no = ${roundNo} and status <> 'scheduled'
  `) as Array<{ c: number }>;
  return rows[0].c;
}

// ---- Games -----------------------------------------------------------------

export async function getGames(): Promise<GameRow[]> {
  const rows = (await sql()`
    select id, round_no, team_a, team_b, net, score_a, score_b, status from games order by id
  `) as RawGame[];
  return rows.map(toGameRow);
}

export async function getGamesByRound(roundNo: number): Promise<GameRow[]> {
  const rows = (await sql()`
    select id, round_no, team_a, team_b, net, score_a, score_b, status
    from games where round_no = ${roundNo} order by net
  `) as RawGame[];
  return rows.map(toGameRow);
}

export async function getGame(id: number): Promise<GameRow | null> {
  const rows = (await sql()`
    select id, round_no, team_a, team_b, net, score_a, score_b, status from games where id = ${id}
  `) as RawGame[];
  return rows.length ? toGameRow(rows[0]) : null;
}

export async function insertGames(roundNo: number, games: RoundGame[]): Promise<void> {
  for (const g of games) {
    await sql()`
      insert into games (round_no, team_a, team_b, net, status)
      values (${roundNo}, ${g.teamA}, ${g.teamB}, ${g.net}, 'scheduled')
    `;
  }
}

/** Count games in a round still awaiting a score (blocks locking). */
export async function countUnscored(roundNo: number): Promise<number> {
  const rows = (await sql()`
    select count(*)::int as c from games where round_no = ${roundNo} and status = 'scheduled'
  `) as Array<{ c: number }>;
  return rows[0].c;
}

/** Player report: set the score and move the game to `reported`. Confirmed games are immutable here. */
export async function reportScore(
  id: number,
  scoreA: number,
  scoreB: number,
): Promise<GameRow | null> {
  const rows = (await sql()`
    update games set score_a = ${scoreA}, score_b = ${scoreB}, status = 'reported'
    where id = ${id} and status <> 'confirmed'
    returning id, round_no, team_a, team_b, net, score_a, score_b, status
  `) as RawGame[];
  return rows.length ? toGameRow(rows[0]) : null;
}

/** Organizer override: set the score on any game; a scheduled game becomes reported. */
export async function overrideScore(
  id: number,
  scoreA: number,
  scoreB: number,
): Promise<GameRow | null> {
  const rows = (await sql()`
    update games
    set score_a = ${scoreA}, score_b = ${scoreB},
        status = case when status = 'scheduled' then 'reported' else status end
    where id = ${id}
    returning id, round_no, team_a, team_b, net, score_a, score_b, status
  `) as RawGame[];
  return rows.length ? toGameRow(rows[0]) : null;
}

// ---- Reset -----------------------------------------------------------------

/**
 * Wipe all tournament data and reset meta to a fresh tournament. Destructive.
 * `seed_separation_rounds` deliberately survives: it is organizer configuration,
 * not tournament data (the seeded marks themselves go with the players).
 */
export async function resetAll(): Promise<void> {
  await sql()`truncate table games, rounds, players restart identity cascade`;
  await sql()`update meta set current_round = 0, phase = 'rounds', final_four = '{}' where id = 1`;
}
