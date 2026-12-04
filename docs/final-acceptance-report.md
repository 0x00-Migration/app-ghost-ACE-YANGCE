# Ghost for Dopame OS — Final Acceptance Report

> This report is 100% sanitized (contains no host paths, secrets, tokens, or credentials) and summarizes all verified engineering evidence across Phases 0–4 for migrating **Ghost `6.81.0-rc.0`** (`TryGhost/Ghost` @ `f66686e2f4f62f40694551d084a7dbd2663079e3`, MIT License) to **Dopame OS (`acdev 1.2.3`, Bun `1.4.5`)**.

---

## 1. Compliance & Runtime Compatibility Audit

| Gate / Criterion | Result | Evidence |
| --- | --- | --- |
| Upstream License & Attribution | **PASS** | Root `LICENSE` preserves Ghost Foundation MIT License; `README.md` attributes `TryGhost/Ghost` @ `f66686e` (`6.81.0-rc.0`). |
| Zero Secrets / Host Paths | **PASS** | `git ls-files` scan confirmed **0 local host absolute paths** and **0 hardcoded admin passwords/secrets/tokens** in application source. |
| Pure-JS `better-sqlite3` -> `bun:sqlite` Shim | **PASS** | `bun run test`: **7 pass, 0 fail (58 assertions)** covering core API, pragmas, BigInt binding, Knex 3.3.0 DDL/transactions, Ghost `better-sqlite3-patches.js`, and normalized SQLite error codes. |
| Native Addon Hygiene | **PASS** | **`0` V8 `.node` addons**, **`0` `better_sqlite3.node`**, **`0` symlinks**, **`0` unpruned `.ts` files**, exactly **`1` Linux x64 N-API `.node`** (`@img/sharp-linux-x64` v0.35.5 / `libvips 8.18.7`), verified natively in read-only `ubuntu:24.04` (`linux/amd64`). |
| Dopame OS Packaging Checks | **PASS** | `acdev check --platform linux`: **0 errors, 0 warnings**; `acdev build`: `.acde/` built cleanly (~67.0 MiB archive, **0 `docs/` files packaged**); `acdev doctor`: **0 errors**. |
| Offline Hardening | **PASS** | **0 external network requests** across all real-browser CDP runs; `mail__transport=Stub` eliminates offline `createMailError` stack traces; runtime logs strip ANSI codes and redact host paths. |

---

## 2. Clean Read-Only Linux x64 Container Verification (`ubuntu:24.04` amd64)

Verified inside an isolated `ubuntu:24.04` (`--platform linux/amd64`) container with the bundled `vendor/ghost` mounted **read-only (`:ro`)** and `$ACDE_APP_DATA` mounted writable:

- **Native Sharp Linux x64 (`v0.35.5` / `libvips 8.18.7`)**: Created PNG (`477` bytes) and resized to `60x40` JPEG and `60x40` WebP cleanly (`LINUX_SHARP_OK`).
- **Cold Boot & Migrations**: Ghost booted on dynamic loopback port in `13,252 ms`, creating **118 tables** and **419 migrations** (`ghost.db` = `1,728,512` bytes).
- **HTTP Endpoints**: `GET /ghost/api/admin/authentication/setup/` -> `200`, `GET /` -> `200` (`16,737` bytes), `GET /ghost/` -> `200` (`19,193` bytes).
- **Graceful Shutdown**: `SIGTERM` exited cleanly in **`25 ms`** (`exitCode = 0`), **0 leftover processes**.

---

## 3. Core Functional E2E & Dual-Pass Restart Persistence (`scripts/verify-e2e.ts`)

Executed two consecutive real headless Chrome CDP passes (`1440x920 @2x`) sharing the same `$ACDE_APP_DATA` across a full `SIGTERM` process restart:

| Metric | Pass 1 (Fresh Empty `$ACDE_APP_DATA`) | Pass 2 (Restart Reusing Same Data Dir) |
| --- | --- | --- |
| Ghost Ready Time | `5,890 ms` (118 tables, 419 migrations) | `2,581 ms` (warm boot reusing SQLite) |
| `SIGTERM` Graceful Exit | `42 ms` (`exitCode = 0`) | `54 ms` (`exitCode = 0`) |
| Total Same-Origin Requests | `2,832` | `1,064` |
| HTTP `5xx` / Failed Requests | **0 / 0** | **0 / 0** |
| External Network Requests | **0** | **0** |
| `console.error` / `pageerror` | **0 / 0** | **0 / 0** |
| Leftover Processes | **0** | **0** |

### Verified 5 Core Flows + Persistence Accounting
1. **Owner Setup, Logout & Login**: Completed `/ghost/#/setup`, logged out, and logged back in via `/ghost/#/signin`; Pass 2 confirmed `setup.status === true` persisted.
2. **Post + Uploaded PNG Cover Image**: Uploaded `dopame-banner-1.png` (`92,319` bytes, HTTP `201`) in Pass 1 and `dopame-banner-2.png` (`84,235` bytes, HTTP `201`) in Pass 2; Ghost Sharp pipeline generated responsive `w2000` PNG and `w600` WebP variants under `$ACDE_APP_DATA/content/images/`.
3. **Standalone Page & Tag Archive**: Published `/about-dopame/` and tag archive `/tag/dopame-migration/`; persisted intact across restart with both posts and both images rendered in Pass 2.
4. **Live Site Branding & Accent Color**: Updated site title (`Dopame Publishing Hub`) and accent color (`#e11d48`); `--ghost-accent-color` persisted across restart.
5. **Local Member Management**: Added members locally in Pass 1 and Pass 2 (`members = 2`, `postsPublished = 3`, `pagesPublished = 2`, `tags = 2`, `ghost.db = 1,765,376` bytes) without outbound email errors.

