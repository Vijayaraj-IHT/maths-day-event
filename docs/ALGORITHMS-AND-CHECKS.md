# Algorithms, Invariants & Verification Checks

Engineering specification for the **Maths Week Online Quiz** (`maths-week-quiz`), detailing exact algorithms, mathematical invariants, time/space complexity, edge cases, and verification checks across all five architectural pillars.

---

## 1. Server-Authoritative Anti-Cheat

### 1.1 HMAC-SHA256 Constant-Time Progress Cookie Rotation ($n \to n + 1$)

**Implementation:** `lib/tokens.ts` (`issueProgressToken`, `verifyProgressToken`, `constantTimeEqual`, `serializeProgressCookie`), `api/check.ts`, `api/submit.ts`.

#### Algorithm
1. **Token Structure:** `payloadB64Url + "." + sigB64Url`, where:
   - `payloadB64Url = base64url(UTF8(JSON.stringify({ jti, n, exp })))`
   - `sigB64Url = base64url(HMAC-SHA256(TOKEN_SECRET, UTF8(payloadB64Url)))`
   - `jti` is a server-generated UUIDv4 (`crypto.randomUUID()`), `n` is the zero-based question index expected next ($0 \le n \le 23$), and `exp = nowSec + PROGRESS_TTL_SEC` (`1800` s = 30 min).
2. **State Machine (`api/check.ts` & `api/submit.ts`):**
   - On `POST /api/check` for `question.idx === 0` (`A1`): mint a fresh `AttemptRecord` with `jti = crypto.randomUUID()`, `startedAt = Date.now()`, `answers = []`.
   - On `POST /api/check` for `question.idx > 0`: require `progress` cookie, verify HMAC signature and `exp > nowSec`, assert `claims.n === question.idx`, and fetch `ans:{jti}` from Redis asserting `existing.answers.length === question.idx`.
   - Append `{ qid, answer, correct }` to `record.answers`, persist `ans:{jti}` with `EXPIRE 1800`, and issue a rotated cookie with `n = question.idx + 1`.
   - On `POST /api/submit`: require `claims.n === TOTAL_QUESTIONS` (`23`) and `record.answers.length === 23`.
3. **Constant-Time Verification (`constantTimeEqual`):**
   - Checks `a.length === b.length` (both 32-byte SHA-256 HMAC digests), then accumulates `diff |= a[i] ^ b[i]` across all bytes before returning `diff === 0`.
4. **Cookie Attributes (`serializeProgressCookie`):**
   - `progress=<token>; HttpOnly; [Secure; ]SameSite=Strict; Path=/api; Max-Age=1800` (`Secure` enabled when `x-forwarded-proto === "https"`).

#### Mathematical Invariants
- **Strict Sequentiality:** At step $k \in \{0, \dots, 22\}$, `claims.n === k` and `|record.answers| === k` prior to evaluation, and `claims'.n === k + 1` and `|record'.answers| === k + 1` after evaluation. Skipping, reordering, or re-answering earlier questions via forged/stale cookies is rejected with `403`.
- **Unforgeability:** Without `TOKEN_SECRET` ($\ge 32$ chars enforced in `lib/config.ts`), forging a valid HMAC-SHA256 tag has probability $2^{-256}$.
- **Zero Client Answer Knowledge:** `lib/questions-public.ts` strips `correctOptionId`, `correctValue`, and `feedback`; `lib/scoring.ts` (`scoreAttempt`) recomputes the final score from `ans:{jti}` on `POST /api/submit`, ignoring any client-held score.

#### Complexity
- **Time:** $O(1)$ per request (single 32-byte HMAC-SHA256 sign + 32-byte XOR comparison; JSON payload $< 100$ bytes).
- **Space:** $O(1)$ per token ($\approx 130$ bytes in `Cookie` header); $O(Q)$ per staged attempt in Redis (`ans:{jti}` holds at most $Q = 23$ answers).

