# Event-Day Runbook — Maths Week Quiz (20 Dec 2026)

## T-1 Day (Sat 19 Dec)
- Verify Preview URL against `docs/ENGINEERING-PREP.md` §7 acceptance checklist.
- Confirm `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `TOKEN_SECRET`, `EVENT_START`, `EVENT_END`, and `ADMIN_TOKEN` are set in Vercel Production & Preview.
- Confirm Redis leaderboard key `lb:2026-12-20` is clean.
- Test `scripts/export-leaderboard.ts` against Preview Redis.

## T-0 (Sun 20 Dec, 10:00–20:00 IST)
- Production freeze: no content or code changes.
- Monitor Vercel function logs and Upstash Redis command usage.
- Rate-limit hits (429) are logged server-side.
- For abuse remediation: `DEL ans:{jti} used:{jti}` (and remove offending member from `lb:2026-12-20` if needed).

## T+1 (Mon 21 Dec)
- Export final results using `scripts/export-leaderboard.ts`.
- Rotate `TOKEN_SECRET`.
- Purge Redis data after the 30-day retention window.
