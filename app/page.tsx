export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem", maxWidth: 640 }}>
      <h1>Spikeball Tournament</h1>
      <p>
        Backend is live. The three phone-facing views (standings, current round,
        past matchups) and the admin panel arrive in Phase 3.
      </p>
      <p>
        API: <code>/api/board</code>, <code>/api/round/current</code>,{" "}
        <code>/api/round/[n]</code>, <code>/api/score</code>, and the PIN-gated{" "}
        <code>/api/admin/*</code> actions.
      </p>
    </main>
  );
}
