# Engineering Preparation — Maths Week Quiz on Vercel
### Security · File Structure · Data Structures (deep spec, v1.0 — 17 Dec 2026)

**Decision context:** Sunday 20 Dec 2026, drop-in window 10:00–20:00 IST, players join randomly and play
solo. The event runs on a **custom webpage deployed to Vercel** (chosen over Kahoot/Quizizz rooms —
full design control + fixed 140-point scoring + async by construction). This document defines how the
system is structured, what data exists, and how it is secured, **before** implementation begins
(Antigravity handoff or direct implementation).

---

## 1. Architecture overview

```
Browser (player)                     Vercel project                      Upstash Redis
─────────────────                    ─────────────────────               ─────────────────
public/  static UI ──── HTTPS ────►  edge / CDN (static)                 rate-limit counters
  index.html, quiz.html, css, js,      │                                 progress state (per attempt)
  images (12 PNGs)                     ├─ api/questions.ts  ────────────► (issues progress cookie)
                                       ├─ api/check.ts      ────────────► writes answer, returns
                                       │     (per-question verify)         correctness + feedback
                                       ├─ api/submit.ts     ────────────► computes score server-side,
                                       │     (final scoring)               writes leaderboard entry
                                       └─ api/leaderboard.ts ───────────► reads top-N (ZSET)

Design rules that drive everything:
  R1  The answer key NEVER leaves the server (no `correct`, no `feedback` in client JS).
  R2  The score is NEVER computed or trusted from the client.
  R3  The server is stateless except for Redis (tokens are HMAC-signed; answers are staged in Redis).
  R4  Every input is validated at the boundary (zod) and every response is same-origin only.
  R5  The event window is enforced server-side, not just by the countdown.
```

---

## 2. File structure

```
maths-week-quiz/
├── vercel.json                  # security headers, routing, env wiring (see §5.2)
├── package.json                 # minimal deps: zod, @upstash/redis, @upstash/ratelimit, vitest
├── package-lock.json            # committed — reproducible builds (supply-chain control)
├── tsconfig.json                # strict: true, noUncheckedIndexedAccess
├── .env.example                 # every secret documented, no values
├── .gitignore                   # .env*, .vercel, node_modules, coverage
├── README.md                    # dev / deploy / event-day quickstart
│
├── docs/
│   ├── ENGINEERING-PREP.md      # this document
│   └── RUNBOOK-EVENT-DAY.md     # freeze, monitor, export, incident steps
│
├── public/                      # ← static frontend, deploys as-is (no build step)
│   ├── index.html               # landing page (countdown, rules, sections)
│   ├── quiz.html                # quiz shell
│   ├── css/style.css            # design tokens + components (existing, unchanged)
│   ├── js/
│   │   ├── config.js            # API base, EVENT window constants (no secrets)
│   │   ├── countdown.js         # landing countdown (moved out of inline <script> for CSP)
│   │   ├── api.js               # fetch wrappers: getQuestions / checkAnswer / submit / leaderboard
│   │   ├── quiz.js              # UI state machine, timers, rendering (NO answer knowledge)
│   │   └── sanitize.js          # escapeHtml + name pre-checks (UX only — server re-validates)
│   └── images/                  # q01…q15 PNGs (12 files, ~1.9 MB total)
│
├── api/                         # Vercel functions (TypeScript) — thin handlers only
│   ├── questions.ts             # GET  → public question set (§4.2)
│   ├── check.ts                 # POST → verify one answer (§4.2)
│   ├── submit.ts                # POST → final score + leaderboard write (§4.2)
│   └── leaderboard.ts           # GET  → top 10 (§4.2)
│
├── lib/                         # all real logic lives here (imported by api/ and tests/)
│   ├── types.ts                 # domain types (§4.1)
│   ├── contracts.ts             # request/response schemas = zod (single source of truth)
│   ├── answer-key.ts            # SERVER-ONLY: correct options + feedback for23 questions
│   ├── scoring.ts               # pure: answers[] → {score, correctCount}
│   ├── tokens.ts                # HMAC-SHA256 progress cookie: issue/verify (Web Crypto)
│   ├── validate.ts              # name sanitization, ms bounds, payload caps
│   ├── store.ts                 # LeaderboardStore interface + RedisStore implementation
│   ├── ratelimit.ts             # fixed-window counter per IP+route (Redis INCR/EXPIRE)
│   ├── security.ts              # ip hashing, event-window check, origin check
│   └── config.ts                # typed env loading, fail-fast at cold start
│
├── shared/
│   └── constants.ts             # sections, points, time limits, TOTAL=23, MAX_SCORE=140
│
├── tests/
│   ├── scoring.test.ts          # every question's answer → expected points (140 total)
│   ├── validate.test.ts         # XSS names, oversized payloads, bad ms
│   ├── tokens.test.ts           # forge/replay/expiry cases must fail
│   └── store.test.ts            # tie-break ordering (score desc, earlier first)
│
├── scripts/
│   └── export-leaderboard.ts    # → CSV (and optional Google Sheets push)
│
└── .github/workflows/ci.yml     # optional: typecheck + tests on PR (Vercel runs build checks too)
```

