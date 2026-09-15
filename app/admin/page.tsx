"use client";

import { useEffect, useMemo, useState } from "react";
import { usePoll } from "../_lib/usePoll";
import {
  getCurrentRound,
  getPlayers,
  adminVerify,
  adminGetPlayers,
  adminAddPlayers,
  adminSetSeeded,
  adminDeletePlayer,
  adminGetSettings,
  adminSetSeedSeparation,
  adminMatch,
  adminLock,
  adminCancel,
  adminScore,
  adminReset,
  type GameView,
  type Player,
} from "../_lib/api";
import { validateScore } from "@/lib/scoring";
import { Notice, StatusBadge, teamName } from "../_components/ui";

export default function AdminPage() {
  const [pin, setPin] = useState("");
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);

  // Try the stored PIN on load; reveal the controls only if it verifies.
  useEffect(() => {
    const stored = localStorage.getItem("adminPin") ?? "";
    setPin(stored);
    if (!stored) {
      setChecking(false);
      return;
    }
    adminVerify(stored)
      .then(() => setAuthed(true))
      .catch(() => localStorage.removeItem("adminPin"))
      .finally(() => setChecking(false));
  }, []);

  // Hooks must run unconditionally; these poll public reads regardless of auth.
  const roundPoll = usePoll(getCurrentRound);
  // Once the PIN is in, poll the roster authenticated: the `seeded` marks are only
  // returned to an authorized caller (they are organizer-only, never player-facing).
  const playersPoll = usePoll(
    () => (authed && pin ? adminGetPlayers(pin) : getPlayers()),
    8000,
  );
  const round = roundPoll.data?.round ?? null;
  const players = playersPoll.data?.players ?? [];
  const seededCount = players.filter((p) => p.seeded).length;

  // Both roster lists below read from this. The API returns players by id (i.e.
  // the order they were added), which is no help when you are hunting for one name
  // among thirty. `sensitivity: "base"` keeps a lowercase name filed under its own
  // letter rather than after Z.
  const byName = useMemo(
    () =>
      [...players].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      ),
    [players],
  );

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => {
    roundPoll.refresh();
    playersPoll.refresh();
  };

  async function run(fn: () => Promise<unknown>, okMsg: string) {
    setMsg(null);
    setErr(null);
    try {
      await fn();
      setMsg(okMsg);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Action failed");
    }
  }

  // ---- seeding ----
  // `saved` is the value the matcher will actually use; the text field is free to
  // hold an in-progress edit without the round preview jumping around.
  const [seedRounds, setSeedRounds] = useState("0");
  const [seedRoundsSaved, setSeedRoundsSaved] = useState(0);

  // Load the organizer-only reads the moment the PIN verifies. The roster refresh
  // matters as much as the settings: the poll's first tick fires at mount, before
  // `adminVerify` has resolved, so it hits the endpoint unauthenticated and gets a
  // roster with `seeded` stripped. Without this the seeded marks stay invisible
  // until the next tick — a whole poll interval of missing stars on every visit.
  const refreshPlayers = playersPoll.refresh;
  useEffect(() => {
    if (!authed || !pin) return;
    refreshPlayers();
    adminGetSettings(pin)
      .then(({ settings }) => {
        setSeedRounds(String(settings.seedSeparationRounds));
        setSeedRoundsSaved(settings.seedSeparationRounds);
      })
      .catch(() => {});
  }, [authed, pin, refreshPlayers]);

  async function saveSeedRounds() {
    const n = Number(seedRounds);
    if (!Number.isInteger(n) || n < 0) {
      setErr("Enter a whole number of rounds (0 turns it off).");
      return;
    }
    await run(
      () => adminSetSeedSeparation(pin, n),
      n === 0 ? "Seed separation off." : `Seeded players split for rounds 1–${n}.`,
    );
    setSeedRoundsSaved(n);
  }

  async function toggleSeeded(p: Player) {
    await run(
      () => adminSetSeeded(pin, p.id, !p.seeded),
      `${p.name} ${p.seeded ? "unseeded" : "seeded"}.`,
    );
  }

  // Only offered for players with no games — someone added by mistake, or who never
  // turned up. Anyone who has played stays: their rows are what the ratings and the
  // standings grid are derived from.
  async function removePlayer(p: Player) {
    if (!confirm(`Remove ${p.name} from the roster?`)) return;
    await run(() => adminDeletePlayer(pin, p.id), `${p.name} removed.`);
  }

  // ---- roster ----
  const [namesText, setNamesText] = useState("");
  async function addPlayers() {
    const names = namesText
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) {
      setErr("Enter at least one name.");
      return;
    }
    await run(() => adminAddPlayers(pin, names), `Added ${names.length} player(s).`);
    setNamesText("");
  }

  // ---- round generation ----
  const [unavailable, setUnavailable] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setUnavailable((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const nextRoundNo = (round?.roundNo ?? 0) + 1;
  // The constraint only bites when it is switched on for this round AND there are
  // at least two seeded players to keep apart.
  const separatingNextRound = nextRoundNo <= seedRoundsSaved && seededCount >= 2;

  const canGenerate = round === null || round.status === "locked";
  const canLock = round !== null && round.status === "active";
  const availableCount = players.length - unavailable.size;
  // Locking confirms every score at once, so the server refuses while any game is
  // still unscored (409). Mirror that rule here rather than letting the organizer
  // press a button that can only fail.
  const unscored = round?.games.filter((g) => g.status === "scheduled").length ?? 0;

  async function generate() {
    await run(() => adminMatch(pin, [...unavailable]), "Round generated.");
    setUnavailable(new Set());
  }

  // Discard the active round so it can be rebuilt — typically because someone
  // should have been sat out. Afterwards the panel falls back to its generate
  // state, where the unavailable picker already lives.
  async function cancelRound() {
    if (!round) return;
    const scored = round.games.filter((g) => g.status !== "scheduled").length;
    const warning = scored
      ? ` ${scored} reported score${scored === 1 ? "" : "s"} will be discarded.`
      : "";
    if (!confirm(`Cancel round ${round.roundNo} and its matchups?${warning}`)) return;
    await run(() => adminCancel(pin), `Round ${round.roundNo} cancelled.`);
  }

  // ---- reset ----
  async function reset() {
    if (!confirm("Wipe ALL players, rounds, and games? This cannot be undone.")) return;
    await run(() => adminReset(pin), "Database reset.");
  }

  function signOut() {
    localStorage.removeItem("adminPin");
    setPin("");
    setAuthed(false);
  }

  if (checking) {
    return <p className="text-sm text-slate-500">Checking…</p>;
  }

  if (!authed) {
    return (
      <LoginGate
        onUnlock={(p) => {
          localStorage.setItem("adminPin", p);
          setPin(p);
          setAuthed(true);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Admin</h1>
        <button
          onClick={signOut}
          className="text-sm text-slate-500 underline-offset-2 hover:underline"
        >
          Sign out
        </button>
      </div>

      {msg && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {msg}
        </p>
      )}
      {err && <Notice>{err}</Notice>}

      {/* Roster */}
      <Section title={`Players (${players.length})`}>
        {players.length > 0 && (
          <div className="mb-3">
            <div className="flex flex-wrap gap-1.5">
              {byName.map((p) => (
                // A chip is two controls, so it can't be one button: the name toggles
                // seeded, the × removes. The × is only rendered for a player with no
                // games — the server enforces the same rule.
                <span
                  key={p.id}
                  className={`inline-flex items-center rounded-full text-xs ${
                    p.seeded
                      ? "border border-amber-300 bg-amber-100 font-medium text-amber-800"
                      : "border border-slate-300 bg-white text-slate-600"
                  }`}
                >
                  <button
                    onClick={() => toggleSeeded(p)}
                    title={p.seeded ? "Seeded — tap to unseed" : "Tap to mark as seeded"}
                    className={`py-1 pl-2.5 ${p.games === 0 ? "pr-1" : "pr-2.5"}`}
                  >
                    {p.seeded ? `★ ${p.name}` : p.name}
                  </button>
                  {p.games === 0 && (
                    <button
                      onClick={() => removePlayer(p)}
                      title={`Remove ${p.name} — no games played`}
                      aria-label={`Remove ${p.name}`}
                      className="py-1 pl-1 pr-2 text-sm leading-none text-slate-400 hover:text-rose-600"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {/* The space between the expression and "seeded" needs to be explicit:
                  written as a plain literal it renders "(8seeded)". */}
              Tap a name to mark them seeded ({seededCount}
              {" seeded). Players never see this. × removes someone who "}
              hasn&apos;t played a game yet.
            </p>
          </div>
        )}
        <textarea
          value={namesText}
          onChange={(e) => setNamesText(e.target.value)}
          placeholder="New names, one per line or comma-separated"
          rows={3}
          className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
        />
        <Button onClick={addPlayers}>Add players</Button>
      </Section>

      {/* Seeding */}
      <Section title="Seeding">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm text-slate-600" htmlFor="seedRounds">
            Keep seeded players off the same team for the first
          </label>
          <input
            id="seedRounds"
            inputMode="numeric"
            value={seedRounds}
            onChange={(e) => setSeedRounds(e.target.value)}
            className="w-14 rounded border border-slate-300 px-2 py-1 text-center text-sm tabular-nums"
          />
          <span className="text-sm text-slate-600">rounds</span>
          <Button onClick={saveSeedRounds}>Save</Button>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          0 turns it off. It is a strong preference, not a hard rule — avoiding a
          repeat partnership still wins if the two ever collide.
        </p>
      </Section>

      {/* Round control */}
      <Section title="Round">
        {round && (
          <p className="mb-2 text-sm text-slate-600">
            Round {round.roundNo} — {round.status}
          </p>
        )}

        {canGenerate && (
          <>
            {players.length > 0 && (
              <div className="mb-2">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">
                  Unavailable this round (forced sit-out)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {byName.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => toggle(p.id)}
                      className={`rounded-full px-2.5 py-1 text-xs ${
                        unavailable.has(p.id)
                          ? "bg-slate-700 text-white"
                          : "border border-slate-300 bg-white text-slate-600"
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-400">{availableCount} playing</p>
              </div>
            )}
            {separatingNextRound && (
              <p className="mb-1 text-xs text-amber-700">
                Round {nextRoundNo} of {seedRoundsSaved}: the {seededCount} seeded
                players will be split across teams.
              </p>
            )}
            <Button onClick={generate}>Generate next round</Button>
          </>
        )}

        {canLock && (
          <>
            <ul className="mb-3 space-y-2">
              {round.games.map((g) => (
                <AdminGameRow key={g.id} game={g} pin={pin} onSaved={refresh} />
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => run(() => adminLock(pin), "Round locked.")}
                disabled={unscored > 0}
              >
                Lock round
              </Button>
              <button
                onClick={cancelRound}
                className="mt-2 rounded border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel round
              </button>
            </div>
            {unscored > 0 && (
              <p className="mt-1 text-xs text-slate-400">
                {unscored} game{unscored === 1 ? "" : "s"} still need
                {unscored === 1 ? "s" : ""} a score.
              </p>
            )}
          </>
        )}
      </Section>

      {/* Danger zone */}
      <Section title="Danger zone">
        <button
          onClick={reset}
          className="rounded bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700"
        >
          Reset database
        </button>
        <p className="mt-1 text-xs text-slate-400">
          Deletes all players, rounds, and games. Use to start a fresh tournament.
        </p>
      </Section>
    </div>
  );
}

function LoginGate({ onUnlock }: { onUnlock: (pin: string) => void }) {
  const [entry, setEntry] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!entry) {
      setErr("Enter the PIN.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await adminVerify(entry);
      onUnlock(entry);
    } catch {
      setErr("Incorrect PIN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xs">
      <h1 className="mb-4 text-xl font-bold">Admin</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="rounded-lg border border-sky-100 bg-white p-4"
      >
        <label className="mb-1 block text-sm font-medium text-slate-700">PIN</label>
        <input
          type="password"
          autoFocus
          value={entry}
          onChange={(e) => setEntry(e.target.value)}
          className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
        />
        {err && <p className="mt-2 text-xs text-rose-600">{err}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-3 w-full rounded bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {busy ? "Checking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-sky-100 bg-white p-4">
      <h2 className="mb-2 text-sm font-semibold text-slate-700">{title}</h2>
      {children}
    </section>
  );
}

function Button({
  onClick,
  children,
  disabled = false,
}: {
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="mt-2 rounded bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-teal-600"
    >
      {children}
    </button>
  );
}

function AdminGameRow({
  game,
  pin,
  onSaved,
}: {
  game: GameView;
  pin: string;
  onSaved: () => void;
}) {
  const [a, setA] = useState(game.scoreA?.toString() ?? "");
  const [b, setB] = useState(game.scoreB?.toString() ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      await adminScore(pin, game.id, na, nb);
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded border border-sky-100 p-2">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs text-teal-600/80">Net {game.net + 1}</span>
        <StatusBadge status={game.status} />
      </div>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-right text-sm">{teamName(game.teamA)}</span>
        <input
          inputMode="numeric"
          value={a}
          onChange={(e) => setA(e.target.value)}
          className="w-12 rounded border border-slate-300 px-2 py-1 text-center tabular-nums"
        />
        <span className="text-slate-400">–</span>
        <input
          inputMode="numeric"
          value={b}
          onChange={(e) => setB(e.target.value)}
          className="w-12 rounded border border-slate-300 px-2 py-1 text-center tabular-nums"
        />
        <span className="flex-1 text-sm">{teamName(game.teamB)}</span>
      </div>
      {err && <p className="mt-1 text-xs text-rose-600">{err}</p>}
      {/* Below the scores rather than beside them, as on the round page: inline, the
          full-width button crushed the team names into three lines on a phone. */}
      <div className="mt-2 text-right">
        <button
          onClick={save}
          disabled={busy}
          className="rounded bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save score"}
        </button>
      </div>
    </li>
  );
}
