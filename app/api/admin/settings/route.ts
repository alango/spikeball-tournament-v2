// GET  /api/admin/settings — read organizer configuration.
// POST /api/admin/settings — update it. Body: { seedSeparationRounds: number }.
//
// Both PIN-gated: these are organizer knobs and none of it is player-facing. The
// only setting so far is how many opening rounds keep seeded players off the same
// team; the match route turns it into the matcher's `separateSeeded` flag.
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getMeta, setSeedSeparationRounds } from "@/lib/db";
import { errorResponse, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Guards against a typo'd giant value making the constraint permanent. */
const MAX_SEPARATION_ROUNDS = 30;

export async function GET(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const meta = await getMeta();
    return Response.json({
      settings: { seedSeparationRounds: meta.seedSeparationRounds },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const body = await readJson<{ seedSeparationRounds: number }>(req);
    const n = body?.seedSeparationRounds ?? NaN;
    if (!Number.isInteger(n) || n < 0 || n > MAX_SEPARATION_ROUNDS) {
      return Response.json(
        { error: `seedSeparationRounds must be an integer from 0 to ${MAX_SEPARATION_ROUNDS}.` },
        { status: 400 },
      );
    }
    await setSeedSeparationRounds(n);
    return Response.json({ settings: { seedSeparationRounds: n } });
  } catch (e) {
    return errorResponse(e);
  }
}
