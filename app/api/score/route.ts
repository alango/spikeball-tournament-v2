// POST /api/score — open score reporting (SPEC §6). Any phone can submit a score
// for a game; validation (not auth) is what keeps it safe. Confirmed games are
// locked and rejected here.
import { getGame, reportScore } from "@/lib/db";
import { validateScore } from "@/lib/scoring";
import { errorResponse, readJson } from "@/lib/http";

interface Body {
  gameId: number;
  scoreA: number;
  scoreB: number;
}

export async function POST(req: Request) {
  try {
    const body = await readJson<Body>(req);
    if (!body) return Response.json({ error: "Invalid JSON" }, { status: 400 });

    const v = validateScore(body.scoreA, body.scoreB);
    if (!v.ok) return Response.json({ error: v.error }, { status: 400 });

    const game = await getGame(body.gameId);
    if (!game) return Response.json({ error: "No such game" }, { status: 404 });
    if (game.status === "confirmed") {
      return Response.json({ error: "This round is locked." }, { status: 409 });
    }

    const updated = await reportScore(body.gameId, body.scoreA, body.scoreB);
    return Response.json({ game: updated });
  } catch (e) {
    return errorResponse(e);
  }
}
