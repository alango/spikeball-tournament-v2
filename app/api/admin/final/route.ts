// POST /api/admin/final — compute the top-4 final from confirmed games only and
// record it in meta (SPEC §4/§5).
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getPlayers, getGames, toRatingGames, setFinal } from "@/lib/db";
import { selectFinal } from "@/lib/history";
import { nameMap } from "@/lib/views";
import { errorResponse } from "@/lib/http";

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const [players, gameRows] = await Promise.all([getPlayers(), getGames()]);
    const roster = players.map((p) => p.id);
    const four = selectFinal(roster, toRatingGames(gameRows), 4);
    await setFinal(four);

    const names = nameMap(players);
    return Response.json({
      finalFour: four.map((id) => ({ id, name: names[id] })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
