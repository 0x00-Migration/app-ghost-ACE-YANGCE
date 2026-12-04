import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Database as BunDatabase } from 'bun:sqlite';

export type GhostLifecycleState = 'idle' | 'starting' | 'ready' | 'stopping' | 'stopped' | 'error';

export interface GhostHealthSnapshot {
  status: GhostLifecycleState;
  ready: boolean;
  setupComplete: boolean;
  pid: number | null;
  port: number | null;
  publicUrl: string;
  dataDir: string;
  vendorDir: string;
  bootMs: number | null;
  uptimeMs: number;
  lastError: string | null;
  sqlite: {
    path: string;
    exists: boolean;
    bytes: number;
    tables: number;
    migrations: number;
  };
  counts: {
    posts: number;
    pages: number;
    tags: number;
    members: number;
    users: number;
  };
  images: {
    dir: string;
    count: number;
    totalBytes: number;
  };
  logs: string[];
}

const CONTENT_SUBDIRS = [
  'data',
  'images',
  'media',
  'files',
  'themes',
  'adapters',
  'logs',
  'settings',
  'public',
] as const;

const STRIPPED_CHILD_ENV_KEYS = [
  'ACDE_APP_SOCKETS',
  'ACDE_APP_CHANNEL',
  'ACDE_LISTEN_SOCKET',
  'NODE_OPTIONS',
  'BUN_OPTIONS',
  'BUN_PRELOAD',
  'PORT',
] as const;

const MAX_LOG_LINES = 200;

function resolveVendorGhostDir(): string {
  const candidates = [
    process.env.GHOST_VENDOR_DIR,
    path.resolve(process.cwd(), 'vendor', 'ghost'),
    path.resolve(import.meta.dir, '..', '..', 'vendor', 'ghost'),
    path.resolve(import.meta.dir, '..', 'vendor', 'ghost'),
    path.resolve(import.meta.dir, 'vendor', 'ghost'),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.js'))) {
      return candidate;
    }
  }

  throw new Error(
    `Unable to locate bundled Ghost runtime (vendor/ghost/index.js). Checked: ${candidates.join(', ')}`,
  );
}

function copyTreeNoClobber(srcDir: string, dstDir: string): void {
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyTreeNoClobber(srcPath, dstPath);
    } else if (entry.isFile() && !fs.existsSync(dstPath)) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function isPortFreeByConnect(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    let settled = false;
    const finish = (free: boolean) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(free);
    };

    socket.setTimeout(250, () => finish(false));
    socket.once('connect', () => finish(false));
    socket.once('error', (err: NodeJS.ErrnoException) => {
      finish(err.code === 'ECONNREFUSED');
    });
  });
}

async function allocateFreeLoopbackPort(): Promise<number> {
  // Never call net.Server.listen(0) inside ACDE_APP_SOCKETS sandbox (acde-listen.js intercepts listen).
  // Use random high-port ECONNREFUSED probing which is safe in both sandboxed and local environments.
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = 23681 + Math.floor(Math.random() * 24000);
    if (await isPortFreeByConnect(candidate)) {
      return candidate;
    }
  }
  throw new Error('Failed to allocate a free loopback port for Ghost');
}

function countDirFiles(dir: string): { count: number; totalBytes: number } {
  if (!fs.existsSync(dir)) {
    return { count: 0, totalBytes: 0 };
  }
  let count = 0;
  let totalBytes = 0;
  const walk = (cur: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        try {
          totalBytes += fs.statSync(full).size;
          count += 1;
        } catch {
          // ignore transient files
        }
      }
    }
  };
  walk(dir);
  return { count, totalBytes };
}

let lastGoodSqlite: {
  sqlite: GhostHealthSnapshot['sqlite'];
  counts: GhostHealthSnapshot['counts'];
} | null = null;

