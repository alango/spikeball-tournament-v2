"use client";

import { useState } from "react";
import type { FormCell, GameStatus, PlayerRef } from "../_lib/api";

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

/**
 * A trigger that reveals a small tooltip, centred: on hover (desktop) OR on tap
 * (mobile, where there's no hover) — the trigger is a button that toggles the tip.
 * Click is a no-op on desktop (hover-only, per design).
 *
 * `placement` drops the tip below the trigger instead of above. The standings table
 * scrolls horizontally, and a scroll container clips vertically too, so a tall tip on
 * the top row would be cut off against the table's edge — those flip downward.
 */
function Tip({
  children,
  tip,
  ariaLabel,
  placement = "above",
}: {
  children: React.ReactNode;
  tip: React.ReactNode;
  ariaLabel: string;
  placement?: "above" | "below";
}) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        if (window.matchMedia("(hover: none)").matches) setOpen((o) => !o);
      }}
      onBlur={() => setOpen(false)}
      aria-label={ariaLabel}
      className="group relative block cursor-default bg-transparent"
    >
      {children}
      <span
        className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white group-hover:block ${
          placement === "below" ? "top-full mt-1" : "bottom-full mb-1"
        } ${open ? "block" : "hidden"}`}
      >
        {tip}
      </span>
    </button>
  );
}

/**
 * Shorter than they are wide: height is what the standings pay for twice over (a
 * ~12-round day wraps to two rows, in every one of ~20 player rows), while the width
 * is what carries the W/L glyph. Boxes tighten further below `sm` so a full row
 * still fits a phone-width column.
 */
const FORM_BOX =
  "flex h-3 w-4 items-center justify-center rounded-sm text-[9px] font-semibold leading-none sm:h-4 sm:w-5 sm:text-[11px]";

const FORM_STYLE: Record<FormCell["outcome"], { cls: string; glyph: string; label: string }> = {
  win: { cls: "bg-emerald-100 text-emerald-700", glyph: "W", label: "Won" },
  loss: { cls: "bg-rose-100 text-rose-700", glyph: "L", label: "Lost" },
  pending: { cls: "bg-slate-100 text-slate-400", glyph: "·", label: "Awaiting score" },
  sat: { cls: "text-slate-300", glyph: "–", label: "Sat out" },
  none: { cls: "text-slate-200", glyph: "·", label: "Not in this round" },
};

/**
 * Squares per row. Six keeps a ~12-round day to two rows while staying narrow
 * enough to leave W–L and the points columns on a phone screen (SPEC §6 wants
 * rating and record read side by side). It was five, which spent a whole extra
 * row of height on a sixth round.
 */
const FORM_COLS = 6;

/**
 * A player's tournament so far as one square per round, reading left-to-right in
 * round order and wrapping every {@link FORM_COLS}. `formMap` gives every player a
 * cell per round, so rows are column-aligned without padding the grid out — padding
 * only cost width, since every row has the same number of squares anyway.
 */
export function FormSquares({
  form,
  tipBelow = false,
}: {
  form: FormCell[];
  /**
   * Top table row: only its FIRST grid row is short of headroom (a later grid row
   * has the rows above it to open into), so just those flip downward.
   */
  tipBelow?: boolean;
}) {
  // Exactly as many tracks as there are squares to put in them, up to FORM_COLS, at
  // max-content each. Tailwind's grid-cols-N is minmax(0, 1fr), which both squashes
  // the squares when the column is tight and reserves empty tracks when a day is
  // shorter than one full row — so the track list is set here instead.
  const cols = Math.min(form.length, FORM_COLS);
  return (
    <span
      className="inline-grid gap-x-0.5 gap-y-px align-middle"
      style={{ gridTemplateColumns: `repeat(${cols}, max-content)` }}
    >
      {form.map((cell, i) => (
        <FormSquare
          key={cell.roundNo}
          cell={cell}
          tipBelow={tipBelow && i < FORM_COLS}
        />
      ))}
    </span>
  );
}

/**
 * One round's square. The hover recounts that game from this player's side — who
 * they partnered, who they played, and the score their way round — so the grid
 * answers "what happened there?" and not just "won or lost".
 */
function FormSquare({ cell, tipBelow }: { cell: FormCell; tipBelow: boolean }) {
  const style = FORM_STYLE[cell.outcome];
  const square = <span className={`${FORM_BOX} ${style.cls}`}>{style.glyph}</span>;
  const score =
    cell.pointsFor !== null && cell.pointsAgainst !== null
      ? `${cell.pointsFor}–${cell.pointsAgainst}`
      : null;
  const versus = cell.teammate
    ? `with ${cell.teammate} vs ${cell.opponents?.join(" & ")}`
    : null;
  const summary = [`Round ${cell.roundNo}`, style.label, versus, score]
    .filter(Boolean)
    .join(", ");

  return (
    <Tip
      placement={tipBelow ? "below" : "above"}
      ariaLabel={summary}
      tip={
        <span className="block text-left leading-snug">
          <span className="block text-slate-300">
            Round {cell.roundNo}
            {!versus && ` · ${style.label}`}
          </span>
          {cell.teammate && <span className="block">with {cell.teammate}</span>}
          {cell.opponents && (
            <span className="block">
              vs <span className="text-slate-300">{cell.opponents.join(" & ")}</span>
            </span>
          )}
          {/* The outcome rides on line one when there's no matchup to show, so a
              sit-out doesn't say "Sat out" twice. */}
          {versus && <span className="block tabular-nums">{score ?? style.label}</span>}
        </span>
      }
    >
      {square}
    </Tip>
  );
}
