// GET /api/board — the live standings. Ratings are fit on read from reported +
// confirmed games (SPEC §4); nothing is cached. The per-round W/L squares and the
// points columns are derived from the same rows on the same read.
import { getPlayers, getGames, getMeta, getRounds, toRatingGames } from "@/lib/db";
import { boardRatings } from "@/lib/history";
import { formMap, nameMap, pointsMap } from "@/lib/views";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [players, gameRows, rounds, meta] = await Promise.all([
      getPlayers(),
      getGames(),
      getRounds(),
      getMeta(),
    ]);
    const roster = players.map((p) => p.id);
    const names = new Map(players.map((p) => [p.id, p.name]));
    const fit = boardRatings(roster, toRatingGames(gameRows));
    const form = formMap(roster, rounds, gameRows, nameMap(players));
    const points = pointsMap(roster, gameRows);

    const standings = fit.ranked.map((id) => ({
      id,
      name: names.get(id),
      rating: fit.display[id],
      wins: fit.record[id].wins,
      losses: fit.record[id].losses,
      form: form[id],
      pointsFor: points[id].pointsFor,
      pointsAgainst: points[id].pointsAgainst,
      pointsDiff: points[id].diff,
    }));

    return Response.json({
      standings,
      currentRound: meta.currentRound,
      phase: meta.phase,
      finalFour: meta.finalFour,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