function inspectSqlite(dbPath: string): {
  sqlite: GhostHealthSnapshot['sqlite'];
  counts: GhostHealthSnapshot['counts'];
} {
  const emptyCounts = { posts: 0, pages: 0, tags: 0, members: 0, users: 0 };
  if (!fs.existsSync(dbPath)) {
    return {
      sqlite: { path: dbPath, exists: false, bytes: 0, tables: 0, migrations: 0 },
      counts: emptyCounts,
    };
  }
  let bytes = 0;
  try {
    bytes = fs.statSync(dbPath).size;
  } catch {
    return {
      sqlite: { path: dbPath, exists: false, bytes: 0, tables: 0, migrations: 0 },
      counts: emptyCounts,
    };
  }

  let tables = 0;
  let migrations = 0;
  const counts = { ...emptyCounts };
  let db: BunDatabase | null = null;
  let readOk = false;
  try {
    db = new BunDatabase(dbPath, { readonly: true, create: false });
    db.exec('PRAGMA busy_timeout = 3000;');
    const tRow = db
      .prepare("SELECT COUNT(*) as cnt FROM sqlite_master WHERE type = 'table'")
      .get() as { cnt: number } | null;
    tables = tRow?.cnt ?? 0;

    const safeCount = (sql: string): number => {
      try {
        const row = db!.prepare(sql).get() as { cnt: number } | null;
        return row?.cnt ?? 0;
      } catch {
        return 0;
      }
    };

    migrations = safeCount('SELECT COUNT(*) as cnt FROM migrations');
    counts.posts = safeCount("SELECT COUNT(*) as cnt FROM posts WHERE type = 'post'");
    counts.pages = safeCount("SELECT COUNT(*) as cnt FROM posts WHERE type = 'page'");
    counts.tags = safeCount('SELECT COUNT(*) as cnt FROM tags');
    counts.members = safeCount('SELECT COUNT(*) as cnt FROM members');
    counts.users = safeCount("SELECT COUNT(*) as cnt FROM users WHERE status = 'active'");
    readOk = tables > 0;
  } catch {
    // ignore transient busy/uninitialized db reads
  } finally {
    if (db) {
      try {
        db.close(false);
      } catch {
        // ignore
      }
    }
  }
  if (!readOk && lastGoodSqlite && lastGoodSqlite.sqlite.path === dbPath) {
    return {
      sqlite: { ...lastGoodSqlite.sqlite, bytes },
      counts: { ...lastGoodSqlite.counts },
    };
  }
  const result = {
    sqlite: { path: dbPath, exists: true, bytes, tables, migrations },
    counts,
  };
  if (readOk) {
    lastGoodSqlite = result;
  }
  return result;
}

export class GhostService {
  private readonly vendorDir: string;
  private readonly dataDir: string;
  private readonly contentDir: string;
  private readonly tmpDir: string;
  private readonly dbPath: string;
  private readonly publicUrl: string;

  private proc: ReturnType<typeof Bun.spawn> | null = null;
  private ghostPort: number | null = null;
  private status: GhostLifecycleState = 'idle';
  private startedAt = Date.now();
  private bootMs: number | null = null;
  private lastError: string | null = null;
  private logs: string[] = [];
  private stopping = false;
  private readyPromise: Promise<boolean> | null = null;
  private resolveReady: ((ok: boolean) => void) | null = null;

  constructor(options: { gatewayPort: number; publicUrl?: string }) {
    this.vendorDir = resolveVendorGhostDir();
    this.dataDir = path.resolve(
      process.env.ACDE_APP_DATA || path.join(os.tmpdir(), 'dopame-ghost-data'),
    );
    this.contentDir = path.join(this.dataDir, 'content');
    this.tmpDir = path.join(this.dataDir, 'tmp');
    this.dbPath = path.join(this.contentDir, 'data', 'ghost.db');
    this.publicUrl =
      options.publicUrl ||
      process.env.GHOST_PUBLIC_URL ||
      (process.env.ACDE_APP_SOCKETS
        ? 'http://acde.local'
        : `http://127.0.0.1:${options.gatewayPort}`);
  }

  public isReady(): boolean {
    return this.status === 'ready' && this.ghostPort !== null && this.proc !== null;
  }