**Why this shape**
- `api/` thin, `lib/` deep → business logic is unit-testable without invoking serverless functions.
- `public/` stays build-free → deploy risk is near zero; Antigravity only adds the API layer.
- `shared/constants.ts` is the *only* place points/time-limits exist → UI, scoring, and tests can't drift.
- Nothing secret is reachable from `public/` (Vercel never serves files outside `public/` for static, and
  functions read env at runtime).

---

## 3. Security design

### 3.1 Threat model (what we defend against)

| # | Threat | Vector | Control |
|---|---|---|---|
| T1 | Read answers from source | View-source on `questions.js` | **R1** — answer key only in `lib/answer-key.ts`; client receives opaque option ids |
| T2 | Skip questions / pre-fetch answers | Calling `check` out of order | **HMAC progress cookie**: each check requires `n == questionIndex`, cookie re-issued with `n+1`, `HttpOnly` so JS can't tamper |
| T3 | Fake a high score | Forged `submit` payload with score | **R2** — submit carries no score; server recomputes from Redis-staged answers |
| T4 | Replay a good attempt | Replaying submit/cookie | Cookie carries `jti` (attempt id) + `exp`; submit marks `jti` used (`SET NX`), single-use |
| T5 | XSS via display name | `<img onerror=…>` in name | Server: NFKC-normalize, strip control chars, regex `^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,23}$`, reject otherwise. Client: always render via `textContent`/`escapeHtml` |
| T6 | Spam / ballot stuffing | Scripted `submit` loop | Per-IP fixed-window rate limits (check 10/min, submit 5/min) + Vercel WAF + name-dedup policy |
| T7 | CSRF | Cross-site auto-POST | SameSite=Strict cookies + `Origin` header must equal site origin for all POSTs |
| T8 | Clickjacking | iframe embedding | `frame-ancestors 'none'` (+ `X-Frame-Options: DENY`) |
| T9 | MIME sniffing / injection | Response smuggling | `X-Content-Type-Options: nosniff`, strict CSP, JSON responses only with correct content-type |
| T10 | Secret exfiltration | Client bundle inspection | Secrets only in Vercel env (encrypted at rest, runtime-only); zero `NEXT_PUBLIC_*`/`VITE_*` secrets |
| T11 | Dependency compromise | Supply chain | Lockfile committed, dep count ≤5 runtime, `npm audit` in CI, no CDN scripts (CSP `script-src 'self'`) |
| T12 | Play outside the window | Clock tampering / after-hours | Server enforces `EVENT_START/END` (IST offsets in env) on `check` and `submit` |
| T13 | Credential stuffing on admin | Admin endpoints | Admin token (random32 bytes) in env, `Authorization: Bearer`, route separate & rate-limited |
| T14 | PII leakage | Storing more than needed | Store display name + scores only; IP stored as HMAC hash (abuse forensics), purged with data |

### 3.2 Browser hardening — exact `vercel.json` headers

```jsonc
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains; preload" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=(), payment=()" },
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
        { "key": "Cross-Origin-Resource-Policy", "value": "same-origin" },
        { "key": "Content-Security-Policy", "value":
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
            "connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; " +
            "form-action 'self'; frame-ancestors 'none'" },
        { "key": "Cache-Control", "value": "no-store" }   // api/* gets this via function config
      ]
    },
    {
      "source": "/images/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=86400, immutable" }]
    }
  ]
}
```

