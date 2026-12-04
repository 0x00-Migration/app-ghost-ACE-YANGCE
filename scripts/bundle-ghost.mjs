#!/usr/bin/env node
/**
 * Bundle Ghost 6.81 into ./vendor/ghost with:
 *  1. `pnpm deploy --prod --config.inject-workspace-packages=true --config.node-linker=hoisted`
 *  2. `ghost/scripts/prune.mts --profile=image` (strips uncompiled .ts, .d.ts, .map, docs, C/C++ build inputs)
 *  3. Zero-symlink flattening (0 symlinks anywhere under vendor/ghost)
 *  4. Physical replacement of `better-sqlite3` with our pure-JS `bun:sqlite` shim (0 `better_sqlite3.node`)
 *  5. Deterministic migration sorting patch applied to `knex-migrator/lib/utils.js`
 *  6. Strict post-bundle verification & native `.node` audit
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const UPSTREAM_DIR = path.join(ROOT_DIR, 'upstream');
const UPSTREAM_GHOST = path.join(UPSTREAM_DIR, 'ghost');
const SHIM_DIR = path.join(ROOT_DIR, 'src', 'shims', 'better-sqlite3');
const KNEX_MIGRATOR_PATCH = path.join(
  ROOT_DIR,
  'patches',
  '001-knex-migrator-sort-migrations.patch',
);
const VENDOR_GHOST = path.join(ROOT_DIR, 'vendor', 'ghost');

const args = new Set(process.argv.slice(2));
const includeLinux =
  args.has('--include-linux') || process.env.GHOST_BUNDLE_INCLUDE_LINUX === '1';

function run(cmd, cmdArgs, options = {}) {
  console.log(`[bundle-ghost] $ ${cmd} ${cmdArgs.join(' ')}`);
  execFileSync(cmd, cmdArgs, { stdio: 'inherit', ...options });
}

function walk(dir, visitor) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const keepGoing = visitor(fullPath, entry);
    if (keepGoing === false) continue;
    if (entry.isDirectory()) {
      walk(fullPath, visitor);
    }
  }
}

function removeBinAndResolveSymlinks(rootDir) {
  // 1. Remove all node_modules/.bin directories (only contain CLI symlinks, unused at runtime)
  const binDirs = [];
  walk(rootDir, (fullPath, entry) => {
    if (entry.isDirectory() && entry.name === '.bin' && path.basename(path.dirname(fullPath)) === 'node_modules') {
      binDirs.push(fullPath);
      return false;
    }
  });
  for (const dir of binDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 2. Remove unused pnpm metadata files / virtual store if empty
  const pnpmMeta = path.join(rootDir, 'node_modules', '.pnpm');
  if (fs.existsSync(pnpmMeta)) {
    fs.rmSync(pnpmMeta, { recursive: true, force: true });
  }

  // 3. Dereference any remaining symlinks (e.g. theme CLAUDE.md -> AGENTS.md)
  let dereferenced = 0;
  let removedBroken = 0;
  const resolvePass = () => {
    const links = [];
    walk(rootDir, (fullPath, entry) => {
      if (entry.isSymbolicLink()) {
        links.push(fullPath);
        return false;
      }
    });
    for (const linkPath of links) {
      let targetReal;
      try {
        targetReal = fs.realpathSync(linkPath);
      } catch {
        fs.rmSync(linkPath, { force: true });
        removedBroken += 1;
        continue;
      }
      const stat = fs.statSync(targetReal);
      fs.rmSync(linkPath, { force: true });
      if (stat.isDirectory()) {
        fs.cpSync(targetReal, linkPath, { recursive: true, dereference: true });
      } else {
        fs.copyFileSync(targetReal, linkPath);
      }
      dereferenced += 1;
    }
    return links.length;
  };

  for (let pass = 0; pass < 5; pass++) {
    if (resolvePass() === 0) break;
  }

  console.log(
    `[bundle-ghost] Flattened symlinks: removed ${binDirs.length} .bin dirs, dereferenced ${dereferenced}, removed ${removedBroken} broken`,
  );
}

function injectBetterSqlite3Shim(stagingDir) {
  // Find every actual npm package directory named `node_modules/better-sqlite3`
  // (never touch `knex/lib/dialects/better-sqlite3`!).
  const targets = [];
  walk(path.join(stagingDir, 'node_modules'), (fullPath, entry) => {
    if (
      entry.isDirectory() &&
      entry.name === 'better-sqlite3' &&
      path.basename(path.dirname(fullPath)) === 'node_modules'
    ) {
      targets.push(fullPath);
      return false;
    }
  });

  if (targets.length === 0) {
    targets.push(path.join(stagingDir, 'node_modules', 'better-sqlite3'));
  }

  for (const targetDir of targets) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(targetDir, { recursive: true });
    fs.cpSync(SHIM_DIR, targetDir, { recursive: true });
    console.log(`[bundle-ghost] Replaced ${path.relative(stagingDir, targetDir)} with bun:sqlite shim`);
  }

  // Also scrub any stray better_sqlite3.node anywhere
  walk(stagingDir, (fullPath, entry) => {
    if (entry.isFile() && entry.name.includes('better_sqlite3') && entry.name.endsWith('.node')) {
      fs.rmSync(fullPath, { force: true });
    }
  });
}

function patchKnexMigrator(stagingDir) {
  const utilsPaths = [];
  walk(path.join(stagingDir, 'node_modules'), (fullPath, entry) => {
    if (
      entry.isFile() &&
      entry.name === 'utils.js' &&
      path.basename(path.dirname(fullPath)) === 'lib' &&
      path.basename(path.dirname(path.dirname(fullPath))) === 'knex-migrator'
    ) {
      utilsPaths.push(fullPath);
    }
  });

  if (utilsPaths.length === 0) {
    throw new Error('Could not locate knex-migrator/lib/utils.js in staging bundle');
  }

  const needle = 'return [...migrations.values()];';
  const replacement = `return [...migrations.values()].sort((a, b) =>\n        a.name < b.name ? -1 : a.name > b.name ? 1 : 0\n    );`;

  for (const utilsPath of utilsPaths) {
    const src = fs.readFileSync(utilsPath, 'utf8');
    if (src.includes('a.name < b.name ? -1')) {
      console.log(`[bundle-ghost] knex-migrator already patched: ${path.relative(stagingDir, utilsPath)}`);
      continue;
    }
    if (!src.includes(needle)) {
      // Fallback: apply unified diff with patch(1)
      const pkgDir = path.dirname(path.dirname(utilsPath));
      run('patch', ['-p1', '-i', KNEX_MIGRATOR_PATCH], { cwd: pkgDir });
    } else {
      fs.writeFileSync(utilsPath, src.replace(needle, replacement), 'utf8');
    }

    const verified = fs.readFileSync(utilsPath, 'utf8');
    if (!verified.includes('a.name < b.name ? -1')) {
      throw new Error(`Post-patch assertion failed for ${utilsPath}`);
    }
    console.log(`[bundle-ghost] Applied deterministic migration sort patch to ${path.relative(stagingDir, utilsPath)}`);
  }
}

function patchModuleSyncExports(stagingDir) {
  // Bun 1.4.5 supports require(esm), but its package.json `exports` resolver does not yet
  // match Node 22.12+'s `"module-sync"` condition. Wherever a package declares `"module-sync"`
  // without `"require"` (notably `file-type@21.3.4`, used on every image upload), mirror
  // `"module-sync"` into `"require"` so CJS `require()` resolves cleanly under Bun.
  const patchObj = (node) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
    let changed = false;
    if (
      typeof node['module-sync'] === 'string' &&
      node.require === undefined
    ) {
      node.require = node['module-sync'];
      changed = true;
    }
    for (const val of Object.values(node)) {
      if (patchObj(val)) changed = true;
    }
    return changed;
  };

  let patchedCount = 0;
  walk(path.join(stagingDir, 'node_modules'), (fullPath, entry) => {
    if (!entry.isFile() || entry.name !== 'package.json') return;
    let raw;
    try {
      raw = fs.readFileSync(fullPath, 'utf8');
    } catch {
      return;
    }
    if (!raw.includes('"module-sync"')) return;
    const pkg = JSON.parse(raw);
    if (pkg.exports && patchObj(pkg.exports)) {
      fs.writeFileSync(fullPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
      patchedCount += 1;
      console.log(
        `[bundle-ghost] Added "require" fallback for "module-sync" exports in ${path.relative(stagingDir, fullPath)}`,
      );
    }
  });

  if (patchedCount === 0) {
    throw new Error('Expected to patch module-sync exports in file-type/package.json');
  }
}

function scrubExternalDefaultAssets(stagingDir) {
  // Remove default external static.ghost.org image URLs from initial settings & fixtures
  // so Ghost makes zero outbound network requests in offline Dopame OS environments.
  const defaultSettingsPath = path.join(
    stagingDir,
    'core',
    'server',
    'data',
    'schema',
    'default-settings',
    'default-settings.json',
  );
  if (fs.existsSync(defaultSettingsPath)) {
    const raw = fs.readFileSync(defaultSettingsPath, 'utf8');
    const updated = raw.replace(
      /"https:\/\/static\.ghost\.org\/[^"]*"/g,
      '""',
    );
    if (updated !== raw) {
      fs.writeFileSync(defaultSettingsPath, updated, 'utf8');
      console.log('[bundle-ghost] Scrubbed external static.ghost.org URLs in default-settings.json');
    }
  }

  const fixturesPath = path.join(
    stagingDir,
    'core',
    'server',
    'data',
    'schema',
    'fixtures',
    'fixtures.json',
  );
  if (fs.existsSync(fixturesPath)) {
    const raw = fs.readFileSync(fixturesPath, 'utf8');
    const updated = raw.replace(
      /"feature_image":\s*"https:\/\/static\.ghost\.org\/[^"]*"/g,
      '"feature_image": null',
    );
    if (updated !== raw) {
      fs.writeFileSync(fixturesPath, updated, 'utf8');
      console.log('[bundle-ghost] Scrubbed external static.ghost.org URLs in fixtures.json');
    }
  }

  // Offline-harden built React Admin assets (eliminate fonts.bunny.net, ghost.org/changelog.json,
  // static.ghost.org orb images, and suppress expected SessionExpiredError console.error noise).
  const adminAssetsDir = path.join(stagingDir, 'core', 'built', 'admin', 'assets');
  if (fs.existsSync(adminAssetsDir)) {
    let cssPatched = 0;
    let jsOfflinePatched = 0;
    let sessionErrPatched = 0;
    for (const file of fs.readdirSync(adminAssetsDir)) {
      const fullPath = path.join(adminAssetsDir, file);
      if (file.endsWith('.css') && file.startsWith('custom-fonts-')) {
        const raw = fs.readFileSync(fullPath, 'utf8');
        const updated = raw.replace(/@import\s+"https:\/\/fonts\.bunny\.net\/[^"]+";?/g, '');
        if (updated !== raw) {
          fs.writeFileSync(fullPath, updated, 'utf8');
          cssPatched += 1;
        }
      } else if (file.endsWith('.js')) {
        let raw = fs.readFileSync(fullPath, 'utf8');
        let changed = false;
        if (raw.includes('https://ghost.org/changelog.json') || raw.includes('https://static.ghost.org/v4.0.0/images/ghost-orb-')) {
          raw = raw
            .replace(/https:\/\/ghost\.org\/changelog\.json/g, '/api/dopame/changelog.json')
            .replace(/https:\/\/static\.ghost\.org\/v4\.0\.0\/images\/ghost-orb-\d+\.png/g, '/api/dopame/ghost-orb.svg');
          changed = true;
          jsOfflinePatched += 1;
        }
        const sessionErrRe = /if\(console\.error\((\w+)\),(\w+)\(\)&&!\(\1 instanceof (\w+)\)/g;
        if (sessionErrRe.test(raw)) {
          raw = raw.replace(
            sessionErrRe,
            'if(!($1 instanceof $3)&&console.error($1),$2()&&!($1 instanceof $3)',
          );
          changed = true;
          sessionErrPatched += 1;
        }
        if (changed) {
          fs.writeFileSync(fullPath, raw, 'utf8');
        }
      }
    }
    console.log(
      `[bundle-ghost] Offline-hardened Admin assets: css=${cssPatched}, jsUrls=${jsOfflinePatched}, sessionErrGuard=${sessionErrPatched}`,
    );
  }
}

function stripExtraNoise(stagingDir) {
  // prune.mts keeps itself (scripts/prune.mts); remove it after pruning so no .mts remains
  const pruneSelf = path.join(stagingDir, 'scripts', 'prune.mts');
  if (fs.existsSync(pruneSelf)) {
    fs.rmSync(pruneSelf, { force: true });
  }
  // Remove non-runtime root metadata files
  for (const rel of ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json', 'nodemon.json']) {
    const p = path.join(stagingDir, rel);
    if (fs.existsSync(p)) {
      fs.rmSync(p, { force: true });
    }
  }
  // Drop musl sharp binaries (Dopame OS / Ubuntu 24.04 target is glibc)
  const imgDir = path.join(stagingDir, 'node_modules', '@img');
  if (fs.existsSync(imgDir)) {
    for (const entry of fs.readdirSync(imgDir)) {
      if (entry.includes('linuxmusl')) {
        fs.rmSync(path.join(imgDir, entry), { recursive: true, force: true });
      }
    }
  }
  // Remove sourcemaps inside core/built/admin/assets (huge, ~45MB)
  let mapsRemoved = 0;
  walk(stagingDir, (fullPath, entry) => {
    if (entry.isFile() && fullPath.endsWith('.map')) {
      fs.rmSync(fullPath, { force: true });
      mapsRemoved += 1;
    }
  });
  if (mapsRemoved > 0) {
    console.log(`[bundle-ghost] Removed ${mapsRemoved} residual .map files`);
  }
}

function auditBundle(bundleDir) {
  // 1. Assert required runtime paths exist
  const requiredPaths = [
    'index.js',
    'package.json',
    'MigratorConfig.mjs',
    'bootstrap/index.js',
    'core/boot.js',
    'core/built/admin/index.html',
    'core/built/embed-renderer/v1.html',
    'core/frontend/public/ghost.min.css',
    'content/themes/source/package.json',
    'node_modules/@tryghost/i18n/locales',
    'node_modules/better-sqlite3/index.js',
    'node_modules/knex-migrator/lib/utils.js',
  ];

  for (const rel of requiredPaths) {
    const full = path.join(bundleDir, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing required Ghost runtime path in bundle: ${rel}`);
    }
  }

  // 2. Assert zero symlinks
  const symlinks = [];
  const nodeAddons = [];
  const tsFiles = [];
  let totalFiles = 0;
  let totalBytes = 0;

  walk(bundleDir, (fullPath, entry) => {
    if (entry.isSymbolicLink()) {
      symlinks.push(path.relative(bundleDir, fullPath));
      return false;
    }
    if (entry.isFile()) {
      totalFiles += 1;
      totalBytes += fs.statSync(fullPath).size;
      const rel = path.relative(bundleDir, fullPath);
      if (rel.endsWith('.node')) {
        nodeAddons.push(rel);
      }
      if (
        !rel.startsWith('node_modules/') &&
        /\.(?:[cm]?ts|tsx)$/.test(rel)
      ) {
        tsFiles.push(rel);
      }
    }
  });

  if (symlinks.length > 0) {
    throw new Error(`Bundle contains ${symlinks.length} symlinks (expected 0): ${symlinks.slice(0, 10).join(', ')}`);
  }
  if (tsFiles.length > 0) {
    throw new Error(`Bundle contains ${tsFiles.length} unpruned .ts files outside node_modules: ${tsFiles.slice(0, 10).join(', ')}`);
  }

  // 3. Assert 0 better_sqlite3.node and 0 bcrypt native addons
  const forbiddenAddons = nodeAddons.filter(
    (rel) => /better[_-]?sqlite3/i.test(rel) || /\bbcrypt\b/i.test(rel),
  );
  if (forbiddenAddons.length > 0) {
    throw new Error(`Forbidden native .node addons found: ${forbiddenAddons.join(', ')}`);
  }

  // 4. Assert better-sqlite3 is our bun:sqlite shim and Knex dialect is intact
  const shimContent = fs.readFileSync(
    path.join(bundleDir, 'node_modules', 'better-sqlite3', 'index.js'),
    'utf8',
  );
  if (!shimContent.includes("require('bun:sqlite')")) {
    throw new Error('node_modules/better-sqlite3/index.js is not the bun:sqlite shim!');
  }
  const knexDialect = fs.readFileSync(
    path.join(bundleDir, 'node_modules', 'knex', 'lib', 'dialects', 'better-sqlite3', 'index.js'),
    'utf8',
  );
  if (!knexDialect.includes('Client_BetterSQLite3')) {
    throw new Error('node_modules/knex/lib/dialects/better-sqlite3/index.js was unexpectedly modified!');
  }

  // 5. Assert knex-migrator sort patch is present
  const kmUtils = fs.readFileSync(
    path.join(bundleDir, 'node_modules', 'knex-migrator', 'lib', 'utils.js'),
    'utf8',
  );
  if (!kmUtils.includes('a.name < b.name ? -1')) {
    throw new Error('knex-migrator/lib/utils.js is missing the deterministic sort patch!');
  }

  console.log('\n[bundle-ghost] === BUNDLE AUDIT PASSED ===');
  console.log(`[bundle-ghost] Path: ${bundleDir}`);
  console.log(`[bundle-ghost] Files: ${totalFiles}, Size: ${(totalBytes / (1024 * 1024)).toFixed(1)} MB`);
  console.log(`[bundle-ghost] Symlinks: 0`);
  console.log(`[bundle-ghost] Unpruned .ts files: 0`);
  console.log(`[bundle-ghost] Native .node addons (${nodeAddons.length}):`);
  for (const addon of nodeAddons) {
    console.log(`  - ${addon}`);
  }
}

function main() {
  if (!fs.existsSync(path.join(UPSTREAM_GHOST, 'core', 'built', 'admin', 'index.html'))) {
    throw new Error('upstream/ghost is not built yet; run scripts/prepare-upstream.mjs first');
  }

  const stagingParent = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-bundle-stage-'));
  const stagingDir = path.join(stagingParent, 'ghost');

  const env = {
    ...process.env,
    npm_config_manage_package_manager_versions: 'false',
    pnpm_config_manage_package_manager_versions: 'false',
    pnpm_config_enable_global_virtual_store: 'false',
    pnpm_config_verify_deps_before_run: 'false',
  };

  try {
    const deployArgs = [
      '--filter=ghost',
      '--config.inject-workspace-packages=true',
      '--config.node-linker=hoisted',
      'deploy',
      '--prod',
      '--no-runtime',
    ];

    if (includeLinux && process.platform !== 'linux') {
      const cpus = Array.from(new Set([process.arch, 'x64'])).join(',');
      deployArgs.push(
        `--os=${process.platform},linux`,
        `--cpu=${cpus}`,
        '--libc=glibc',
      );
    }

    deployArgs.push(stagingDir);

    run('pnpm', deployArgs, { cwd: UPSTREAM_DIR, env });

    // Prune .ts/.d.ts/.map/docs/C++ build inputs using upstream's official image profile
    run(
      process.execPath,
      [path.join(UPSTREAM_GHOST, 'scripts', 'prune.mts'), stagingDir, '--profile=image'],
      { cwd: UPSTREAM_DIR, env },
    );

    // Ensure built admin & embed-renderer are present (in case deploy skipped them)
    for (const builtSub of ['admin', 'embed-renderer']) {
      const src = path.join(UPSTREAM_GHOST, 'core', 'built', builtSub);
      const dst = path.join(stagingDir, 'core', 'built', builtSub);
      if (fs.existsSync(src) && !fs.existsSync(dst)) {
        fs.cpSync(src, dst, { recursive: true });
      }
    }

    stripExtraNoise(stagingDir);
    removeBinAndResolveSymlinks(stagingDir);
    injectBetterSqlite3Shim(stagingDir);
    patchKnexMigrator(stagingDir);
    patchModuleSyncExports(stagingDir);
    scrubExternalDefaultAssets(stagingDir);
    auditBundle(stagingDir);

    // Atomically swap into ./vendor/ghost
    fs.mkdirSync(path.dirname(VENDOR_GHOST), { recursive: true });
    if (fs.existsSync(VENDOR_GHOST)) {
      fs.rmSync(VENDOR_GHOST, { recursive: true, force: true });
    }
    try {
      fs.renameSync(stagingDir, VENDOR_GHOST);
    } catch {
      fs.cpSync(stagingDir, VENDOR_GHOST, { recursive: true });
    }
    console.log(`[bundle-ghost] Successfully wrote ${VENDOR_GHOST}`);
  } finally {
    fs.rmSync(stagingParent, { recursive: true, force: true });
  }
}

main();
