"use client";

import { useState } from "react";
import { usePoll } from "../_lib/usePoll";
import { getCurrentRound, reportScore, type GameView } from "../_lib/api";
import { validateScore } from "@/lib/scoring";
import { Notice, StatusBadge, teamName } from "../_components/ui";

export default function RoundPage() {
  const { data, error, refresh } = usePoll(getCurrentRound);
  const round = data?.round ?? null;

  return (
    <div>
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-bold">Current round</h1>
        {round && (
          <span className="text-sm text-slate-500">
            Round {round.roundNo}
            {round.status === "locked" ? " · locked" : ""}
          </span>
        )}
      </header>

      {error && <Notice>{error}</Notice>}

      {data && !round && (
        <p className="text-sm text-slate-500">
          No round yet. The organizer generates one from the Admin tab.
        </p>
      )}

      {round && (
        <>
          <ul className="space-y-3">
            {round.games.map((g) => (
              <GameCard key={g.id} game={g} onSaved={refresh} />
            ))}
          </ul>

          {round.sitOut.length > 0 && (
            <p className="mt-4 text-sm text-slate-500">
              <span className="font-medium text-slate-600">Sitting out:</span>{" "}
              {round.sitOut.map((p) => p.name).join(", ")}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function GameCard({ game, onSaved }: { game: GameView; onSaved: () => void }) {
  const [a, setA] = useState(game.scoreA?.toString() ?? "");
  const [b, setB] = useState(game.scoreB?.toString() ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = game.status === "confirmed";

  async function save() {
    const na = Number(a);
    const nb = Number(b);
    const v = validateScore(na, nb);
    if (!v.ok) {
      setErr(v.error ?? "Invalid score");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await reportScore(game.id, na, nb);
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
          Net {game.net + 1}
        </span>
        <StatusBadge status={game.status} />
      </div>

      <div className="flex items-center gap-2">
        <span className="flex-1 text-right text-sm font-medium">{teamName(game.teamA)}</span>
        <input
          inputMode="numeric"
          aria-label={`${teamName(game.teamA)} score`}
          value={a}
          onChange={(e) => setA(e.target.value)}
          disabled={locked}
          className="w-12 rounded border border-slate-300 px-2 py-1 text-center tabular-nums disabled:bg-slate-100"
        />
        <span className="text-slate-400">–</span>
        <input
          inputMode="numeric"
          aria-label={`${teamName(game.teamB)} score`}
          value={b}
          onChange={(e) => setB(e.target.value)}
          disabled={locked}
          className="w-12 rounded border border-slate-300 px-2 py-1 text-center tabular-nums disabled:bg-slate-100"
        />
        <span className="flex-1 text-sm font-medium">{teamName(game.teamB)}</span>
      </div>

      {err && <p className="mt-2 text-xs text-rose-600">{err}</p>}

      {!locked && (
        <div className="mt-2 text-right">
          <button
            onClick={save}
            disabled={busy}
            className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save score"}
          </button>
        </div>
      )}
    </li>
  );
}