#### Edge Cases
- **Malformed Base64URL / Non-2-Part Token:** `fromBase64Url` validates `/^[A-Za-z0-9_-]+$/`; any mismatch returns `null` $\to 403$.
- **Bounds Tampering:** `verifyProgressToken` rejects non-integer `n`, `n < 0`, `n > 23`, `jti.length < 8`, or `exp <= nowSec`.
- **Duplicate `qid` Injection:** `scoreAttempt` maintains `seen = new Set<string>()` so even a corrupted `answers` array cannot double-count a `qid`.

#### Verification Checks
- `tests/tokens.test.ts`: round-trip issue/verify, tampered signature rejection, expired token (`exp <= nowSec`) rejection, out-of-range `n` rejection, cookie parsing.
- `tests/scoring.test.ts`: `scoreAttempt` deduplication and exact scoring against `ANSWER_KEY`.

---

### 1.2 Single-Use `jti` `SET NX` Replay Guard

**Implementation:** `lib/store.ts` (`RedisStore.markUsed`, `InMemoryStore.markUsed`), `api/submit.ts`.

#### Algorithm
1. After verifying `claims.n === 23` on `POST /api/submit`, `api/submit.ts` calls `store.markUsed(claims.jti)` **before** reading `ans:{jti}` or committing to the leaderboard.
2. `RedisStore.markUsed` executes atomic Redis `SET used:{jti} "1" NX EX 86400` (`USED_JTI_TTL_SEC = 86_400`).
3. Redis returns `"OK"` if and only if `used:{jti}` did not exist. Any concurrent or subsequent request with the same `jti` receives `null`, returning `403 { error: "replay_detected" }`.

#### Mathematical Invariants
- **At-Most-Once Commit:** For any `jti`, $\sum_{\text{requests}} \mathbb{I}[\text{markUsed}(jti) = \text{true}] \le 1$ within the 24-hour `USED_JTI_TTL_SEC` window (which strictly exceeds `PROGRESS_TTL_SEC = 1800` s, so the progress token expires long before `used:{jti}` is evicted).
- **Linearizability:** Redis single-threaded command execution guarantees that two simultaneous `POST /api/submit` requests with the same cookie cannot both observe `"OK"`.

#### Complexity
- **Time:** $O(1)$ Redis operation.
- **Space:** $O(1)$ per submitted attempt ($\approx 50$ bytes for `used:{jti}` with 24 h TTL).

#### Edge Cases
- **Double-Click / Network Retry:** First request commits and returns `200`; second request receives `403 replay_detected` (handled gracefully in `public/js/quiz.js` `#r-status`).
- **TTL Ordering Invariant:** `USED_JTI_TTL_SEC` ($86\,400$ s) $\gg$ `PROGRESS_TTL_SEC` ($1\,800$ s). A token cannot outlive its replay guard.

#### Verification Checks
- `tests/store.test.ts`: second `markUsed(jti)` returns `false` on `InMemoryStore`.
- Integration check: concurrent `POST /api/submit` with identical `progress` cookie yields one `200` and one `403 replay_detected`.

---

### 1.3 Fisher-Yates Option Shuffle by Opaque `optionId`

**Implementation:** `public/js/quiz.js` (`shuffleCopy`), `lib/questions-public.ts`, `lib/scoring.ts` (`evaluateAnswer`), `lib/contracts.ts` (`CheckAnswerSchema`).

#### Algorithm
1. For `mcq` questions, `shuffleCopy(q.options)` clones the option array and runs modern Durstenfeld Fisher-Yates from `i = n - 1` down to `1`:
   - Pick `j = Math.floor(Math.random() * (i + 1))` ($0 \le j \le i$).
   - Swap `copy[i]` and `copy[j]`.
2. Each rendered button stores `dataset.optionId = opt.id` (opaque stable key `"opt-a"`..`"opt-d"`), and displays keyboard shortcut `1`..`4` corresponding to visual position.
3. On click or key `1`..`4`, the client sends `{ kind: "option", optionId: opt.id }` — never the display index.
4. `evaluateAnswer` compares `answer.optionId === entry.correctOptionId`.

