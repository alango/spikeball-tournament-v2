// GET /api/board — the live standings. Ratings are fit on read from reported +
// confirmed games (SPEC §4); nothing is cached.
import { getPlayers, getGames, getMeta, toRatingGames } from "@/lib/db";
import { boardRatings } from "@/lib/history";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [players, gameRows, meta] = await Promise.all([
      getPlayers(),
      getGames(),
      getMeta(),
    ]);
    const roster = players.map((p) => p.id);
    const names = new Map(players.map((p) => [p.id, p.name]));
    const fit = boardRatings(roster, toRatingGames(gameRows));

    const standings = fit.ranked.map((id) => ({
      id,
      name: names.get(id),
      rating: fit.display[id],
      wins: fit.record[id].wins,
      losses: fit.record[id].losses,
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
