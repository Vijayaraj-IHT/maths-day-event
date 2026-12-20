# Maths Week Online Quiz — Production Build

Official Maths Club Mepco online quiz (Sun 20 Dec 2026, 10:00–20:00 IST).

## Architecture
- `public/`: Static frontend (no build step, strict CSP `default-src 'self'`).
- `api/`: Thin Vercel Serverless Functions (`questions`, `check`, `submit`, `leaderboard`).
- `lib/`: Core business logic, HMAC progress tokens, zod contracts, scoring, Redis store, rate limiting.
- `shared/constants.ts`: Single source of truth for sections, points, time limits, and totals (23 questions / 140 max points).

## Local Development
```bash
npm ci
npm run typecheck
npm test
```

Copy `.env.example` to `.env.local` and populate Upstash Redis + `TOKEN_SECRET` (>=32 random bytes) before running `vercel dev`.