#### Mathematical Invariants
- **Uniform Permutation:** Every permutation of $k$ options has probability $1/k!$ (for $k=4$, $1/24$).
- **Order-Independent Grading:** Grading is invariant under any permutation $\pi$ of `q.options` because `optionId` is an immutable content identifier.
- **True/False Exclusion:** `tf` questions do not shuffle (`opt-true` always `T`, `opt-false` always `F`).

#### Complexity
- **Time:** $O(k)$ where $k \le 4$ options per question.
- **Space:** $O(k)$ for the shallow copy `q.options.slice()`.

#### Edge Cases
- **Empty/Missing Options:** `shuffleCopy(q.options || [])` handles `k = 0` without entering the loop.
- **Keyboard Shortcut Mapping:** Pressing `1`–`4` indexes `q._renderedOptions[idx]` (the shuffled visual order), then submits `opt.id`.

#### Verification Checks
- Verify `lib/questions-public.ts` uses stable `opt-a`..`opt-d` / `opt-true`..`opt-false` IDs and `evaluateAnswer` grades strictly by `optionId`.

---

### 1.4 IST Event-Window Bounds

**Implementation:** `lib/config.ts` (`getConfig`), `lib/security.ts` (`isEventWindowOpen`, `withSecurity`), `public/js/config.js`, `api/questions.ts`, `api/check.ts`, `api/submit.ts`, `api/leaderboard.ts`.

#### Algorithm
1. `getConfig()` parses `EVENT_START` and `EVENT_END` ISO-8601 timestamps (e.g., `2026-12-22T10:00:00+05:30` and `2026-12-22T20:00:00+05:30`) via `Date.parse`, failing fast if either is `NaN` or `eventEndMs <= eventStartMs`.
2. `isEventWindowOpen(cfg, nowMs)` evaluates the half-open interval:
   $$\text{nowMs} \in [\text{eventStartMs},\ \text{eventEndMs})$$
3. `withSecurity` enforces `requireEventOpen: true` on `questions`, `check`, and `submit` (returning `403 { error: "event_closed" }` outside the window), while `leaderboard` sets `requireEventOpen: false` so results remain viewable post-event.

#### Mathematical Invariants
- **Half-Open Boundary:** At `nowMs === eventStartMs` the window is open; at `nowMs === eventEndMs` it is closed.
- **UTC Epoch Comparison:** `Date.parse` normalizes `+05:30` (IST) to UTC milliseconds, eliminating server-timezone drift on Vercel edge/serverless nodes.

#### Complexity
- **Time / Space:** $O(1)$ integer comparison; `AppConfig` is cached per cold start (`cachedConfig`).

#### Edge Cases
- **In-Flight Attempt at Closing Time:** Because `check` and `submit` both set `requireEventOpen: true`, an attempt started at 19:59:30 IST cannot submit after 20:00:00 IST (`event_closed`).

#### Verification Checks
- Unit/API check: `isEventWindowOpen` returns `false` at `eventStartMs - 1` and `eventEndMs`, and `true` at `eventStartMs` and `eventEndMs - 1`.

---

## 2. Burst Concurrency & Data Modeling

### 2.1 Upstash ZSET Composite Score & IEEE-754 Exactness Proof

**Implementation:** `lib/store.ts` (`computeCompositeScore`, `RedisStore.commitSubmission`, `RedisStore.top`).

#### Algorithm
Leaderboard ranking requires **primary sort by `score` descending**, and **tie-break by `submittedAt` ascending** (earlier finisher wins). Redis ZSETs sort by a single IEEE-754 double-precision float (`ZRANGE ... REV` / `ZREVRANK`).

`computeCompositeScore` packs both into one number:
$$\text{composite} = \text{score} \times 10^{13} + (10^{13} - \text{submittedAt})$$
where `SCORE_SCALE = 1e13`.

#### IEEE-754 Exactness Proof
IEEE-754 `binary64` represents all integers in $[0, 2^{53} - 1]$ exactly, where:
$$2^{53} - 1 = 9\,007\,199\,254\,740\,991 \approx 9.007 \times 10^{15}$$

Let $\text{score} \in [0, 140]$ (integer) and $\text{submittedAt}$ be the Unix epoch in milliseconds on 22 Dec 2027:
- $\text{submittedAt} \approx 1.829 \times 10^{12} < 10^{13}$.
- Therefore, the tie-breaker term satisfies:
  $$0 < 10^{13} - \text{submittedAt} < 10^{13}$$