---

## 4. Ghost Publishing Studio (`/_studio`) & Bilingual Toggle Verification (`scripts/verify-phase3.ts`)

- **Pre-Setup Security Guard**: Confirmed `GET /api/dopame/health` works before setup (`setupComplete: false`, `118` tables / `419` migrations), while `POST /api/dopame/studio/publish` returns HTTP `409` (`SETUP_REQUIRED`).
- **Feature 1 (Curated Templates & 1-Click Illustrated Publisher)**: Selected template, generated 1200x630 PNG cover locally via Sharp, published to Ghost, and verified the live post page rendered the uploaded `/content/images/size/w1200/...` image + `#dopame-quick-nav`.
- **Feature 2 (Branding & Accent Palette Studio)**: Applied `#0F766E` (`5.47:1` / `5.23:1` WCAG AA) + updated title/description, synced to Ghost via Staff Admin API JWT, and verified `--ghost-accent-color: #0f766e` live on `/`.
- **Feature 3 (Backup / Export & Incremental JSON Importer)**: Exported `dopame-ghost-backup/v1` JSON (verified 0 secret/password/session/api_key keys) and Markdown archive; ran incremental import adding new tag/post/member while skipping all existing slugs and emails cleanly.
- **Feature 4 (Live Health & `bun:sqlite` Monitor + Graceful Restart)**: Verified 118 tables / 419 migrations, live disk/image metrics, ANSI-free & host-path-redacted logs with zero `createMailError` stack traces, and 1-click graceful restart (`PID 31612 -> PID 31675` in `2,985 ms` with zero data loss).
- **Persistent Bilingual EN Mode (0 Chinese Leakage)**: Verified `/_studio?lang=en` persisted across reload via `localStorage.dopame_ghost_lang = "en"` with **`0` `/[\u4e00-\u9fff]/` matches** across document title, visible DOM text, `aria-label`, `placeholder`, `title`, and active inputs.

---

## 5. System Agent Operable: 7-Page CDP `Accessibility.getFullAXTree` Audit

| Route | Total AX Nodes | Interactive Controls | Unnamed Controls | Status |
| --- | ---: | ---: | ---: | --- |
| `/_studio` | 251 | 16 | **0** | PASS |
| `/_studio?lang=en` | 253 | 16 | **0** | PASS (0 Chinese chars) |
| `/` | 175 | 21 | **0** | PASS |
| `/ghost/#/posts` | 284 | 34 | **0** | PASS |
| `/ghost/#/tags` | 297 | 33 | **0** | PASS |
| `/ghost/#/members` | 321 | 29 | **0** | PASS |
| `/ghost/#/settings/general` | 1,470 | 135 | **0** | PASS |
| **Total (7 Pages)** | **3,051** | **284** | **0** | **100% PASS** |

- CDP runtime checks across all 7 pages: **0 `console.error`**, **0 `pageerror`**, **0 HTTP `5xx`**, **0 failed requests**, **0 external requests**.
- Live `acdev inspect` under `acdev dev --headless`: **25** semantic lines on `/`, **56** semantic lines on `/_studio?lang=en`.

---

## 6. System Agent Callable: Live `acdev dev --headless` + `acdev action` E2E (`scripts/verify-acdev-actions.ts`)

| # | Case | Command / Input | Exit Code | Verified Result |
| --- | --- | --- | ---: | --- |
| 0 | Pre-setup | `acdev action ghost get_site_health '{}'` | `0` | `ok: true`, `ready: true`, `setupComplete: false`, `118` tables, `419` migrations |
| 1 | Positive | `acdev action ghost get_site_health '{}'` | `0` | `ok: true`, `setupComplete: true` |
| 2 | Positive | `acdev action ghost create_and_publish_post '{..., "generateImage": true}'` | `0` | `ok: true`, published `/agent-action-illustrated-release/` + Sharp PNG cover |
| 3 | Positive | `acdev action ghost create_page_and_tag '{...}'` | `0` | `ok: true`, created page `/agent-architecture/` + tag `automation` |
| 4 | Positive | `acdev action ghost update_site_branding '{"accentColor":"#0F766E",...}'` | `0` | `ok: true`, updated site title & accent color `#0F766E` |
| 5 | Positive | `acdev action ghost create_member '{"email":"agent-subscriber@example.com",...}'` | `0` | `ok: true`, registered local member with label `AgentVerified` |
| 6 | Negative | `acdev action ghost update_site_branding '{"accentColor":"not-a-color"}'` | `1` | Structured error: `INVALID_ACCENT_COLOR` |
| 7 | Negative | `acdev action ghost create_member '{"name":"Bad Email","email":"not-an-email"}'` | `1` | Structured error: `INVALID_EMAIL` |
| 8 | Negative | `acdev action ghost create_page_and_tag '{}'` | `1` | Structured error: `INVALID_INPUT` |

- **`acdev console --level errors`**: **0 errors**.
- **`acdev stop`**: Clean exit (`exitCode = 0`), **0 leftover processes**.

---

## 7. Visual Previews (Sanitized, Total `210.2 KB` < `1.5 MB`)

- `docs/images/ghost-home-branding.png` (`43.5 KB`) — Custom branded storefront & uploaded PNG cover post.
- `docs/images/ghost-admin-members.png` (`28.2 KB`) — Ghost Admin Members directory.
- `docs/images/ghost-studio-zh.png` (`69.7 KB`) — Publishing Studio (ZH) Branding & Live WCAG Palette preview.
- `docs/images/ghost-studio-en.png` (`68.8 KB`) — Publishing Studio (EN) Templates & 1-Click Publisher (0 Chinese leakage).
