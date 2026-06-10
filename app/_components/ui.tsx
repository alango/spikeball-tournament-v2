import type { GameStatus, PlayerRef } from "../_lib/api";

export function teamName(team: PlayerRef[]): string {
  return team.map((p) => p.name).join(" & ");
}

const BADGE: Record<GameStatus, { label: string; cls: string }> = {
  scheduled: { label: "Awaiting", cls: "bg-slate-100 text-slate-500" },
  reported: { label: "Reported", cls: "bg-amber-100 text-amber-700" },
  confirmed: { label: "Final", cls: "bg-emerald-100 text-emerald-700" },
};

export function StatusBadge({ status }: { status: GameStatus }) {
  const b = BADGE[status];
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${b.cls}`}>{b.label}</span>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
      {children}
    </p>
  );
}
