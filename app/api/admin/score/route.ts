// POST /api/admin/score — organizer override for any game (dead-phone fallback /
// correction). Same score validation as open reporting; a scheduled game becomes
// reported (SPEC §6).
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getGame, overrideScore } from "@/lib/db";
import { validateScore } from "@/lib/scoring";
import { errorResponse, readJson } from "@/lib/http";

interface Body {
  gameId: number;
  scoreA: number;
  scoreB: number;
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const body = await readJson<Body>(req);
    if (!body) return Response.json({ error: "Invalid JSON" }, { status: 400 });

    const v = validateScore(body.scoreA, body.scoreB);
    if (!v.ok) return Response.json({ error: v.error }, { status: 400 });

    const game = await getGame(body.gameId);
    if (!game) return Response.json({ error: "No such game" }, { status: 404 });

    const updated = await overrideScore(body.gameId, body.scoreA, body.scoreB);
    return Response.json({ game: updated });
  } catch (e) {
    return errorResponse(e);
  }
}
