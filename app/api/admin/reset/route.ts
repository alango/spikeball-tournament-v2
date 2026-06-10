// POST /api/admin/reset — wipe all tournament data (players, rounds, games) and
// reset meta. Destructive; PIN-gated. Used by the admin panel's reset button to
// start a fresh tournament.
import { isAuthorized, unauthorized } from "@/lib/auth";
import { resetAll } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    await resetAll();
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
