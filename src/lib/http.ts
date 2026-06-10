// Small shared helpers for the route handlers.

/** Uniform 500 (or given status) JSON error from a thrown value. */
export function errorResponse(e: unknown, status = 500): Response {
  const message = e instanceof Error ? e.message : "Unexpected error";
  return Response.json({ error: message }, { status });
}

/** Parse a JSON body, returning null on malformed input instead of throwing. */
export async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}
