# Upstream & Runtime Patches

Minimal, reproducible patches applied during the Dopame OS Ghost 6.81 (`TryGhost/Ghost` commit `f66686e2f4f62f40694551d084a7dbd2663079e3`) build and packaging pipeline.

## Patch Inventory

### `001-knex-migrator-sort-migrations.patch`
- **Target**: `node_modules/knex-migrator/lib/utils.js` (`knex-migrator@6.4.2`)
- **Why**: `readMigrationFiles()` iterates `fs.readdirSync(absolutePath)` without sorting. Under Bun (`1.4.5`) and non-sorted filesystems (such as Linux ext4/overlayfs), `readdirSync` returns directory entries in arbitrary OS order, causing `init/2-create-fixtures.js` to execute before `init/1-create-tables.js` (`SQLITE_ERROR: no such table: roles`).
- **Fix**: Deterministically sort `[...migrations.values()]` lexicographically by `name`.

## Upstream Ghost Source
- No patches to `TryGhost/Ghost` source files were required to build Ghost `6.81.0-rc.0` backend (`build:tsc`, `build:assets`) or React 18 Admin + Koenig (`@tryghost/admin:build`).
- Note for `pnpm@12.16.1` filtered installs: set `npm_config_manage_package_manager_versions=false` and `pnpm_config_verify_deps_before_run=false` when invoking workspace build scripts after a filtered `pnpm install --no-runtime`.
- Note for Bun runtime: when running Ghost directly under Bun, remove unpruned `.ts` source files (handled in production by `ghost/scripts/prune.mts --profile=image`) because Bun resolves `.ts` ahead of sibling compiled `.js` files.