**CSP forces one refactor:** today's countdown is an inline `<script>` — move it to `public/js/countdown.js`
(already in the structure above). No inline scripts, no inline event handlers, no external origins.

### 3.3 API hardening (per endpoint)

| Endpoint | Method | Rate limit | Payload cap | Validation | Response |
|---|---|---|---|---|---|
| `/api/questions` | GET | 30/min/IP | — | event window open | public questions (**no correct/fb**) |
| `/api/check` | POST | 10/min/IP | 512 B | zod: `qid ∈ set`, answer = optionId or integer; progress cookie `n == index` | `{correct, points, feedback}` + rotated cookie |
| `/api/submit` | POST | 5/min/IP | 1 KB | zod: `name` (regex), `totalMs ∈ [60_000, 1_000_000]`, cookie `n ==23`, `jti` unused, window open | `{rank, score, totalMs}` |
| `/api/leaderboard` | GET | 60/min/IP | — | — | top10: `{name, score, totalMs, submittedAt}` (no sid, no IP) |

Common: `Origin` must match on POSTs · JSON `content-type` enforced · errors are generic
(`{error: "invalid_request"}`) with no stack traces · every handler wrapped in a `withSecurity()` helper
that applies rate limit → origin check → zod parse → try/catch with logged-but-hidden internals.

### 3.4 Secrets & environment

```bash
# .env.example — copied to Vercel → Project → Settings → Environment Variables
UPSTASH_REDIS_REST_URL=        # leaderboard + rate limit + staged answers
UPSTASH_REDIS_REST_TOKEN=
TOKEN_SECRET=                  # ≥32 random bytes; HMAC for progress cookies (openssl rand -base6432)
EVENT_START=2026-12-20T10:00:00+05:30
EVENT_END=2026-12-20T20:00:00+05:30
ADMIN_TOKEN=                   # for /scripts export & manual ops
```
Rules: separate values for Preview vs Production · rotate `TOKEN_SECRET` after the event ·
never log values · `.env*` git-ignored (only `.env.example` committed) · Vercel encrypts env at rest.

### 3.5 Privacy & retention
- Collected: display name, score, correct count, total ms, timestamp, **hashed** IP (HMAC w/ daily salt).
- No accounts, no email, no cookies beyond the attempt-scoped `HttpOnly` progress cookie.
- Retention: leaderboard kept30 days, then purged (`scripts/export` first, Redis `DEL`).
- Players see only top-10 names + their own result.

### 3.6 Supply chain & CI
- Runtime deps: `zod`, `@upstash/redis` (+ optional `@upstash/ratelimit`). Nothing else.
- `npm ci` everywhere; lockfile diff reviewed; `npm audit --production` gate in CI.
- Tests must run without real secrets (test doubles for Redis).
- Vercel Git integration: PR → **Preview URL** (verify checklist §7) → merge → Production.

---

## 4. Data structures

### 4.1 Domain types (`lib/types.ts`)

```ts
export type SectionId = "A" | "B" | "C" | "D" | "E";
export type QuestionType = "mcq" | "tf" | "numeric";

/** What the browser is allowed to see — deliberately has NO answer fields. */
export interface PublicQuestion {
  id: string;                    // "A1" … "E1"
  idx: number;                   //0..22 — order is fixed and enforced by the progress cookie
  sec: SectionId;
  type: QuestionType;
  text: string;
  image?: string;                // "/images/q01-grid-4x4.png"
  options?: Option[];            // mcq/tf only — ids are opaque & stable, order may be shuffled
  timeLimitSec: number;          // from shared/constants.ts (45|30|30|45|60)
}
export interface Option { id: string; label: string }   // id = "b2"-style stable key, NOT the index

/** Server-only truth. Never serialized to the client. */
export interface AnswerKeyEntry {
  qid: string;
  type: QuestionType;
  correctOptionId?: string;      // mcq/tf — keyed by stable option id (survives shuffling)
  correctValue?: number;         // numeric:25 |42 |66 |22
  feedback: string;
  points: number;                // A/B=6, C/D=5, E=20
}

/** What the client sends to /api/check — the player's pick for ONE question. */
export type CheckAnswer =
  | { kind: "option"; optionId: string }     // mcq/tf
  | { kind: "value"; value: number };        // numeric

/** Server-side staged record of one attempt (Redis `ans:{jti}`, TTL30 min). */
export interface AttemptRecord {
  jti: string;                   // attempt id (uuid)
  startedAt: number;             // epoch ms
  answers: { qid: string; answer: CheckAnswer; correct: boolean }[];
}

/** Leaderboard row (what players see). */
export interface LeaderboardEntry {
  name: string;                  // sanitized display name
  score: number;                 //0..140 — server-computed
  correct: number;               //0..23
  totalMs: number;               // tie-break input: smaller wins on equal score
  submittedAt: number;           // epoch ms — official tie-break: earlier wins
}
```

