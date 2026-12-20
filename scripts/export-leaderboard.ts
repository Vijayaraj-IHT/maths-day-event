import { getConfig } from "../lib/config.js";
import { getRedisStore } from "../lib/store.js";

async function main(): Promise<void> {
  const cfg = getConfig();
  const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
  const entries = await store.top(500);

  console.log("rank,name,score,correct,totalMs,submittedAt");
  entries.forEach((e, idx) => {
    const safeName = `"${e.name.replace(/"/g, '""')}"`;
    console.log(`${idx + 1},${safeName},${e.score},${e.correct},${e.totalMs},${new Date(e.submittedAt).toISOString()}`);
  });
}

main().catch((err) => {
  console.error("Export failed:", err);
  process.exit(1);
});
