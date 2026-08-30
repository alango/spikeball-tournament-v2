// POST /api/admin/match — organizer generates the next round. Body: optional
// `unavailable: number[]` (forced sit-outs) and `seed`. Requires the current round
// to be locked first. Persists the round + scheduled games and advances the round
// pointer (SPEC §3/§5).
import { isAuthorized, unauthorized } from "@/lib/auth";
import {
  getPlayers,
  getGames,
  getRounds,
  getRound,
  getGamesByRound,
  getMeta,
  toRatingGames,
  insertRound,
  insertGames,
  setCurrentRound,
} from "@/lib/db";
import { fitRatings } from "@/lib/rating";
import { confirmedGames, buildMatcherState } from "@/lib/history";
import { makeRound } from "@/lib/matcher";
import { nameMap, roundView } from "@/lib/views";
import { errorResponse, readJson } from "@/lib/http";

interface Body {
  unavailable?: number[];
  seed?: number;
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const body = (await readJson<Body>(req)) ?? {};
    const meta = await getMeta();

    // The active round must be locked before the next is matched off it.
    if (meta.currentRound >= 1) {
      const cur = await getRound(meta.currentRound);
      if (cur && cur.status !== "locked") {
        return Response.json(
          { error: "Lock the current round before matching the next." },
          { status: 409 },
        );
      }
    }

    const [players, gameRows, rounds] = await Promise.all([
      getPlayers(),
      getGames(),
      getRounds(),
    ]);
    if (players.length < 4) {
      return Response.json({ error: "Need at least 4 players." }, { status: 409 });
    }

    const roster = players.map((p) => p.id);
    // Match off confirmed results (by lock time, all prior games are confirmed).
    const ratings = fitRatings(roster, confirmedGames(toRatingGames(gameRows))).ratings;
    const seeded = players.filter((p) => p.seeded).map((p) => p.id);
    const state = buildMatcherState(roster, gameRows, rounds, ratings, seeded);

    const nextRound = meta.currentRound + 1;
    // "Don't pair seeded players for the first N rounds" — the round being built is
    // one of them while nextRound <= N (N = 0 turns the whole thing off).
    const separateSeeded = nextRound <= meta.seedSeparationRounds;

    const seed = body.seed ?? Math.floor(Math.random() * 1e9);
    const round = makeRound(state, {
      unavailable: body.unavailable ?? [],
      separateSeeded,
      seed,
    });

    await insertRound(nextRound, round.sitOut);
    await insertGames(nextRound, round.games);
    await setCurrentRound(nextRound);

    const [roundRow, games] = await Promise.all([
      getRound(nextRound),
      getGamesByRound(nextRound),
    ]);
    return Response.json({
      round: roundRow ? roundView(roundRow, games, nameMap(players)) : null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
