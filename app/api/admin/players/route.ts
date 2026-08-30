// GET   /api/admin/players — list the roster (used by the admin setup view).
// POST  /api/admin/players — seed players. Body: { names: string[] }. PIN-gated.
// PATCH /api/admin/players — mark/unmark a player as seeded. Body: { id, seeded }.
//
// The GET is public (the admin page polls it before the PIN is entered), so the
// `seeded` flag is stripped for unauthenticated callers: seeding is organizer-only
// information and never surfaces in a player-facing view.
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getPlayers, insertPlayers, setPlayerSeeded } from "@/lib/db";
import { errorResponse, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const players = await getPlayers();
    if (isAuthorized(req)) return Response.json({ players });
    return Response.json({
      players: players.map(({ id, name }) => ({ id, name })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const body = await readJson<{ names: string[] }>(req);
    if (!body || !Array.isArray(body.names)) {
      return Response.json({ error: "Provide names: string[]" }, { status: 400 });
    }
    const cleaned = body.names.map((n) => String(n).trim()).filter(Boolean);
    if (cleaned.length === 0) {
      return Response.json({ error: "No valid names provided." }, { status: 400 });
    }
    const created = await insertPlayers(cleaned);
    return Response.json({ players: created }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    const body = await readJson<{ id: number; seeded: boolean }>(req);
    if (!body || typeof body.id !== "number" || typeof body.seeded !== "boolean") {
      return Response.json(
        { error: "Provide id: number and seeded: boolean" },
        { status: 400 },
      );
    }
    const player = await setPlayerSeeded(body.id, body.seeded);
    if (!player) return Response.json({ error: "No such player." }, { status: 404 });
    return Response.json({ player });
  } catch (e) {
    return errorResponse(e);
  }
}