- Thus, the maximum possible composite score is:
  $$\text{composite}_{\max} < 140 \times 10^{13} + 10^{13} = 141 \times 10^{13} = 1.41 \times 10^{15} < 9.007 \times 10^{15} = 2^{53} - 1$$
- Because $1.41 \times 10^{15} \le 2^{53} - 1$ (leaving $> 6.3\times$ headroom, up to $\text{score} = 900$), **every integer composite score is represented with zero rounding error** in both JavaScript `number` and Redis `double`.
- Furthermore, since $0 < 10^{13} - \text{submittedAt} < 10^{13}$, for any $s_1 > s_2$ and any valid timestamps $t_1, t_2 \in (0, 10^{13})$:
  $$\text{composite}(s_1, t_1) \ge s_1 \cdot 10^{13} > (s_2 + 1) \cdot 10^{13} > \text{composite}(s_2, t_2)$$
  and for $s_1 = s_2$ with $t_1 < t_2$:
  $$\text{composite}(s_1, t_1) - \text{composite}(s_1, t_2) = t_2 - t_1 > 0$$

#### Complexity
- **Time:** `ZADD` and `ZREVRANK` are $O(\log N)$ in Redis, where $N$ is total submissions; `top(n)` is $O(\log N + n)$ for `ZRANGE` plus $n$ `HGETALL` calls on `lbmeta:{jti}` (for $n = 10$ on live board, $n = 500$ on export).
- **Space:** $O(N)$ across `lb:2026-12-22` ZSET and `lbmeta:{jti}` hashes.

#### Edge Cases
- **Millisecond Ties:** If two submissions occur in the exact same millisecond with the same score, Redis ZSET breaks ties lexicographically by member `sid:{jti}`.
- **Year-2286 Overflow:** `1e13` ms corresponds to year 2286 (`2286-11-20`), well beyond the 2027 event.

#### Verification Checks
- `tests/store.test.ts`: verifies higher score always outranks lower score, and equal scores rank earlier `submittedAt` higher, matching `InMemoryStore` and `computeCompositeScore`.

---

### 2.2 Fixed-Window `INCR` / `EXPIRE` Rate Limiting

**Implementation:** `lib/ratelimit.ts` (`checkRateLimit`), `lib/security.ts` (`withSecurity`), `shared/constants.ts` (`RATE_LIMIT_WINDOW_SEC = 60`).

#### Algorithm
1. Compute the 60-second fixed-window bucket:
   $$\text{windowBucket} = \left\lfloor \frac{\text{nowMs}}{60\,000} \right\rfloor$$
2. Construct key `rl:{route}:{ipHash}:{windowBucket}`.
3. Execute `count = await redis.incr(key)`.
4. If `count === 1`, set `await redis.expire(key, 60)` so the key auto-expires after the window.
5. Allow iff `count <= limit`; otherwise log `[ratelimit] route=... ipHash=... count=...` and return `429 { error: "rate_limited" }`.

Per-route limits (requests / min / `ipHash`):
| Route | Method | Limit (`rateLimitPerMin`) | Event Window Required |
| :--- | :--- | :--- | :--- |
| `/api/questions` | `GET` | `30` | Yes |
| `/api/check` | `POST` | `10` | Yes |
| `/api/submit` | `POST` | `5` | Yes |
| `/api/leaderboard` | `GET` | `60` | No |

#### Mathematical Invariants
- **Atomic Counter:** `INCR` is atomic in Redis; under burst concurrency, `count` reflects the exact serialized request count in the bucket.
- **Boundary Burst:** A fixed window allows at most `limit` requests per bucket; at most $2 \times \text{limit}$ requests can occur across a bucket boundary.

#### Complexity
- **Time:** $O(1)$ per request (1 `INCR`, plus 1 `EXPIRE` on first hit in bucket).
- **Space:** $O(U)$ active `(route, ipHash, bucket)` keys, each auto-expiring in 60 s.