  public getPort(): number | null {
    return this.ghostPort;
  }

  public getPublicUrl(): string {
    return this.publicUrl;
  }

  public getStatus(): GhostLifecycleState {
    return this.status;
  }

  public getDataDir(): string {
    return this.dataDir;
  }

  public getDbPath(): string {
    return this.dbPath;
  }

  public getVendorDir(): string {
    return this.vendorDir;
  }

  public async waitUntilReady(timeoutMs = 25_000): Promise<boolean> {
    if (this.isReady()) return true;
    if (this.status === 'error' || this.status === 'stopped') return false;
    if (!this.readyPromise) return false;
    return Promise.race([
      this.readyPromise,
      Bun.sleep(timeoutMs).then(() => this.isReady()),
    ]);
  }

  private sanitizeLogLine(line: string): string {
    // Strip ANSI color escape codes and redact host-specific user paths for clean UI logs
    let clean = line.replace(/\u001b\[[0-9;]*m/g, '').replace(/\r$/, '');
    if (this.vendorDir) {
      clean = clean.split(this.vendorDir).join('<vendor>');
    }
    if (this.dataDir) {
      clean = clean.split(this.dataDir).join('<data>');
    }
    clean = clean.replace(/\/(?:Users|home)\/[^/\s:)"']+/g, '~');
    return clean;
  }

  private pushLog(line: string): void {
    const clean = this.sanitizeLogLine(line);
    if (!clean) return;
    this.logs.push(clean);
    if (this.logs.length > MAX_LOG_LINES) {
      this.logs.splice(0, this.logs.length - MAX_LOG_LINES);
    }
  }

  private prepareDataDirectory(): void {
    fs.mkdirSync(this.tmpDir, { recursive: true });
    for (const sub of CONTENT_SUBDIRS) {
      fs.mkdirSync(path.join(this.contentDir, sub), { recursive: true });
    }

    // Seed default themes (source, casper) into writable $ACDE_APP_DATA/content/themes without overwriting
    const bundledThemesDir = path.join(this.vendorDir, 'content', 'themes');
    for (const theme of ['source', 'casper']) {
      const srcTheme = path.join(bundledThemesDir, theme);
      const dstTheme = path.join(this.contentDir, 'themes', theme);
      if (fs.existsSync(srcTheme)) {
        copyTreeNoClobber(srcTheme, dstTheme);
      }
    }
  }

  private buildRuntimeConfig(ghostPort: number): Record<string, unknown> {
    const disableImageOpt = process.env.GHOST_DISABLE_IMAGE_OPT === '1';
    return {
      url: this.publicUrl,
      server: {
        host: '127.0.0.1',
        port: ghostPort,
        shutdownTimeout: 2000,
      },
      database: {
        client: 'better-sqlite3',
        connection: {
          filename: this.dbPath,
        },
        useNullAsDefault: true,
      },
      paths: {
        contentPath: this.contentDir,
      },
      logging: {
        level: 'info',
        transports: ['stdout'],
      },
      security: {
        staffDeviceVerification: false,
        embedPreviewUrl: '',
      },
      sendWelcomeEmail: false,
      mail: {
        transport: 'Stub',
      },
      updateCheck: {
        enabled: false,
      },
      disableMigrationBackups: true,
      privacy: {
        useUpdateCheck: false,
        useGravatar: false,
        useRpcPing: false,
        useStructuredData: true,
      },
      portal: { url: false },
      sodoSearch: { url: false, styles: false },
      announcementBar: { url: '/api/dopame/noop.js' },
      comments: { url: '/api/dopame/noop.js' },
      adminToolbar: { url: '/api/dopame/noop.js' },
      signupForm: { url: '/api/dopame/noop.js' },
      ...(disableImageOpt
        ? {
            imageOptimization: {
              resize: false,
              srcsets: false,
            },
          }
        : {}),
    };
  }

  private buildChildEnv(ghostPort: number): Record<string, string> {
    const childEnv: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined) {
        childEnv[k] = v;
      }
    }

    for (const key of STRIPPED_CHILD_ENV_KEYS) {
      delete childEnv[key];
    }

    const disableImageOpt = process.env.GHOST_DISABLE_IMAGE_OPT === '1';

    Object.assign(childEnv, {
      NODE_ENV: 'production',
      TMPDIR: this.tmpDir,
      TMP: this.tmpDir,
      TEMP: this.tmpDir,
      url: this.publicUrl,
      server__host: '127.0.0.1',
      server__port: String(ghostPort),
      server__shutdownTimeout: '2000',
      database__client: 'better-sqlite3',
      database__connection__filename: this.dbPath,
      database__useNullAsDefault: 'true',
      paths__contentPath: this.contentDir,
      logging__level: 'info',
      logging__transports: '["stdout"]',
      security__staffDeviceVerification: 'false',
      security__embedPreviewUrl: '',
      sendWelcomeEmail: 'false',
      mail__transport: 'Stub',
      updateCheck__enabled: 'false',
      disableMigrationBackups: 'true',
      privacy__useUpdateCheck: 'false',
      privacy__useGravatar: 'false',
      privacy__useRpcPing: 'false',
      privacy__useStructuredData: 'true',
      portal__url: 'false',
      sodoSearch__url: 'false',
      sodoSearch__styles: 'false',
      announcementBar__url: '/api/dopame/noop.js',
      comments__url: '/api/dopame/noop.js',
      adminToolbar__url: '/api/dopame/noop.js',
      signupForm__url: '/api/dopame/noop.js',
      ...(disableImageOpt
        ? {
            imageOptimization__resize: 'false',
            imageOptimization__srcsets: 'false',
          }
        : {}),
    });

    return childEnv;
  }

