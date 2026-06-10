// GET /api/round/current — the in-progress round's matchups (with scores/status).
import { getPlayers, getRound, getGamesByRound, getMeta } from "@/lib/db";
import { nameMap, roundView } from "@/lib/views";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const meta = await getMeta();
    if (meta.currentRound < 1) return Response.json({ round: null });

    const [players, round, games] = await Promise.all([
      getPlayers(),
      getRound(meta.currentRound),
      getGamesByRound(meta.currentRound),
    ]);
    if (!round) return Response.json({ round: null });

    return Response.json({ round: roundView(round, games, nameMap(players)) });
  } catch (e) {
    return errorResponse(e);
  }
}
