// GET /api/round/[n] — a past round's matchups and results.
import { getPlayers, getRound, getGamesByRound } from "@/lib/db";
import { nameMap, roundView } from "@/lib/views";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ n: string }> }) {
  try {
    const { n } = await ctx.params;
    const roundNo = Number(n);
    if (!Number.isInteger(roundNo) || roundNo < 1) {
      return Response.json({ error: "Bad round number" }, { status: 400 });
    }

    const [players, round, games] = await Promise.all([
      getPlayers(),
      getRound(roundNo),
      getGamesByRound(roundNo),
    ]);
    if (!round) return Response.json({ error: "No such round" }, { status: 404 });

    return Response.json({ round: roundView(round, games, nameMap(players)) });
  } catch (e) {
    return errorResponse(e);
  }
}