### 4.2 API contracts (zod schemas are the single source of truth)

```
GET /api/questions
 200 → { questions: PublicQuestion[] }            // no correct, no feedback, ids opaque
 403 → { error: "event_closed" }                  // outside EVENT_START..END (IST)

POST /api/check            body: { qid: string, answer: CheckAnswer }
 headers: Cookie: progress=<signed> (absent for idx0), Origin: <site>
 200 → { correct: boolean, points: number, feedback: string }
 Set-Cookie: progress=<HMAC(n+1)>; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=1800
 400 invalid payload ·403 wrong order (n ≠ idx) / event_closed / bad origin ·429 rate_limited

POST /api/submit           body: { name: string, totalMs: number }
 headers: Cookie: progress=<signed n=23>, jti=<attempt id>
 200 → { score: number, correct: number, rank: number, submittedAt: number }
 400 name/ms invalid ·403 incomplete attempt or replay or event_closed ·429 rate_limited

GET /api/leaderboard
 200 → { entries: LeaderboardEntry[] }            // top10, sorted per §4.4
```

**Progress cookie payload** (`lib/tokens.ts`):
```ts
interface ProgressClaims {
  jti: string;    // attempt id (uuid v4)
  n: number;      // how many questions have been verified so far (0..23)
  exp: number;    // epoch seconds, now +30 min
}
// token = base64url(JSON) + "." + base64url(HMAC-SHA256(TOKEN_SECRET, payload))
// verify: constant-time compare, exp check, then n must equal question.idx
```

### 4.3 Answer key (`lib/answer-key.ts`) — shape only, content from approved V2.1

```ts
export const ANSWER_KEY: Record<string, AnswerKeyEntry> = {
  A1: { qid:"A1", type:"mcq", correctOptionId:"opt-c", feedback:"16+9+4+1 =30 …", points:6 },
  A6: { qid:"A6", type:"numeric", correctValue:25, feedback:"100−25π → k=25", points:6 },
  C2: { qid:"C2", type:"tf", correctOptionId:"opt-true", feedback:"TRUE — wording trap", points:5 },
  // … all23 entries; unit test assertsΣ points ===140
};
```

### 4.4 Storage schema (Upstash Redis)

| Key | Type | Field / member | Purpose | TTL |
|---|---|---|---|---|
| `ans:{jti}` | HASH | `record` → JSON `AttemptRecord` | staged answers (server truth for scoring) |30 min |
| `used:{jti}` | STRING | `"1"` (`SET NX`) | submit replay guard |24 h |
| `lb:2026-12-20` | ZSET | member `sid:{jti}` · score = `points * 1e13 + (1e13 − submittedAt)` | leaderboard |30 d |
| `lbmeta:{jti}` | HASH | `name, score, correct, totalMs, submittedAt` | display data for top-N |30 d |
| `rl:{route}:{ipHash}:{window}` | STRING | INCR counter | fixed-window rate limit |60 s |

**Ranking math (score desc, earlier submission wins ties):**
`composite = score *10^13 + (10^13 − submittedAt)`
- score range0–140 → `score*10^13` ≤1.4×10^15 <2^53 (exact in IEEE double) ✓
- equal scores → larger composite for the **smaller** `submittedAt` (earlier) ✓
- `ZREVRANGE lb:2026-12-2009 WITHSCORES` → ranks; hydrate names from `lbmeta`.

