"use client";

import { useEffect, useState } from "react";
import { usePoll } from "../_lib/usePoll";
import { getBoard, getRound, type RoundView } from "../_lib/api";
import { Notice, StatusBadge, teamName } from "../_components/ui";

export default function PastPage() {
  const { data } = usePoll(getBoard, 8000);
  const total = data?.currentRound ?? 0;

  const [selected, setSelected] = useState<number | null>(null);
  const view = selected ?? (total > 0 ? total : null);

  const [round, setRound] = useState<RoundView | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (view == null) return;
    let alive = true;
    getRound(view)
      .then((r) => {
        if (!alive) return;
        setRound(r.round);
        setErr(null);
      })
      .catch((e) => {
        if (!alive) return;
        setErr(e instanceof Error ? e.message : "Failed to load");
      });
    return () => {
      alive = false;
    };
  }, [view]);

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Past matchups</h1>

      {total === 0 && <p className="text-sm text-slate-500">No rounds played yet.</p>}

      {total > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              onClick={() => setSelected(n)}
              className={`h-8 w-8 rounded text-sm font-medium ${
                n === view
                  ? "bg-emerald-600 text-white"
                  : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      )}

      {err && <Notice>{err}</Notice>}

      {round && (
        <ul className="space-y-3">
          {round.games.map((g) => {
            const aWon = g.scoreA != null && g.scoreB != null && g.scoreA > g.scoreB;
            const bWon = g.scoreA != null && g.scoreB != null && g.scoreB > g.scoreA;
            return (
              <li key={g.id} className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    Net {g.net + 1}
                  </span>
                  <StatusBadge status={g.status} />
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className={`flex-1 text-right ${aWon ? "font-semibold" : ""}`}>
                    {teamName(g.teamA)}
                  </span>
                  <span className="tabular-nums text-slate-700">
                    {g.scoreA ?? "–"} : {g.scoreB ?? "–"}
                  </span>
                  <span className={`flex-1 ${bWon ? "font-semibold" : ""}`}>
                    {teamName(g.teamB)}
                  </span>
                </div>
              </li>
            );
          })}
          {round.sitOut.length > 0 && (
            <p className="text-sm text-slate-500">
              <span className="font-medium text-slate-600">Sat out:</span>{" "}
              {round.sitOut.map((p) => p.name).join(", ")}
            </p>
          )}
        </ul>
      )}
    </div>
  );
}