#### Edge Cases
- **Missing `EXPIRE` on Crash:** If a serverless invocation crashes between `INCR` (returning `1`) and `EXPIRE`, that single bucket key could persist without TTL. Impact is bounded to one `ipHash` bucket; acceptable for a 10-hour event (or remediable via Lua script if ever needed).
- **Shared Campus NAT:** All students behind one college NAT IP share one `ipHash`; `questions: 30/min` and `leaderboard: 60/min` are sized accordingly, though `check: 10/min` and `submit: 5/min` are tight under heavy shared-IP bursts.

#### Verification Checks
- Simulate $N > \text{limit}$ calls to `checkRateLimit` within the same `nowMs` bucket and verify `allowed === false` starting at `count === limit + 1`, and `allowed === true` in `windowBucket + 1`.

---

### 2.3 Bounded JSON Body Reader (512 B / 1 KB)

**Implementation:** `lib/validate.ts` (`readBoundedJsonBody`), `api/check.ts` (`MAX_CHECK_BYTES = 512`), `api/submit.ts` (`MAX_SUBMIT_BYTES = 1024`).

#### Algorithm
1. **Content-Type Gate:** Require `content-type` header to contain `application/json` (case-insensitive); otherwise return `415`.
2. **Pre-Read Header Check:** If `content-length` header is present and `Number(contentLength) > maxBytes`, reject immediately with `413` before buffering.
3. **Byte-Exact Buffer Check:** Read `buf = await req.arrayBuffer()`; if `buf.byteLength > maxBytes`, reject with `413` (defends against missing or spoofed `Content-Length`).
4. **Strict UTF-8 + JSON Parse:** Decode via `new TextDecoder("utf-8", { fatal: true }).decode(buf)` and `JSON.parse(text)`; any invalid UTF-8 or malformed JSON returns `400`.
5. **Schema Validation:** Pass parsed JSON through Zod (`CheckRequestSchema` / `SubmitRequestSchema`). Note `api/check.ts` and `api/submit.ts` map `413` to HTTP `413` and `400`/`415` to HTTP `400` (`{ error: "invalid_request" }`).

#### Mathematical Invariants
- **Memory Bound:** At most `maxBytes` (512 B on `/api/check`, 1024 B on `/api/submit`) is decoded or parsed per request.

#### Complexity
- **Time / Space:** $O(B)$ where $B \le 512$ bytes (`/api/check`) or $B \le 1024$ bytes (`/api/submit`).

#### Edge Cases
- **Multi-Byte UTF-8 Names:** A 24-character Unicode display name can take up to $24 \times 4 = 96$ bytes in UTF-8, comfortably within the 1024-byte `/api/submit` cap.
- **Invalid Surrogates / Overlong UTF-8:** `fatal: true` throws a `TypeError` caught and mapped to `400`.

#### Verification Checks
- `tests/validate.test.ts`: verifies `415` on non-JSON `Content-Type`, `413` when `Content-Length` or actual body exceeds `maxBytes`, `400` on invalid JSON/UTF-8, and `200` on valid payloads at/below limit.

---

## 3. Browser Security & Privacy

### 3.1 Content Security Policy (`default-src 'self'` Without `unsafe-inline`)

**Implementation:** `vercel.json`.

#### Policy & Companion Headers
Applied to `/(.*)` in `vercel.json`:
- **CSP:**
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
- **No `unsafe-inline` / `unsafe-eval`:** All JS lives in `public/js/*.js` and all CSS in `public/css/style.css`; zero inline `<script>` or `<style>` blocks or `style=`/`on*=` attributes are permitted.
- **Clickjacking & MIME Sniffing:** `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`.
- **Isolation & Transport:** `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`.
- **Cache Control:** `Cache-Control: no-store` on HTML/API; `public, max-age=86400, immutable` on `/images/(.*)`.

#### Verification Checks
- Inspect `public/index.html` and `public/quiz.html` for zero inline scripts/styles; inspect live response headers on Vercel Preview for exact CSP string.

---

### 3.2 Origin Check on POSTs

**Implementation:** `lib/security.ts` (`isOriginAllowed`, `withSecurity`).

