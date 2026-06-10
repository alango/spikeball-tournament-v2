// Presenters: turn DB rows into name-resolved JSON for the round views. Keeping
// this here lets the current-round and past-round handlers share one shape.

import type { GameRow, RoundRow } from "./db";
import type { Player, PlayerId } from "./types";

export type NameMap = Record<PlayerId, string>;

export function nameMap(players: Player[]): NameMap {
  const m: NameMap = {};
  for (const p of players) m[p.id] = p.name;
  return m;
}

export function roundView(round: RoundRow, games: GameRow[], names: NameMap) {
  const player = (id: PlayerId) => ({ id, name: names[id] ?? `#${id}` });
  return {
    roundNo: round.roundNo,
    status: round.status,
    sitOut: round.sitOut.map(player),
    games: games.map((g) => ({
      id: g.id,
      net: g.net,
      teamA: g.teamA.map(player),
      teamB: g.teamB.map(player),
      scoreA: g.scoreA,
      scoreB: g.scoreB,
      status: g.status,
    })),
  };
}
