// Snapshot the live database into archive/<name>/snapshot.json.
//
// The DB holds exactly one tournament at a time and `Reset database` wipes it, so
// run this before resetting for the next event. JSON rather than a SQL dump because
// the point is to review a past tournament, not to restore it: every derived number
// (ratings, partner/opponent counts, the standings grid) is recomputed from these
// rows by the pure modules in src/lib, which take plain objects.
//
// Run with:  npm run archive -- <name>
//   e.g.     npm run archive -- 2026-09-tournament
//
// Re-running with the same name overwrites that snapshot.
import { mkdirSync, writeFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

const name = process.argv[2];
if (!name) {
  console.error("Usage: npm run archive -- <name>   (e.g. 2026-09-tournament)");
  process.exit(1);
}
if (!/^[\w.-]+$/.test(name)) {
  console.error("Name must be a single path segment: letters, digits, . _ -");
  process.exit(1);
}

const sql = neon(url);

const [players, rounds, games, meta] = await Promise.all([
  sql`select id, name, seeded from players order by id`,
  sql`select round_no, status, sit_out from rounds order by round_no`,
  sql`select id, round_no, team_a, team_b, net, score_a, score_b, status
        from games order by id`,
  sql`select current_round, phase, final_four, seed_separation_rounds
        from meta where id = 1`,
]);

const dir = new URL(`../archive/${name}/`, import.meta.url);
mkdirSync(dir, { recursive: true });

const snapshot = {
  // Column names are the raw DB spelling (snake_case), so a snapshot stays readable
  // against schema.sql without knowing the app's camelCase mapping layer.
  archivedAt: new Date().toISOString(),
  schema: "players, rounds, games, meta — see schema.sql",
  meta: meta[0] ?? null,
  players,
  rounds,
  games,
};

const file = new URL("snapshot.json", dir);
writeFileSync(file, JSON.stringify(snapshot, null, 2) + "\n");

const scored = games.filter((g) => g.score_a !== null).length;
console.log(`Archived to archive/${name}/snapshot.json`);
console.log(
  `  ${players.length} players · ${rounds.length} rounds · ${games.length} games (${scored} scored)`,
);
