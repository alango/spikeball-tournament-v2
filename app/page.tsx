"use client";

import { usePoll } from "./_lib/usePoll";
import { getBoard } from "./_lib/api";
import { Notice } from "./_components/ui";

export default function StandingsPage() {
  const { data, error } = usePoll(getBoard);

  const phaseLabel = !data
    ? ""
    : data.phase === "final"
      ? "Final"
      : data.currentRound > 0
        ? `Round ${data.currentRound}`
        : "Not started";

  const nameById = new Map(data?.standings.map((s) => [s.id, s.name]));
  const finalSet = new Set(data?.finalFour ?? []);

  return (
    <div>
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-bold">Standings</h1>
        <span className="text-sm text-slate-500">{phaseLabel}</span>
      </header>

      {error && <Notice>{error}</Notice>}

      {data && data.phase === "final" && data.finalFour.length > 0 && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <span className="font-semibold">Final four:</span>{" "}
          {data.finalFour.map((id) => nameById.get(id) ?? `#${id}`).join(", ")}
        </div>
      )}

      {data && data.standings.length === 0 && (
        <p className="text-sm text-slate-500">No players yet. Add them in the Admin tab.</p>
      )}

      {data && data.standings.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-8 px-3 py-2 font-medium">#</th>
                <th className="py-2 font-medium">Player</th>
                <th className="py-2 text-right font-medium">Rating</th>
                <th className="px-3 py-2 text-right font-medium">W–L</th>
              </tr>
            </thead>
            <tbody>
              {data.standings.map((s, i) => (
                <tr
                  key={s.id}
                  className={`border-t border-slate-100 ${finalSet.has(s.id) ? "bg-emerald-50/60" : ""}`}
                >
                  <td className="px-3 py-2 tabular-nums text-slate-400">{i + 1}</td>
                  <td className="py-2 font-medium">{s.name}</td>
                  <td className="py-2 text-right tabular-nums">{s.rating}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                    {s.wins}–{s.losses}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-xs text-slate-400">
        Rating is the official sort; W–L is the sanity check. Updates live.
      </p>
    </div>
  );
}