**Store abstraction** (`lib/store.ts`) keeps the door open for a Google Sheets mirror:
```ts
export interface LeaderboardStore {
  stageAttempt(rec: AttemptRecord): Promise<void>;
  getAttempt(jti: string): Promise<AttemptRecord | null>;
  commitSubmission(e: LeaderboardEntry & { sid: string }): Promise<{ rank: number }>;
  top(n: number): Promise<LeaderboardEntry[]>;
  markUsed(jti: string): Promise<boolean>;     // false if already used
}
// RedisStore (default) · SheetsStore (optional adapter → existing Leaderboard sheet, async mirror)
```

### 4.5 Scoring (pure function, fully unit-tested)

```ts
// lib/scoring.ts — the ONLY place points are summed
export function scoreAttempt(rec: AttemptRecord): { score: number; correct: number } {
  // compare rec.answers[i] against ANSWER_KEY — optionId equality or numeric equality
}
// Test matrix: every one of the23 questions individually, plus Σ ===140 when all correct,
// plus wrong-answer and missing-answer cases.
```

---

## 5. Frontend data flow (what changes vs the current build)

1. `GET /api/questions` → render question `n` with **shuffled option order** (shuffle client-side is fine —
   correctness is by `optionId`, not position).
2. Player answers → `POST /api/check` → green/red + feedback (identical UX to today) → cookie rotates to `n+1`.
   Timer expiry still auto-fails locally for UX; server only cares that checks happen in order.
3. `POST /api/submit {name, totalMs}` with `progress(n=23)` + `jti` cookie → **server scores** → returns rank.
4. Results screen renders server response; leaderboard screen calls `GET /api/leaderboard`.
5. Removed from client entirely: `correct`, `feedback`, any local score accumulation used for the official
   result (local echo on the results screen is allowed, clearly labelled until server confirms).

---

## 6. Event-day operations (runbook summary)

- **T−1 day:** preview deploy verified with §7 checklist; `TOKEN_SECRET` set; Redis clean; export script tested.
- **T−0 (10:00 IST):** production freeze — content changes off; monitor Vercel logs + Redis usage.
- **During:** rate-limit hits are logged (not shown to player beyond429); admin can re-sync leaderboard
  from `lbmeta` via `scripts/export-leaderboard.ts` (pushes CSV / optional Sheets mirror).
- **Abuse:** suspicious `jti`s → `DEL ans:{jti} used:{jti}` (admin token required).
- **T+1:** export results → purge Redis (30-day policy) → rotate `TOKEN_SECRET` → archive zip in Drive.

---

## 7. Acceptance checklist (before going live)

- [ ] `curl -I` shows HSTS, nosniff, DENY, full CSP; **no** `unsafe-inline` in CSP
- [ ] View-source of quiz page/JS contains **zero** answer/feedback strings
- [ ] Out-of-order `/api/check` returns403; modified cookie fails HMAC; replayed submit returns403
- [ ] Name `<script>alert(1)</script>` rejected at API; rendered safely even if stored
- [ ] `totalMs=5000` or `score=999` style payloads cannot influence the stored score
- [ ] Requests outside `EVENT_START/END` (IST) get `event_closed`
- [ ] Rate limits trip (check >10/min →429)
- [ ] All12 images load; mobile viewport OK; timer expiry marks wrong
- [ ] `npm test` green: scoring matrix Σ140, token forge cases, tie-break ordering
- [ ] Preview URL signed off by Deepak (content) + organiser (design)

---

## 8. Migration path from the current working build

1. `public/` ← copy existing site; split inline `<script>` into `countdown.js` (CSP compliance).
2. Strip `correct`/`fb` from `questions.js` → generate `lib/answer-key.ts` + `public` question JSON (tests verify parity with the approved V2.1 CSV).
3. Add `lib/` + `api/` + `vercel.json` + `.env.example` per this spec.
4. Rewire `quiz.js` to the API flow (§5) — UI/UX stays pixel-identical.
5. Tests + preview deploy → §7 checklist → production → share link with players.

**Effort split for Antigravity:** structure & headers & static files are done; its job is §2 `api/`+`lib/`,
env wiring, Redis provisioning (Vercel Marketplace → Upstash), and the checklist sign-off.