#### Algorithm
1. For `GET` / `HEAD`, `isOriginAllowed` returns `true`.
2. For `POST`, require `Origin` header to be present.
3. Derive expected origin from `host = req.headers.get("x-forwarded-host") || req.headers.get("host")` and `proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https")`.
4. Return `origin === `${proto}://${host}``; on mismatch, `withSecurity` returns `403 { error: "forbidden_origin" }`.

#### Security Invariants
- Combined with `SameSite=Strict` on the `progress` cookie, cross-site `POST` requests from third-party origins are blocked at the edge before rate-limiting or Redis access.

#### Edge Cases
- **Non-Browser `curl` Without `Origin`:** Rejected with `403 forbidden_origin` unless an explicit matching `Origin` header is supplied (important for runbook smoke tests).

---

### 3.3 NFKC + Regex Display Name Sanitization

**Implementation:** `lib/validate.ts` (`cleanDisplayName`, `validateDisplayName`, `DISPLAY_NAME_REGEX`), `lib/contracts.ts` (`SubmitRequestSchema`), `public/js/sanitize.js` (`cleanName`, `validateName`, `escapeHtml`).

#### Algorithm
1. **Normalization & Control-Char Stripping (`cleanDisplayName` / `cleanName`):**
   ```ts
   raw.normalize("NFKC").replace(/[\u0000-\u001F\u007F]/g, "").trim()
   ```
   - `NFKC` collapses compatibility equivalents (e.g., full-width ASCII, ligatures, superscripts) to canonical forms.
   - Strips ASCII C0 control characters (`\u0000`–`\u001F`) and DEL (`\u007F`).
   - Trims leading/trailing whitespace.
2. **Allowlist Regex (`DISPLAY_NAME_REGEX`):**
   ```ts
   /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,23}$/u
   ```
   - Must start with a Unicode letter (`\p{L}`) or digit (`\p{N}`), followed by 0–23 characters from `\p{L}`, `\p{N}`, space, `.`, `_`, or `-`.
   - Combined with `cleaned.length >= 2 && cleaned.length <= 24`, enforces length $\in [2, 24]$.
