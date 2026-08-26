"use client";

import { usePoll } from "./_lib/usePoll";
import { getBoard } from "./_lib/api";
import { FormSquares, Notice } from "./_components/ui";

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
        // The stat columns take fixed widths so the table’s slack lands in the
        // (flexible) Player column rather than pooling beside the round grid. On a
        // phone the eight columns won’t fit, so the wrapper scrolls rather than
        // clipping — it was overflow-hidden, which would have cut off Diff. The
        // numeric columns carry their own px: at min-width the table gives them no
        // slack, and W–L/PF/PA ran together into one unreadable number.
        <div className="overflow-x-auto rounded-lg border border-amber-200/70 bg-amber-50">
          <table className="w-full text-sm">
            <thead className="bg-amber-200/60 text-left text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th className="w-8 px-3 py-2 font-medium">#</th>
                <th className="py-2 font-medium">Player</th>
                <th className="w-14 py-2 text-right font-medium">Rating</th>
                <th
                  className="w-28 px-3 py-2 text-center font-medium sm:w-36"
                  title="One square per round, oldest first — W won, L lost, – sat out"
                >
                  Rounds
                </th>
                <th className="w-12 whitespace-nowrap px-2 py-2 text-right font-medium">W–L</th>
                <th className="w-10 px-2 py-2 text-right font-medium" title="Points for">
                  PF
                </th>
                <th className="w-10 px-2 py-2 text-right font-medium" title="Points against">
                  PA
                </th>
                <th className="w-12 px-3 py-2 text-right font-medium" title="Points difference">
                  Diff
                </th>
              </tr>
            </thead>
            <tbody>
              {data.standings.map((s, i) => (
                <tr
                  key={s.id}
                  // Alternating bands of sand — the deeper one over the table's own
                  // pale sand. With eight columns the stripe is what carries the eye
                  // from a name across to its points. A final-four row keeps its green:
                  // that means something, so it outranks the stripe.
                  className={`border-t border-amber-100/70 ${
                    finalSet.has(s.id)
                      ? "bg-emerald-100/60"
                      : i % 2 === 1
                        ? "bg-amber-100/60"
                        : ""
                  }`}
                >
                  <td className="px-3 py-2 tabular-nums text-slate-400">{i + 1}</td>
                  <td className="py-2 font-medium">{s.name}</td>
                  <td className="py-2 text-right tabular-nums">{s.rating}</td>
                  <td className="px-3 py-2 text-center">
                    <FormSquares form={s.form} tipBelow={i === 0} />
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-500">
                    {s.wins}–{s.losses}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-500">{s.pointsFor}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-500">{s.pointsAgainst}</td>
                  <td
                    className={`px-3 py-2 text-right tabular-nums ${
                      s.pointsDiff > 0
                        ? "text-emerald-600"
                        : s.pointsDiff < 0
                          ? "text-rose-600"
                          : "text-slate-500"
                    }`}
                  >
                    {s.pointsDiff > 0 ? "+" : ""}
                    {s.pointsDiff}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-xs text-slate-400">
        Rating is the official sort; W–L and points are the sanity check. Tap a square
        for that round's score. Updates live.
      </p>
    </div>
  );
}
