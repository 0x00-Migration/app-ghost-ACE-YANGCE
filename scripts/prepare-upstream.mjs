#!/usr/bin/env node
/**
 * Reproducible Ghost 6.81 upstream checkout + minimal build + bundle orchestrator.
 *
 * Usage:
 *   node scripts/prepare-upstream.mjs            # reuse ./upstream if present, else shallow clone pinned commit
 *   node scripts/prepare-upstream.mjs --clean    # wipe ./upstream and re-clone from GitHub
 *   node scripts/prepare-upstream.mjs --skip-build  # skip pnpm install/build and only run bundle-ghost.mjs
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const UPSTREAM_DIR = path.join(ROOT_DIR, 'upstream');

export const UPSTREAM_REPO = 'https://github.com/TryGhost/Ghost.git';
export const UPSTREAM_COMMIT = 'f66686e2f4f62f40694551d084a7dbd2663079e3';

const args = new Set(process.argv.slice(2));
const clean = args.has('--clean');
const skipBuild = args.has('--skip-build');
const includeLinux = args.has('--include-linux');

function run(cmd, cmdArgs, options = {}) {
  const label = [cmd, ...cmdArgs].join(' ');
  console.log(`\n[prepare-upstream] $ ${label}`);
  execFileSync(cmd, cmdArgs, {
    stdio: 'inherit',
    ...options,
  });
}

function makeBuildEnv() {
  const env = {
    ...process.env,
    npm_config_manage_package_manager_versions: 'false',
    pnpm_config_manage_package_manager_versions: 'false',
    pnpm_config_verify_deps_before_run: 'false',
  };
  // In CI / container builds, avoid global virtual store cross-mount links
  if (process.env.CI === 'true') {
    env.pnpm_config_enable_global_virtual_store = 'false';
  }
  return env;
}

function ensureUpstreamCheckout() {
  if (clean && fs.existsSync(UPSTREAM_DIR)) {
    console.log(`[prepare-upstream] Cleaning existing ${UPSTREAM_DIR}`);
    fs.rmSync(UPSTREAM_DIR, { recursive: true, force: true });
  }

  const pkgPath = path.join(UPSTREAM_DIR, 'package.json');
  if (fs.existsSync(pkgPath)) {
    console.log(`[prepare-upstream] Reusing existing upstream directory: ${UPSTREAM_DIR}`);
    return;
  }

  fs.mkdirSync(UPSTREAM_DIR, { recursive: true });
  console.log(
    `[prepare-upstream] Shallow cloning ${UPSTREAM_REPO} @ ${UPSTREAM_COMMIT} into ${UPSTREAM_DIR}`,
  );
  run('git', ['init'], { cwd: UPSTREAM_DIR });
  run('git', ['remote', 'add', 'origin', UPSTREAM_REPO], { cwd: UPSTREAM_DIR });
  run('git', ['fetch', '--depth', '1', 'origin', UPSTREAM_COMMIT], { cwd: UPSTREAM_DIR });
  run('git', ['checkout', '--detach', 'FETCH_HEAD'], { cwd: UPSTREAM_DIR });
  // Ensure default themes (casper/source) are present if they are submodules
  if (fs.existsSync(path.join(UPSTREAM_DIR, '.gitmodules'))) {
    const sourcePkg = path.join(UPSTREAM_DIR, 'ghost', 'content', 'themes', 'source', 'package.json');
    if (!fs.existsSync(sourcePkg)) {
      console.log('[prepare-upstream] Initializing theme submodules...');
      run('git', ['submodule', 'update', '--init', '--depth', '1', '--recursive'], {
        cwd: UPSTREAM_DIR,
      });
    }
  }
}

function buildUpstream() {
  const env = makeBuildEnv();

  const hasNodeModules = fs.existsSync(
    path.join(UPSTREAM_DIR, 'ghost', 'node_modules', 'knex', 'package.json'),
  );
  if (!hasNodeModules || clean) {
    run(
      'pnpm',
      [
        'install',
        '--no-runtime',
        '--frozen-lockfile',
        '--filter',
        'ghost...',
        '--filter',
        '@tryghost/admin...',
        '--filter',
        'ghost-monorepo',
      ],
      { cwd: UPSTREAM_DIR, env },
    );
  } else {
    console.log('[prepare-upstream] Dependencies already installed in upstream/; skipping pnpm install');
  }

  const adminIndex = path.join(
    UPSTREAM_DIR,
    'ghost',
    'core',
    'built',
    'admin',
    'index.html',
  );
  const ghostMinCss = path.join(
    UPSTREAM_DIR,
    'ghost',
    'core',
    'frontend',
    'public',
    'ghost.min.css',
  );
  const bootJs = path.join(UPSTREAM_DIR, 'ghost', 'core', 'boot.js');

  if (!clean && fs.existsSync(adminIndex) && fs.existsSync(ghostMinCss) && fs.existsSync(bootJs)) {
    console.log('[prepare-upstream] Ghost backend + Admin artifacts already built; skipping rebuild');
    return;
  }

  run('pnpm', ['--filter-prod', 'ghost^...', '-r', 'run', 'build'], {
    cwd: UPSTREAM_DIR,
    env,
  });
  run('pnpm', ['--filter', 'ghost', 'run', 'build:tsc'], {
    cwd: UPSTREAM_DIR,
    env,
  });
  run('pnpm', ['--filter', 'ghost', 'run', 'build:assets'], {
    cwd: UPSTREAM_DIR,
    env,
  });
  run('pnpm', ['nx', 'run', '@tryghost/admin:build'], {
    cwd: UPSTREAM_DIR,
    env,
  });
}

function main() {
  const t0 = Date.now();
  ensureUpstreamCheckout();
  if (!skipBuild) {
    buildUpstream();
  }
  const bundleArgs = [path.join(__dirname, 'bundle-ghost.mjs')];
  if (includeLinux) {
    bundleArgs.push('--include-linux');
  }
  run(process.execPath, bundleArgs, { cwd: ROOT_DIR, env: makeBuildEnv() });
  console.log(`\n[prepare-upstream] Completed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main();