3. **Output Encoding (`public/js/sanitize.js` `escapeHtml`):**
   - Leaderboard rendering escapes `&`, `<`, `>`, `"`, `'` to HTML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`) before inserting into `tr.innerHTML`.

#### Complexity
- **Time / Space:** $O(L)$ where $L \le 24$ characters (after trim).

#### Edge Cases
- **Leading/Trailing Punctuation or Spaces:** Rejected because the first character must match `[\p{L}\p{N}]` and trailing spaces are trimmed before length check.
- **Zalgo / Combining Marks:** `\p{L}` matches base letters, not standalone combining marks (`\p{M}`), preventing vertical text-overflow abuse on the leaderboard.

#### Verification Checks
- `tests/validate.test.ts`: tests NFKC normalization, control-char stripping, length bounds (1 char rejected, 24 chars accepted, 25 chars rejected), and HTML/XSS payloads rejected.

---

### 3.4 Daily-Salted HMAC IP Hashing

**Implementation:** `lib/security.ts` (`hashIp`, `extractClientIp`).

#### Algorithm
1. Extract IP: first comma-separated entry of `x-forwarded-for`, falling back to `x-real-ip`, then `"127.0.0.1"`.
2. Compute UTC date prefix `day = new Date(nowMs).toISOString().slice(0, 10)` (`YYYY-MM-DD`).
3. Compute `HMAC-SHA256(TOKEN_SECRET, "${day}:${ip}")` and truncate to the first 12 bytes (24 lowercase hex characters = 96 bits).

#### Privacy & Security Invariants
- **No Raw PII Stored:** Raw IPs are never written to Redis or logs; only `ipHash` appears in `rl:{route}:{ipHash}:{bucket}` and `[ratelimit]` logs.
- **Daily Unlinkability:** Rotating `day` at 00:00 UTC ensures hashes cannot be correlated across days, even for static IPs.
- **Preimage Resistance:** Without `TOKEN_SECRET`, reversing a 24-hex-char HMAC of an IPv4/IPv6 address is infeasible.

---

### 3.5 30-Day Retention

**Implementation:** `shared/constants.ts`, `lib/store.ts`, `docs/RUNBOOK-EVENT-DAY.md`.

| Redis Key Pattern | Purpose | TTL Constant | Duration |
| :--- | :--- | :--- | :--- |
| `rl:{route}:{ipHash}:{bucket}` | Rate-limit counter | `RATE_LIMIT_WINDOW_SEC` | 60 seconds |
| `ans:{jti}` | Staged attempt answers | `PROGRESS_TTL_SEC` | 1,800 seconds (30 min) |
| `used:{jti}` | Single-use replay guard | `USED_JTI_TTL_SEC` | 86,400 seconds (24 hours) |
| `lbmeta:{jti}` | Leaderboard entry metadata | `LEADERBOARD_TTL_SEC` | 2,592,000 seconds (30 days) |
| `lb:2026-12-22` | Leaderboard ZSET | `LEADERBOARD_TTL_SEC` | 2,592,000 seconds (30 days) |

- Every Redis key carries an explicit `EXPIRE` / `EX` TTL; no unbounded persistent keys exist.
- Post-event runbook (`docs/RUNBOOK-EVENT-DAY.md`) mandates exporting final results at T+1, rotating `TOKEN_SECRET`, and purging Redis data after the 30-day retention window.

---

## 4. Mobile-First Performance & Accessibility

### 4.1 Zero-CDN Asset Budget

**Implementation:** `public/index.html`, `public/quiz.html`, `public/css/style.css`, `public/js/*.js`, `public/images/*.png`.

- **Zero External Origins:** No third-party fonts, scripts, stylesheets, or analytics CDNs (`connect-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'`).
- **Total Static Payload:** 20 files under `public/` totaling **1,971,932 bytes (~1.88 MiB)** across HTML, CSS, 5 vanilla JS modules, and 12 pre-rendered PNG diagrams (`public/images/`), cached with `max-age=86400, immutable`.
- **Zero Framework Overhead:** Vanilla ES5/IIFE JS (`quiz.js`, `sanitize.js`, `api.js`, `config.js`, `countdown.js`) requires no bundler or runtime hydration.

### 4.2 `tabular-nums` Layout Stability

**Implementation:** `public/css/style.css` (lines 89, 108, 160, 185, 192, 250, 255, 259).

- `font-variant-numeric: tabular-nums;` is applied to all dynamic numeric displays:
  - Countdown cells (`.cd-cell b`)
  - Question badge (`.q-badge`) and question counter (`.q-sec`)
  - Countdown timer readout (`.timer-sec`, `min-width: 38px`)
  - Score ring (`.score-ring b`), result stats (`.stat b`), and leaderboard tables (`table.board-table`, `table.lb`)
- **Invariant:** Changing digits (e.g., `19s` $\to$ `18s` $\to$ `9s`) causes zero horizontal layout shift (CLS = 0).

### 4.3 Keyboard Shortcuts

**Implementation:** `public/js/quiz.js` (lines 218, 426–450, 454).

| Context | Key | Action |
| :--- | :--- | :--- |
| Start screen (`#name-input`) | `Enter` | `startQuiz()` |
| Diagram lightbox open | `Escape` | `closeModal()` |
| Active MCQ question (unlocked) | `1`, `2`, `3`, `4` | Selects `q._renderedOptions[key - 1]` |
| Active T/F question (unlocked) | `T`/`t`, `F`/`f` | Selects `opt-true` or `opt-false` |
| Active Numeric question (unlocked) | `Enter` | Submits numeric input |
| Feedback banner visible (locked) | `Enter` | Advances to `next()` |

### 4.4 Reduced Motion (`prefers-reduced-motion`)

**Implementation:** `public/css/style.css` (lines 278–280).

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
  }
}
```
- Collapses all CSS animations (such as `.timer-sec.danger` pulse) and transitions to `0.001ms` when the OS/browser requests reduced motion, while still firing `animationend`/`transitionend` events if needed.

### 4.5 Diagram Lightbox

**Implementation:** `public/quiz.html` (lines 50, 108–111), `public/js/quiz.js` (lines 412–423, 427–430), `public/css/style.css` (lines 199–205).

- Clicking `#q-img` opens `#img-modal` (`role="dialog"`, `aria-modal="true"`, `aria-label="Enlarged question diagram"`), scaling the diagram up to `max-width: 94vw; max-height: 82vh` on a high-contrast `#fff` backing card over `rgba(7, 10, 22, .9)` with `backdrop-filter: blur(6px)`.
- Clicking anywhere on `#img-modal` or pressing `Escape` closes the modal and clears `src` from `#img-modal-pic`.

---

## 5. Reproducibility & Event-Day Ops

### 5.1 CSV $\Sigma = 140$ Parity

**Implementation:** `shared/constants.ts`, `lib/questions-public.ts`, `lib/answer-key.ts`, `lib/scoring.ts`.

Exact section and point breakdown verified across `PUBLIC_QUESTIONS` and `ANSWER_KEY`:

| Section | Name | Question IDs | Count | Points / Q | Time Limit | Section Total |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **A** | Visual Teasers | `A1`–`A6` | 6 | 6 | 45 s | 36 |
| **B** | Graph Tricks | `B1`–`B4` | 4 | 6 | 30 s | 24 |
| **C** | Number Teasers | `C1`–`C6` | 6 | 5 | 30 s | 30 |
| **D** | Riddle Round | `D1`–`D6` | 6 | 5 | 45 s | 30 |
| **E** | Bonus | `E1` | 1 | 20 | 60 s | 20 |
| **Total** | | `idx: 0..22` | **23** | | | **140** |

#### Parity Invariants
1. $|\text{PUBLIC\_QUESTIONS}| = |\text{Object.keys(ANSWER\_KEY)}| = \text{TOTAL\_QUESTIONS} = 23$.
2. $\sum_{q \in \text{ANSWER\_KEY}} q.\text{points} = 36 + 24 + 30 + 30 + 20 = 140 = \text{MAX\_SCORE}$.
3. For every $q$: `PUBLIC_QUESTIONS[i].id === q.qid`, `PUBLIC_QUESTIONS[i].idx === i`, `ANSWER_KEY[q.id].idx === i`, and `ANSWER_KEY[q.id].points === SECTIONS[q.sec].points`.
4. `public/js/config.js` (`TOTAL_QUESTIONS: 23`, `MAX_SCORE: 140`) and `public/js/quiz.js` (`SECTION_META`) match `shared/constants.ts` identically.

#### Verification Checks
- `tests/scoring.test.ts`: asserts all 23 `PUBLIC_QUESTIONS` have matching `ANSWER_KEY` entries and maximum possible score equals `140`.

---

### 5.2 Redis Export & Purge Operations

**Implementation:** `scripts/export-leaderboard.ts`, `docs/RUNBOOK-EVENT-DAY.md`, `lib/store.ts`.

#### Export (`scripts/export-leaderboard.ts`)
- Calls `store.top(500)` on `lb:2026-12-22` (sorted descending by `computeCompositeScore`).
- Emits RFC-4180 CSV to `stdout`:
  ```csv
  rank,name,score,correct,totalMs,submittedAt
  ```
  with double-quote escaping on `name` (`e.name.replace(/"/g, '""')`) and ISO-8601 UTC `submittedAt`.

#### Abuse Remediation & Post-Event Purge (`docs/RUNBOOK-EVENT-DAY.md`)
- **Single-Attempt Remediation (T-0):**
  - `DEL ans:{jti} used:{jti}`
  - If already committed to leaderboard: `ZREM lb:2026-12-22 sid:{jti}` and `DEL lbmeta:{jti}`.
- **Post-Event Lifecycle (T+1 & T+30):**
  1. Export final CSV via `scripts/export-leaderboard.ts`.
  2. Rotate `TOKEN_SECRET` in Vercel environment variables.
  3. Purge `lb:2026-12-22` and `lbmeta:*` after the 30-day retention window (or allow `LEADERBOARD_TTL_SEC = 2_592_000` s to expire naturally).