  private pumpStream(stream: ReadableStream<Uint8Array>, tag: 'out' | 'err'): void {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            this.pushLog(`[ghost:${tag}] ${line}`);
          }
        }
        if (buffer.trim()) {
          this.pushLog(`[ghost:${tag}] ${buffer}`);
        }
      } catch {
        // stream closed during shutdown
      }
    })();
  }

  public async start(): Promise<void> {
    if (this.status === 'starting' || this.status === 'ready') {
      return;
    }

    this.stopping = false;
    this.status = 'starting';
    this.lastError = null;
    this.bootMs = null;
    this.startedAt = Date.now();
    this.readyPromise = new Promise<boolean>((resolve) => {
      this.resolveReady = resolve;
    });

    try {
      this.prepareDataDirectory();
      const port = await allocateFreeLoopbackPort();
      this.ghostPort = port;

      // Persist runtime config snapshot in writable $ACDE_APP_DATA for observability
      const runtimeCfg = this.buildRuntimeConfig(port);
      fs.writeFileSync(
        path.join(this.dataDir, 'config.dopame.json'),
        JSON.stringify(runtimeCfg, null, 2),
      );

      const childEnv = this.buildChildEnv(port);
      this.pushLog(
        `[dopame-ghost] Launching Ghost 6.81 on 127.0.0.1:${port} (url=${this.publicUrl}, data=${this.dataDir})`,
      );

      const child = Bun.spawn([process.execPath, path.join(this.vendorDir, 'index.js')], {
        cwd: this.vendorDir,
        env: childEnv,
        stdout: 'pipe',
        stderr: 'pipe',
      });
      this.proc = child;

      if (child.stdout) this.pumpStream(child.stdout, 'out');
      if (child.stderr) this.pumpStream(child.stderr, 'err');

      child.exited.then((code) => {
        if (!this.stopping && this.status !== 'stopped') {
          this.status = 'error';
          this.lastError = `Ghost process exited unexpectedly with code ${code}`;
          this.pushLog(`[dopame-ghost] ${this.lastError}`);
        } else {
          this.status = 'stopped';
        }
        if (this.proc === child) {
          this.proc = null;
        }
      });

      // Poll Ghost setup endpoint until HTTP 200
      const deadline = Date.now() + 120_000;
      const probeUrl = `http://127.0.0.1:${port}/ghost/api/admin/authentication/setup/`;
      while (Date.now() < deadline) {
        if (this.stopping) {
          return;
        }
        if (child.exitCode !== null) {
          throw new Error(
            `Ghost exited prematurely (code=${child.exitCode}). Recent logs:\n${this.logs.slice(-20).join('\n')}`,
          );
        }
        try {
          const res = await fetch(probeUrl, {
            signal: AbortSignal.timeout(2000),
          });
          if (res.status === 200) {
            this.bootMs = Date.now() - this.startedAt;
            this.status = 'ready';
            this.pushLog(`[dopame-ghost] Ghost ready in ${this.bootMs}ms`);
            this.resolveReady?.(true);
            this.resolveReady = null;
            return;
          }
        } catch {
          // Ghost still booting/migrating
        }
        await Bun.sleep(250);
      }

      throw new Error('Timed out waiting for Ghost to become ready after 120s');
    } catch (err) {
      this.status = 'error';
      this.lastError = err instanceof Error ? err.message : String(err);
      this.pushLog(`[dopame-ghost] Startup error: ${this.lastError}`);
      this.resolveReady?.(false);
      this.resolveReady = null;
      throw err;
    }
  }

  public async stop(): Promise<void> {
    this.stopping = true;
    const child = this.proc;
    if (!child) {
      this.status = 'stopped';
      return;
    }

    this.status = 'stopping';
    this.pushLog(`[dopame-ghost] Sending SIGTERM to Ghost pid=${child.pid}`);
    try {
      child.kill('SIGTERM');
    } catch {
      // already gone
    }

    const exited = await Promise.race([
      child.exited.then(() => true),
      Bun.sleep(2500).then(() => false),
    ]);

    if (!exited && child.exitCode === null) {
      this.pushLog(`[dopame-ghost] Ghost did not exit within 2500ms; sending SIGKILL`);
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      await child.exited;
    }

    this.proc = null;
    this.status = 'stopped';
  }

  private restartPromise: Promise<{
    previousPid: number | null;
    newPid: number | null;
    restartMs: number;
    health: GhostHealthSnapshot;
  }> | null = null;

  public async restart(): Promise<{
    previousPid: number | null;
    newPid: number | null;
    restartMs: number;
    health: GhostHealthSnapshot;
  }> {
    if (this.restartPromise) {
      return this.restartPromise;
    }
    this.restartPromise = (async () => {
      const t0 = Date.now();
      const previousPid = this.proc?.pid ?? null;
      this.pushLog(`[dopame-ghost] Graceful restart requested (previous pid=${previousPid ?? 'none'})`);
      await this.stop();
      await this.start();
      const restartMs = Date.now() - t0;
      const health = this.getHealthSnapshot();
      this.pushLog(
        `[dopame-ghost] Graceful restart complete in ${restartMs}ms (new pid=${health.pid ?? 'none'})`,
      );
      return {
        previousPid,
        newPid: health.pid,
        restartMs,
        health,
      };
    })();
    try {
      return await this.restartPromise;
    } finally {
      this.restartPromise = null;
    }
  }

  public getHealthSnapshot(): GhostHealthSnapshot {
    const { sqlite, counts } = inspectSqlite(this.dbPath);
    return {
      status: this.status,
      ready: this.isReady(),
      setupComplete: counts.users > 0,
      pid: this.proc?.pid ?? null,
      port: this.ghostPort,
      publicUrl: this.publicUrl,
      dataDir: this.dataDir,
      vendorDir: this.vendorDir,
      bootMs: this.bootMs,
      uptimeMs: Date.now() - this.startedAt,
      lastError: this.lastError,
      sqlite,
      counts,
      images: {
        dir: path.join(this.contentDir, 'images'),
        ...countDirFiles(path.join(this.contentDir, 'images')),
      },
      logs: this.logs.slice(-50),
    };
  }
}
