// POST /api/admin/verify — check the admin PIN for the login gate. No side
// effects; just reuses the same PIN check the other admin endpoints use, so the
// PIN is never shipped to the browser.
import { isAuthorized, unauthorized } from "@/lib/auth";

export async function POST(req: Request) {
  if (!isAuthorized(req)) return unauthorized();
  return Response.json({ ok: true });
}
