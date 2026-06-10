// POST /api/admin/lock — confirm the active round. Every game must have a score
// first; locking moves reported games to confirmed and the round to locked, which
// is the integrity gate the final-four cut reads from (SPEC §4/§5).
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getMeta, getRound, countUnscored, lockRound } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const meta = await getMeta();
    if (meta.currentRound < 1) {
      return Response.json({ error: "No active round to lock." }, { status: 409 });
    }
    const round = await getRound(meta.currentRound);
    if (!round) {
      return Response.json({ error: "No active round to lock." }, { status: 409 });
    }
    if (round.status === "locked") {
      return Response.json({ error: "Round already locked." }, { status: 409 });
    }

    const unscored = await countUnscored(meta.currentRound);
    if (unscored > 0) {
      return Response.json(
        { error: `${unscored} game(s) still need a score before locking.` },
        { status: 409 },
      );
    }

    await lockRound(meta.currentRound);
    return Response.json({ ok: true, round: meta.currentRound });
  } catch (e) {
    return errorResponse(e);
  }
}
