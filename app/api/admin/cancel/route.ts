// POST /api/admin/cancel — discard the active round so it can be regenerated (the
// organizer forgot to sit someone out, say). The round's games and its row are
// deleted and the round pointer rewinds, which is all that is needed: everything
// carried forward is derived from those rows on read (SPEC §4).
//
// Active rounds only. A locked round's games are `confirmed` — the integrity gate
// the final-four cut reads — so undoing one is deliberately not offered here.
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getMeta, getRound, countScored, cancelRound } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const meta = await getMeta();
    if (meta.currentRound < 1) {
      return Response.json({ error: "No round to cancel." }, { status: 409 });
    }
    const round = await getRound(meta.currentRound);
    if (!round) {
      return Response.json({ error: "No round to cancel." }, { status: 409 });
    }
    if (round.status === "locked") {
      return Response.json(
        { error: "Round is locked. Only an active round can be cancelled." },
        { status: 409 },
      );
    }

    // Reported before the cancel, so the response can say what was thrown away.
    const discarded = await countScored(meta.currentRound);
    await cancelRound(meta.currentRound);
    return Response.json({ ok: true, cancelled: meta.currentRound, discarded });
  } catch (e) {
    return errorResponse(e);
  }
}
