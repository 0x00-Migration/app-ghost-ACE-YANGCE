# Ghost for Dopame OS

Local-first Dopame OS migration of [Ghost](https://github.com/TryGhost/Ghost) (`6.81.0-rc.0`, pinned upstream commit `f66686e2f4f62f40694551d084a7dbd2663079e3`), powered by Bun (`1.4.5`), Bun's built-in `bun:sqlite` (via a pure-JS `better-sqlite3` compatibility shim), and native `sharp` image processing — with zero external network dependencies, zero hardcoded credentials, full WAI-ARIA accessibility, and 5 system-agent callable `acde:actions`.

## Architecture Overview

- **Bun Reverse-Proxy Gateway (`src/server.ts`)**: Listens on `127.0.0.1:3000` (mapped to Unix sockets via `acde-listen.js` inside Dopame OS), proxies `/` and `/ghost/` to Ghost on a dynamically allocated loopback port, hosts the local Publishing Studio (`/_studio`), serves local offline stubs, and dispatches `/api/actions/:name`.
- **Ghost Lifecycle Manager (`src/services/ghost.ts`)**: Launches Ghost from read-only `vendor/ghost` against writable `$ACDE_APP_DATA`, exposes real-time `bun:sqlite` telemetry (118 tables, 419 migrations, live content/member/image counts), and supports zero-data-loss graceful restart.
- **Ghost Staff Admin API Bridge (`src/services/ghost-api.ts`)**: Never hardcodes admin passwords. After initial owner setup (`setupComplete === true`), idempotently provisions a local `Dopame Studio Bridge` Staff Admin API Key in SQLite and mints short-lived (4-minute) HS256 JWTs (`Authorization: Ghost <jwt>`). Before setup, write endpoints safely return HTTP `409 SETUP_REQUIRED`.
- **Pure-JS `better-sqlite3` -> `bun:sqlite` Shim (`src/shims/better-sqlite3/`)**: Drop-in replacement supporting Knex, Ghost's `better-sqlite3-patches.js`, BigInt binding, transactions, pragmas, and normalized SQLite error codes.

## Ghost Publishing Studio (`/_studio`)

Accessible via the non-intrusive floating switcher bar (`#dopame-quick-nav`) on `/` and `/ghost/` or directly at `/_studio`:

- **Persistent Bilingual Toggle (`中文 / EN`)**: Persisted in `localStorage.dopame_ghost_lang` and synced via `?lang=zh` / `?lang=en` with zero Chinese character leakage in English mode.
- **1. Curated Post Templates & 1-Click Illustrated Publisher**: 4 bilingual editorial blueprints (Engineering Postmortem, Product Release Notes, Bilingual Weekly, Deep Book Notes) with optional local 1200x630 PNG cover generation via Sharp uploaded through Ghost's real `/ghost/api/admin/images/upload/` pipeline.
- **2. Site Branding & Accent Color Live Palette Studio**: Live title/description editor, 6 curated high-contrast palettes + custom hex picker, real-time WCAG contrast ratio (AA/AAA) badges, live mini-blog header & card preview, and 1-click sync to Ghost settings (`--ghost-accent-color`).
- **3. Content & Members Backup/Export & Incremental JSON Importer**: 1-click secret-free `dopame-ghost-backup/v1` JSON snapshot export, readable Markdown archive (`.md`) export, dry-run validator, and idempotent incremental importer that skips existing slugs and emails cleanly.
- **4. Ghost & `bun:sqlite` Live Health & Storage Monitor**: Live status, dynamic port, PID, uptime, setup status, `ghost.db` size, 118 tables / 419 migrations, live post/page/tag/member counts, `$ACDE_APP_DATA/content/images/` disk metrics, 5-second auto-refresh toggle, 50-line runtime log viewer, and 1-click graceful Ghost restart.

## Accessibility (System Agent Operable)

- Full WAI-ARIA landmarks (`header`, `nav`, `main`, `section`, `footer`), heading hierarchy, explicit `<label for>` / `aria-label` bindings, keyboard tab navigation, and `aria-live="polite"` feedback regions in `/_studio`.
- Lightweight `#dopame-a11y-enhancer` (in `src/studio/dopame-inject.js`) with `MutationObserver` automatically labels unnamed icon-only controls across Ghost `/` and `/ghost/` SPA routes without altering visual layout.
- Verified via headless Chrome CDP `Accessibility.getFullAXTree` across 7 routes (`/_studio`, `/_studio?lang=en`, `/`, `/ghost/#/posts`, `/ghost/#/tags`, `/ghost/#/members`, `/ghost/#/settings/general`) with **0 unnamed interactive controls** and clean `acdev inspect` output.

## System Agent Actions (`acde:actions`)

Declared in `acde.config.jsonc` and bridged via static `public/acde-actions.js` (`.acde/web/acde-actions.js`) to `/api/actions/:name`:

| Action | Description | Risk / Mode |
| --- | --- | --- |
| `get_site_health` | Read live Ghost status, PID, port, setup state, SQLite schema/entity counts, and local image storage metrics | `readOnly` |
| `create_and_publish_post` | Create a published or draft post from Markdown/text with optional tag and auto-generated Sharp PNG cover | Write |
| `create_page_and_tag` | Create a published static Ghost page, a Ghost tag, or both together (requires at least one) | Write |
| `update_site_branding` | Update Ghost site `title`, `description`, and/or `accentColor` (`^#[0-9a-fA-F]{6}$`) | Write |
| `create_member` | Register a local Ghost member with `name`, valid `email`, optional `note` and `labels` | Write |

### CLI Examples (`acdev action`)

```bash
# 1. Inspect live health & SQLite metrics (works both pre- and post-setup)
acdev action ghost get_site_health '{}'

# 2. Create and publish a post with a locally generated PNG cover image
acdev action ghost create_and_publish_post \
  '{"title":"Local-First Release","content":"## Highlights\n\nPublished via acde:actions.","tag":"Release","status":"published","generateImage":true}'

# 3. Create a standalone Ghost page and tag
acdev action ghost create_page_and_tag \
  '{"pageTitle":"Architecture Guide","pageSlug":"architecture","pageContent":"## Overview\n\nLocal SQLite storage.","tagName":"Engineering","tagSlug":"engineering"}'

# 4. Update site branding & accent color
acdev action ghost update_site_branding \
  '{"title":"Dopame Ghost Studio","description":"Local-first independent publication","accentColor":"#0F766E"}'

# 5. Create a local member/subscriber
acdev action ghost create_member \
  '{"name":"Ada Reader","email":"ada@example.com","note":"Early subscriber","labels":["VIP"]}'
```

## Local Development & Verification

```bash
# Install dependencies and prepare Ghost bundle (with Linux x64 Sharp prebuilds)
bun install --frozen-lockfile
node scripts/prepare-upstream.mjs
node scripts/bundle-ghost.mjs --include-linux

# Run unit tests, Dopame OS package check, and build
bun run test
acdev check --platform linux
acdev build

# Run full E2E verification suites
bun run scripts/verify-e2e.ts
bun run scripts/verify-phase3.ts
bun run scripts/verify-acdev-actions.ts
```

## License

This project retains the upstream [MIT License](./LICENSE) (Copyright (c) 2013-2026 Ghost Foundation).
