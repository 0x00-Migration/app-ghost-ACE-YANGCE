# Ghost for Dopame OS

Local-first Dopame OS migration of **[Ghost](https://github.com/TryGhost/Ghost)** (`6.81.0-rc.0`, pinned upstream commit `f66686e2f4f62f40694551d084a7dbd2663079e3`, MIT License) — running directly on Bun `1.4.5` with Bun's built-in `bun:sqlite`, native Linux x64 Sharp image optimization, an integrated bilingual **Ghost Publishing Studio** (`/_studio`), full WAI-ARIA accessibility, and 5 system-agent callable `acde:actions`.

> **Upstream Attribution & License**: Based on [TryGhost/Ghost](https://github.com/TryGhost/Ghost) (`f66686e`, Ghost `6.81.0-rc.0`). This repository retains the upstream [MIT License](./LICENSE) (`Copyright (c) 2013-2026 Ghost Foundation`).

---

## Visual Preview

| Public Blog with Custom Branding & Cover Post (`/`) | Ghost Admin Members Directory (`/ghost/#/members`) |
| :---: | :---: |
| ![Ghost Public Blog Home](./docs/images/ghost-home-branding.png) | ![Ghost Admin Members](./docs/images/ghost-admin-members.png) |

| Ghost Publishing Studio — 中文界面 (`/_studio`) | Ghost Publishing Studio — Pure EN Mode (`/_studio?lang=en`) |
| :---: | :---: |
| ![Ghost Publishing Studio ZH](./docs/images/ghost-studio-zh.png) | ![Ghost Publishing Studio EN](./docs/images/ghost-studio-en.png) |

Full end-to-end verification metrics, Docker amd64 audit, dual-pass persistence checks, 7-page CDP AXTree results, and `acdev action` logs are documented in **[Final Acceptance Report (`docs/final-acceptance-report.md`)](./docs/final-acceptance-report.md)**.

---

## Quick Start (Out-of-the-Box)

No manual config editing, no external database setup, and no extra runtime dependencies are required inside Dopame OS:

1. **Launch the app** in Dopame OS (or locally via `acdev dev`). The Bun gateway boots Ghost automatically against writable `$ACDE_APP_DATA` and initializes all **118 SQLite tables / 419 migrations** in ~5.6–7.9s cold start (~2.6s warm start).
2. **Entry Routes**:
   - **`/ghost/#/setup`** — First-time local owner setup (creates the local owner account in SQLite).
   - **`/`** — Public Ghost blog storefront (Source / Casper themes seeded into `$ACDE_APP_DATA/content/themes`).
   - **`/ghost/`** — Full Ghost 6.81 Admin SPA (Posts, Koenig Editor, Pages, Tags, Members, Design & Settings).
   - **`/_studio`** — Built-in **Ghost Publishing Studio** (also reachable via the bottom-right `#dopame-quick-nav` switcher bar on `/` and `/ghost/`).

### Building Locally from Source

```bash
bun install --frozen-lockfile
node scripts/prepare-upstream.mjs
node scripts/bundle-ghost.mjs --include-linux
bun run test
acdev check --platform linux
acdev build
```

---

## Technical Architecture & Native Module Disclosure

We disclose every runtime adaptation and native dependency transparently:

| Component | Details & Verified Measurements |
| --- | --- |
| **SQLite Engine (`0` V8 `.node` addons)** | **`0` `better_sqlite3.node` binaries** and **`0` V8 native addons**. Replaced via a pure-JS `better-sqlite3` -> `bun:sqlite` compatibility shim (`src/shims/better-sqlite3/`) tested with Knex 3.3.0 & Ghost's `better-sqlite3-patches.js` (7/7 unit tests, 58 assertions), plus `patches/001-knex-migrator-sort-migrations.patch` (deterministic migration ordering) and `module-sync` export mirroring for Bun 1.4.5. Verified **118 tables / 419 migrations** and **25–59ms** graceful `SIGTERM` shutdown. |
| **Image Processing (`1` Linux x64 N-API `.node`)** | Retains exactly **`1` Linux x64 N-API native addon**: `@img/sharp-linux-x64` (`v0.35.5`, `libvips 8.18.7`). Verified natively inside a clean read-only `ubuntu:24.04` (`linux/amd64`) container running Bun 1.4.5 for PNG -> JPEG/WebP resizing and Ghost responsive image pipelines. Includes an explicit fallback env switch `GHOST_DISABLE_IMAGE_OPT=1` if image resizing ever needs to be bypassed. |
| **Package Footprint** | Single `.acde` package archive ~**67.0 MiB** (`70.3 MB`), **`0` symlinks**, **`0` unpruned `.ts` files** in `vendor/ghost`, and **`0` `docs/` leakage** into `.acde/`. |
| **Gateway & Process Isolation** | `src/server.ts` (`Bun.serve` on port 3000 -> `acde-listen.js` Unix socket) proxies to Ghost on a dynamically probed loopback port (`ECONNREFUSED` probe, avoiding `net.Server.listen(0)` inside `ACDE_APP_SOCKETS`) and strips `ACDE_*` / `PORT` env vars from the child process. |

---

## Feature & Agent Capability Matrix

### 1. Five Core Ghost Flows (Verified Across Cold Boot + Restart Persistence)
1. **Owner Setup, Sign Out & Sign In**: Complete `/ghost/#/setup`, sign out, and re-authenticate cleanly over plain HTTP (`acde.local` / `127.0.0.1` cookie handling).
2. **Illustrated Post Publishing**: Compose bilingual posts in Ghost's Koenig editor, upload local PNG images (`POST /ghost/api/admin/images/upload/` -> `$ACDE_APP_DATA/content/images/`), and render responsively on `/`.
3. **Standalone Pages & Tag Archives**: Publish static pages (`/about-dopame/`) and tag archives (`/tag/.../`) with full image and post listing persistence.
4. **Live Site Branding & Accent Color**: Update site title, description, and `--ghost-accent-color` with instant reflection on `/`.
5. **Local Member Directory (Zero Outbound Email)**: Create and manage members locally without SMTP or external mail delivery errors.

### 2. Four Ghost Publishing Studio Features (`/_studio`) + Persistent Bilingual Toggle
- **Persistent `中文 / EN` Toggle**: Persisted via `localStorage.dopame_ghost_lang` and `?lang=zh` / `?lang=en`, verified programmatically and visually with **0 Chinese characters in EN mode**.
- **Feature 1 — Curated Post Templates & 1-Click Illustrated Publisher**: 4 bilingual templates (Engineering Postmortem, Product Release Notes, Bilingual Weekly, Deep Book Notes) + optional local 1200x630 PNG cover generation via Sharp uploaded through Ghost's real image API.
- **Feature 2 — Site Branding & Accent Color Live Palette Studio**: 6 curated high-contrast palettes + custom hex picker, live WCAG contrast ratio (AA/AAA) calculator, live mini-blog card preview, and 1-click sync to Ghost.
- **Feature 3 — Content & Members Backup/Export & Incremental JSON Importer**: 1-click secret-free `dopame-ghost-backup/v1` JSON snapshot export, readable Markdown archive (`.md`) export, dry-run validator, and idempotent incremental importer that skips existing slugs and emails.
- **Feature 4 — Ghost & `bun:sqlite` Live Health & Storage Monitor**: Real-time status, dynamic port, PID, uptime, setup state, `ghost.db` size, 118 tables / 419 migrations, live content/member counts, local image disk usage, 5-second auto-refresh toggle, ANSI-stripped & host-path-redacted 50-line runtime log viewer, and 1-click zero-data-loss graceful Ghost restart.

### 3. System Agent Operable (WAI-ARIA + CDP AXTree + `acdev inspect`)
- Full semantic landmarks (`banner`, `navigation`, `main`, `tabpanel`, `contentinfo`), explicit `<label for>` / `aria-label` bindings, keyboard tab navigation, and `aria-live="polite"` feedback in `/_studio`.
- Lightweight `#dopame-a11y-enhancer` (`MutationObserver` in `src/studio/dopame-inject.js`) assigns meaningful `aria-label`s to unnamed icon-only controls across `/` and `/ghost/`.
- Verified via headless Chrome CDP `Accessibility.getFullAXTree` across **7 pages** (`/_studio`, `/_studio?lang=en`, `/`, `/ghost/#/posts`, `/ghost/#/tags`, `/ghost/#/members`, `/ghost/#/settings/general`): **284 interactive controls, 0 unnamed controls, 0 `console.error`, 0 `pageerror`, 0 HTTP 5xx, 0 external requests**.

### 4. System Agent Callable (5 Standard `acde:actions`)

Declared in `acde.config.jsonc` and bridged via static `public/acde-actions.js` (`.acde/web/acde-actions.js`) using `import actions from 'acde:actions'` -> `POST /api/actions/:name`:

| Action | Description | Mode |
| --- | --- | --- |
| `get_site_health` | Live Ghost status, PID, port, setup state, SQLite schema/entity counts, and local image storage metrics (works pre- and post-setup) | `readOnly` |
| `create_and_publish_post` | Publish or draft a post from Markdown/text with optional tag and auto-generated Sharp PNG cover image | Write |
| `create_page_and_tag` | Create a standalone published Ghost page, a tag, or both together (requires at least one of `pageTitle` or `tagName`) | Write |
| `update_site_branding` | Update Ghost `title`, `description`, and/or `accentColor` (`^#[0-9a-fA-F]{6}$`) | Write |
| `create_member` | Register a local Ghost member with `name`, valid `email`, optional `note` and `labels` | Write |

```bash
# 1. Inspect live health & SQLite metrics
acdev action ghost get_site_health '{}'

# 2. Publish an illustrated post with a generated local PNG cover
acdev action ghost create_and_publish_post \
  '{"title":"Local-First Release","content":"## Highlights\n\nPublished via acde:actions.","tag":"Release","status":"published","generateImage":true}'

# 3. Create a standalone page and tag
acdev action ghost create_page_and_tag \
  '{"pageTitle":"Architecture Guide","pageSlug":"architecture","pageContent":"## Overview\n\nLocal SQLite storage.","tagName":"Engineering","tagSlug":"engineering"}'

# 4. Update site branding & accent color
acdev action ghost update_site_branding \
  '{"title":"Dopame Ghost Studio","description":"Local-first independent publication","accentColor":"#0F766E"}'

# 5. Add a local member
acdev action ghost create_member \
  '{"name":"Ada Reader","email":"ada@example.com","note":"Early subscriber","labels":["VIP"]}'
```

---

## Known Differences & Limitations (与原项目的差异与已知问题)

1. **Local SQLite vs. Production MySQL 8**: Upstream Ghost recommends MySQL 8 for multi-node cloud production; this Dopame OS edition uses local SQLite (`$ACDE_APP_DATA/content/data/ghost.db`) via the pure-JS `bun:sqlite` shim so each desktop installation is zero-config, single-file, and immediately portable.
2. **Local Publication Origin (`http://acde.local`)**: Inside Dopame OS, Ghost's canonical `url` is configured to `http://acde.local` (or `http://127.0.0.1:<port>` in standalone local dev), designed for local-first publishing rather than direct public internet hosting.
3. **Offline Hardening & Disabled Mail Delivery**:
   - External CDN scripts and remote probes (`cdn.jsdelivr.net` Portal/Sodo Search/Announcement Bar/Comments/Admin Toolbar, `fonts.bunny.net`, `ghost.org/changelog.json`, `static.ghost.org`, Gravatar, update checks, RPC pings) are disabled or served from local offline stubs to guarantee **0 external network requests**.
   - Mail delivery uses Ghost's built-in `Stub` transport (`mail__transport=Stub`) with `sendWelcomeEmail=false` and `security__staffDeviceVerification=false`, so creating sites and members never attempts outbound SMTP or produces mail error stack traces.
4. **Zero-Hardcoded-Password Studio & Action Authentication**: `src/services/ghost-api.ts` never stores or hardcodes admin credentials. After initial owner setup completes, it idempotently creates a local `Dopame Studio Bridge` Staff Admin API Key in SQLite and mints 4-minute HS256 JWTs for local Ghost Admin API calls. Before setup is finished, write APIs and write actions intentionally return HTTP `409` (`SETUP_REQUIRED`), while `get_site_health` remains available.

---

## AI-Assisted Development Disclosure

This migration, compatibility shim, Publishing Studio UI, WAI-ARIA enhancer, `acde:actions` bridge, and automated end-to-end verification suites (`scripts/verify-e2e.ts`, `scripts/verify-phase3.ts`, `scripts/verify-acdev-actions.ts`) were developed and verified with AI coding agent assistance, with every technical claim validated against real headless Chrome CDP runs, clean `ubuntu:24.04` Docker amd64 execution, `acdev dev --headless` live sessions, and GitHub Actions CI builds.

---

## License

MIT License — see [LICENSE](./LICENSE). Upstream project: [TryGhost/Ghost](https://github.com/TryGhost/Ghost).
