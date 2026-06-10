// GET  /api/admin/players — list the roster (used by the admin setup view).
// POST /api/admin/players — seed players. Body: { names: string[] }. PIN-gated.
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getPlayers, insertPlayers } from "@/lib/db";
import { errorResponse, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ players: await getPlayers() });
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
