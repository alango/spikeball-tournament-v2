// Typed client for the API routes. Shapes mirror the route handlers' JSON.

/** What a player did in one round — one square in the standings' round grid. */
export type FormOutcome = "win" | "loss" | "pending" | "sat" | "none";

export interface FormCell {
  roundNo: number;
  outcome: FormOutcome;
  /** Who they played with, and who against — null unless they played that round. */
  teammate: string | null;
  opponents: [string, string] | null;
  /** Their team's points, then the other team's — null until the game is scored. */
  pointsFor: number | null;
  pointsAgainst: number | null;
}

export interface Standing {
  id: number;
  name: string;
  rating: number;
  wins: number;
  losses: number;
  /** One cell per round played so far, oldest first — the left-to-right order. */
  form: FormCell[];
  pointsFor: number;
  pointsAgainst: number;
  pointsDiff: number;
}

export interface BoardResp {
  standings: Standing[];
  currentRound: number;
  phase: "rounds" | "final";
  finalFour: number[];
}

export interface PlayerRef {
  id: number;
  name: string;
}

export type GameStatus = "scheduled" | "reported" | "confirmed";

export interface GameView {
  id: number;
  net: number;
  teamA: PlayerRef[];
  teamB: PlayerRef[];
  scoreA: number | null;
  scoreB: number | null;
  status: GameStatus;
}

export interface RoundView {
  roundNo: number;
  status: "active" | "locked";
  sitOut: PlayerRef[];
  games: GameView[];
}

export interface Player {
  id: number;
  name: string;
  /** Organizer-only; present only on PIN-authenticated reads (see the route). */
  seeded?: boolean;
  /**
   * Games this player appears in. Organizer-only, like `seeded`. Drives the
   * remove button: only a player with zero games can be deleted.
   */
  games?: number;
}

export interface Settings {
  /** Keep seeded players off the same team for rounds 1..N; 0 disables it. */
  seedSeparationRounds: number;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json as T;
}

async function getJsonAuthed<T>(url: string, pin: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store", headers: { "x-admin-pin": pin } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json as T;
}

async function postJson<T>(
  url: string,
  body: unknown,
  pin?: string,
  method: "POST" | "PATCH" | "DELETE" = "POST",
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: {
      "content-type": "application/json",
      ...(pin ? { "x-admin-pin": pin } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json as T;
}

// ---- Public reads ----
export const getBoard = () => getJson<BoardResp>("/api/board");
export const getCurrentRound = () => getJson<{ round: RoundView | null }>("/api/round/current");
export const getRound = (n: number) => getJson<{ round: RoundView }>(`/api/round/${n}`);
export const getPlayers = () => getJson<{ players: Player[] }>("/api/admin/players");

// ---- Open score reporting ----
export const reportScore = (gameId: number, scoreA: number, scoreB: number) =>
  postJson<{ game: GameView }>("/api/score", { gameId, scoreA, scoreB });

// ---- Admin (PIN-gated) ----
export const adminVerify = (pin: string) =>
  postJson<{ ok: true }>("/api/admin/verify", {}, pin);
export const adminGetPlayers = (pin: string) =>
  getJsonAuthed<{ players: Player[] }>("/api/admin/players", pin);
export const adminAddPlayers = (pin: string, names: string[]) =>
  postJson<{ players: Player[] }>("/api/admin/players", { names }, pin);
export const adminSetSeeded = (pin: string, id: number, seeded: boolean) =>
  postJson<{ player: Player }>("/api/admin/players", { id, seeded }, pin, "PATCH");
export const adminDeletePlayer = (pin: string, id: number) =>
  postJson<{ ok: true }>("/api/admin/players", { id }, pin, "DELETE");
export const adminGetSettings = (pin: string) =>
  getJsonAuthed<{ settings: Settings }>("/api/admin/settings", pin);
export const adminSetSeedSeparation = (pin: string, seedSeparationRounds: number) =>
  postJson<{ settings: Settings }>(
    "/api/admin/settings",
    { seedSeparationRounds },
    pin,
  );
export const adminMatch = (pin: string, unavailable: number[]) =>
  postJson<{ round: RoundView }>("/api/admin/match", { unavailable }, pin);
export const adminLock = (pin: string) =>
  postJson<{ ok: true; round: number }>("/api/admin/lock", {}, pin);
export const adminCancel = (pin: string) =>
  postJson<{ ok: true; cancelled: number; discarded: number }>(
    "/api/admin/cancel",
    {},
    pin,
  );
export const adminScore = (pin: string, gameId: number, scoreA: number, scoreB: number) =>
  postJson<{ game: GameView }>("/api/admin/score", { gameId, scoreA, scoreB }, pin);
export const adminFinal = (pin: string) =>
  postJson<{ finalFour: PlayerRef[] }>("/api/admin/final", {}, pin);
export const adminReset = (pin: string) =>
  postJson<{ ok: true }>("/api/admin/reset", {}, pin);
