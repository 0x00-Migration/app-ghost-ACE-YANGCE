#!/usr/bin/env bun
/**
 * Ghost 6.81 Dopame OS — Phase 2 Dual-Pass Real-Browser (CDP 1440x920) E2E Verification.
 *
 * Pass 1 (fresh empty ACDE_APP_DATA):
 *   1. Setup wizard + Admin sign-out + sign-in -> phase2-core1-setup-auth.png
 *   2. Create post + upload real PNG image + publish + verify home & post -> phase2-core2-post-image-home.png
 *   3. Create standalone page (/about-dopame/) + create tag (dopame-migration) + tag post -> phase2-core3-page-tag-archive.png
 *   4. Update site title & accent color (#E11D48) + verify home -> phase2-core4-branding-home.png
 *   5. Add member (no email) + verify members list -> phase2-core5-member-added.png
 *
 * SIGTERM #1 (< 2s, zero leftover processes)
 *
 * Pass 2 (restart reusing exact same ACDE_APP_DATA):
 *   - Verify 100% persistence of all Pass 1 data + disk images + branding + page + tag + member
 *   - Run 2nd-pass regression: publish 2nd post with 2nd uploaded PNG + tag + add 2nd member (2 total)
 *   - SIGTERM #2 (< 2s, zero leftover processes)
 */

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Database as BunDatabase } from 'bun:sqlite';

const require = createRequire(import.meta.url);
const REPO_DIR = path.resolve(import.meta.dir, '..');
const ARTIFACTS_DIR = path.resolve(
  process.env.PHASE2_ARTIFACTS_DIR || path.resolve(REPO_DIR, '..', 'artifacts'),
);
const CHROME_BIN =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

const ADMIN_EMAIL = 'alice@dopame.local';
const ADMIN_PASS = 'K9#mV4!xQ8@pL2$z';
const ADMIN_NAME = 'Alice Publisher';
const INITIAL_SITE_TITLE = 'Dopame Ghost Journal';
const UPDATED_SITE_TITLE = 'Dopame Publishing Hub';
const UPDATED_ACCENT = '#E11D48';

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function createSampleBannerPng(
  outPath: string,
  opts: { title: string; subtitle: string; bg1: string; bg2: string },
): Promise<number> {
  const sharp = require(path.join(REPO_DIR, 'vendor', 'ghost', 'node_modules', 'sharp'));
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${opts.bg1}"/>
        <stop offset="100%" stop-color="${opts.bg2}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="630" fill="url(#g)"/>
    <circle cx="1020" cy="140" r="180" fill="rgba(255,255,255,0.10)"/>
    <circle cx="180" cy="520" r="140" fill="rgba(255,255,255,0.08)"/>
    <rect x="80" y="96" width="220" height="44" rx="22" fill="rgba(255,255,255,0.18)"/>
    <text x="190" y="125" font-family="sans-serif" font-size="22" font-weight="700" fill="#ffffff" text-anchor="middle">DOPAME OS</text>
    <text x="80" y="295" font-family="sans-serif" font-size="64" font-weight="800" fill="#ffffff">${esc(opts.title)}</text>
    <text x="80" y="370" font-family="sans-serif" font-size="32" font-weight="400" fill="rgba(255,255,255,0.88)">${esc(opts.subtitle)}</text>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  fs.writeFileSync(outPath, buf);
  return buf.length;
}

interface NetworkRecord {
  pass: number;
  url: string;
  method: string;
  status?: number;
  failed?: string;
  external?: boolean;
}

interface PassTelemetry {
  pass: number;
  bootMs: number;
  sigtermMs: number;
  sigtermExitCode: number;
  leftoverProcesses: number;
  totalRequests: number;
  http5xx: NetworkRecord[];
  failedRequests: NetworkRecord[];
  externalRequests: NetworkRecord[];
  imageUploads: NetworkRecord[];
  consoleErrors: { phase: string; text: string }[];
  pageErrors: { phase: string; text: string }[];
  backendFatalLines: string[];
}

class CDPBrowser {
  private proc: ReturnType<typeof Bun.spawn> | null = null;
  private ws: WebSocket | null = null;
  private msgId = 0;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
  private reqMap = new Map<string, NetworkRecord>();
  private fileChooserResolve: ((params: any) => void) | null = null;
  private telemetry: PassTelemetry;
  public currentPhase = 'init';

  constructor(
    private cdpPort: number,
    private userDataDir: string,
    telemetry: PassTelemetry,
  ) {
    this.telemetry = telemetry;
  }

  async launch(): Promise<void> {
    fs.mkdirSync(this.userDataDir, { recursive: true });
    this.proc = Bun.spawn(
      [
        CHROME_BIN,
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--window-size=1440,920',
        `--remote-debugging-port=${this.cdpPort}`,
        `--user-data-dir=${this.userDataDir}`,
        'about:blank',
      ],
      { stdout: 'ignore', stderr: 'ignore' },
    );

    let wsUrl = '';
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${this.cdpPort}/json/list`);
        if (res.ok) {
          const targets = (await res.json()) as any[];
          const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (page) {
            wsUrl = page.webSocketDebuggerUrl;
            break;
          }
        }
      } catch {
        // retry
      }
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Failed to connect to headless Chrome CDP');

    const ws = new WebSocket(wsUrl);
    this.ws = ws;
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (e) => reject(e));
    });

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
        else p.resolve(msg.result);
        return;
      }

      if (msg.method === 'Page.javascriptDialogOpening') {
        console.log(`[e2e] Auto-accepting JS dialog (${msg.params?.type}): ${msg.params?.message}`);
        void this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
        return;
      }

      if (msg.method === 'Page.fileChooserOpened') {
        if (this.fileChooserResolve) {
          const r = this.fileChooserResolve;
          this.fileChooserResolve = null;
          r(msg.params);
        }
        return;
      }

      if (msg.method === 'Runtime.exceptionThrown') {
        const ex = msg.params?.exceptionDetails;
        this.telemetry.pageErrors.push({
          phase: this.currentPhase,
          text: ex?.exception?.description || ex?.text || JSON.stringify(ex),
        });
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params?.type === 'error') {
          const text = (msg.params.args || [])
            .map((a: any) => a.value ?? a.description ?? '')
            .join(' ');
          this.telemetry.consoleErrors.push({ phase: this.currentPhase, text });
        }
      } else if (msg.method === 'Network.requestWillBeSent') {
        const reqId = msg.params.requestId;
        const url: string = msg.params.request?.url || '';
        const method: string = msg.params.request?.method || 'GET';
        if (url.startsWith('http://') || url.startsWith('https://')) {
          const host = new URL(url).hostname;
          const external = host !== '127.0.0.1' && host !== 'localhost';
          const rec: NetworkRecord = {
            pass: this.telemetry.pass,
            url,
            method,
            external,
          };
          this.reqMap.set(reqId, rec);
          this.telemetry.totalRequests += 1;
          if (external) {
            this.telemetry.externalRequests.push(rec);
          }
        }
      } else if (msg.method === 'Network.responseReceived') {
        const rec = this.reqMap.get(msg.params.requestId);
        if (rec) {
          rec.status = msg.params.response?.status;
          if (rec.status && rec.status >= 500) {
            this.telemetry.http5xx.push(rec);
          }
          if (rec.url.includes('/ghost/api/admin/images/upload')) {
            this.telemetry.imageUploads.push(rec);
          }
        }
      } else if (msg.method === 'Network.loadingFailed') {
        const rec = this.reqMap.get(msg.params.requestId);
        if (rec) {
          const reason = msg.params.errorText || 'loadingFailed';
          // Ignore intentional aborts on navigation
          if (!msg.params.canceled && reason !== 'net::ERR_ABORTED') {
            rec.failed = reason;
            this.telemetry.failedRequests.push(rec);
          }
        }
      }
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Console.enable');
    await this.send('Network.enable');
    await this.send('DOM.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 920,
      deviceScaleFactor: 2,
      mobile: false,
    });
  }

  send(method: string, params: Record<string, unknown> = {}, timeoutMs = 25_000): Promise<any> {
    if (!this.ws) throw new Error('WebSocket not open');
    return new Promise((resolve, reject) => {
      const id = ++this.msgId;
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout after ${timeoutMs}ms on ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.ws!.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval<T = any>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`,
      );
    }
    return res.result?.value as T;
  }

  async goto(url: string, waitMs = 800): Promise<void> {
    await this.send('Page.navigate', { url });
    await sleep(waitMs);
  }

  async waitFor<T>(fnExpr: string, label: string, timeoutMs = 25_000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const val = await this.eval<T>(fnExpr);
      if (val) return val;
      await sleep(250);
    }
    const debug = await this.eval<string>(
      `JSON.stringify({ href: location.href, title: document.title, text: (document.body?.innerText || '').slice(0, 600) })`,
    );
    throw new Error(`Timed out waiting for [${label}] after ${timeoutMs}ms. Page: ${debug}`);
  }

  async setInputValue(selectorExpr: string, value: string): Promise<void> {
    const ok = await this.eval<boolean>(`(() => {
      const el = ${selectorExpr};
      if (!el) return false;
      el.focus();
      const proto = el.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) {
      throw new Error(`setInputValue failed: element not found for ${selectorExpr}`);
    }
  }

  async clickSelector(selectorExpr: string, label: string): Promise<void> {
    const rect = await this.eval<{ x: number; y: number; ok: boolean }>(
      `(() => {
        const el = ${selectorExpr};
        if (!el) return { ok: false, x: 0, y: 0 };
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        return { ok: r.width > 0 && r.height > 0, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`,
    );
    if (!rect.ok) {
      // fallback DOM click
      const clicked = await this.eval<boolean>(`(() => {
        const el = ${selectorExpr};
        if (!el) return false;
        el.click();
        return true;
      })()`);
      if (!clicked) throw new Error(`clickSelector failed for [${label}]: ${selectorExpr}`);
      return;
    }
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: rect.x,
      y: rect.y,
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: rect.x,
      y: rect.y,
      button: 'left',
      clickCount: 1,
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: rect.x,
      y: rect.y,
      button: 'left',
      clickCount: 1,
    });
  }

  async typeText(text: string): Promise<void> {
    await this.send('Input.insertText', { text });
  }

  async pressKey(key: string, code: string, keyCode: number): Promise<void> {
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
  }

  async uploadViaFileChooser(triggerSelectorExpr: string, filePath: string): Promise<void> {
    await this.send('Page.setInterceptFileChooserDialog', { enabled: true });
    try {
      const chooserPromise = new Promise<any>((resolve, reject) => {
        this.fileChooserResolve = resolve;
        setTimeout(() => {
          if (this.fileChooserResolve) {
            this.fileChooserResolve = null;
            reject(new Error('Timed out waiting for Page.fileChooserOpened'));
          }
        }, 8000);
      });
      await this.clickSelector(triggerSelectorExpr, 'file chooser trigger');
      const evt = await chooserPromise;
      console.log(`[e2e] File chooser opened (backendNodeId=${evt.backendNodeId}, mode=${evt.mode})`);
      if (evt.backendNodeId) {
        await this.send('DOM.setFileInputFiles', {
          backendNodeId: evt.backendNodeId,
          files: [filePath],
        });
      }
    } finally {
      await this.send('Page.setInterceptFileChooserDialog', { enabled: false });
    }
  }

  async uploadFileToInput(cssSelector: string, filePath: string): Promise<void> {
    const evalRes = await this.send('Runtime.evaluate', {
      expression: `document.querySelector(${JSON.stringify(cssSelector)})`,
      returnByValue: false,
    });
    const objectId = evalRes?.result?.objectId;
    if (!objectId) {
      throw new Error(`File input not found for selector: ${cssSelector}`);
    }
    await this.send('DOM.setFileInputFiles', {
      objectId,
      files: [filePath],
    });
    const fileInfo = await this.eval<string>(`(() => {
      const inp = document.querySelector(${JSON.stringify(cssSelector)});
      if (!inp) return 'missing';
      const files = Array.from(inp.files || []).map(f => ({ name: f.name, size: f.size, type: f.type }));
      return JSON.stringify(files);
    })()`);
    console.log(`[e2e] setFileInputFiles(${cssSelector}) -> ${fileInfo}`);
  }

  async screenshot(outPath: string): Promise<number> {
    await sleep(600);
    const shot = await this.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(shot.data, 'base64');
    fs.writeFileSync(outPath, buf);
    return buf.length;
  }

  async close(): Promise<void> {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    if (this.proc) {
      try {
        this.proc.kill('SIGTERM');
        await this.proc.exited;
      } catch {}
      this.proc = null;
    }
  }
}

async function startGateway(port: number, dataDir: string, telemetry: PassTelemetry) {
  const proc = Bun.spawn([process.execPath, path.join(REPO_DIR, 'src', 'server.ts')], {
    cwd: REPO_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      ACDE_APP_DATA: dataDir,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const logs: string[] = [];
  const pump = async (stream: ReadableStream<Uint8Array>, tag: string) => {
    const reader = stream.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const l of lines) {
        logs.push(`[${tag}] ${l}`);
        if (
          l.includes('UnhandledPromiseRejection') ||
          l.includes('uncaughtException') ||
          l.includes('Startup error') ||
          l.includes('exited unexpectedly')
        ) {
          telemetry.backendFatalLines.push(`[${tag}] ${l}`);
        }
      }
    }
  };
  if (proc.stdout) pump(proc.stdout, 'out');
  if (proc.stderr) pump(proc.stderr, 'err');

  let health: any = null;
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Gateway exited prematurely (${proc.exitCode}):\n${logs.join('\n')}`);
    }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/dopame/health`);
      if (res.ok) {
        health = await res.json();
        if (health.ready) break;
      }
    } catch {}
    await sleep(300);
  }
  if (!health?.ready) {
    throw new Error(`Gateway/Ghost did not become ready:\n${JSON.stringify(health, null, 2)}`);
  }
  telemetry.bootMs = health.bootMs;
  return { proc, health, logs };
}

async function stopGatewayAndCheck(
  proc: ReturnType<typeof Bun.spawn>,
  ghostPid: number | null,
  telemetry: PassTelemetry,
) {
  const t0 = Date.now();
  proc.kill('SIGTERM');
  const exitCode = await proc.exited;
  telemetry.sigtermMs = Date.now() - t0;
  telemetry.sigtermExitCode = exitCode;

  // Check for leftover Ghost child process
  await sleep(150);
  let leftovers = 0;
  if (ghostPid) {
    try {
      process.kill(ghostPid, 0);
      leftovers += 1;
    } catch {
      // ESRCH = gone
    }
  }
  telemetry.leftoverProcesses = leftovers;
}

function listImagesOnDisk(dataDir: string): { rel: string; bytes: number }[] {
  const imgRoot = path.join(dataDir, 'content', 'images');
  const out: { rel: string; bytes: number }[] = [];
  if (!fs.existsSync(imgRoot)) return out;
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        out.push({
          rel: path.relative(imgRoot, full),
          bytes: fs.statSync(full).size,
        });
      }
    }
  };
  walk(imgRoot);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

function queryDbCounts(dataDir: string) {
  const dbPath = path.join(dataDir, 'content', 'data', 'ghost.db');
  const db = new BunDatabase(dbPath, { readonly: true, create: false });
  try {
    const q = (sql: string) => (db.prepare(sql).get() as { cnt: number }).cnt;
    const siteTitle = (
      db.prepare("SELECT value FROM settings WHERE key = 'title'").get() as { value: string } | null
    )?.value;
    const accentColor = (
      db.prepare("SELECT value FROM settings WHERE key = 'accent_color'").get() as {
        value: string;
      } | null
    )?.value;
    return {
      dbBytes: fs.statSync(dbPath).size,
      postsPublished: q("SELECT COUNT(*) as cnt FROM posts WHERE type='post' AND status='published'"),
      pagesPublished: q("SELECT COUNT(*) as cnt FROM posts WHERE type='page' AND status='published'"),
      tags: q('SELECT COUNT(*) as cnt FROM tags'),
      members: q('SELECT COUNT(*) as cnt FROM members'),
      users: q('SELECT COUNT(*) as cnt FROM users'),
      siteTitle,
      accentColor,
    };
  } finally {
    db.close(false);
  }
}

async function signInViaUI(browser: CDPBrowser, baseUrl: string) {
  await browser.goto(`${baseUrl}/ghost/#/signin`, 600);
  await browser.waitFor(
    `document.querySelector('input[type="email"], input[name="identification"]') !== null`,
    'signin email input',
  );
  await browser.setInputValue(
    `document.querySelector('input[type="email"], input[name="identification"]')`,
    ADMIN_EMAIL,
  );
  await browser.setInputValue(
    `document.querySelector('input[type="password"], input[name="password"]')`,
    ADMIN_PASS,
  );
  await browser.clickSelector(
    `document.querySelector('button[type="submit"]')`,
    'Sign in submit',
  );
  await browser.waitFor(
    `!location.hash.includes('/signin') && Boolean(document.querySelector('nav, aside, [data-sidebar]'))`,
    'Admin sidebar after sign in',
  );
  await sleep(1000);
}

async function createAndPublishEditorContent(
  browser: CDPBrowser,
  baseUrl: string,
  opts: {
    type: 'post' | 'page';
    title: string;
    body: string;
    slug?: string;
    featureImagePath?: string;
    tagName?: string;
  },
) {
  await browser.goto(`${baseUrl}/ghost/#/editor/${opts.type}`, 800);
  await browser.waitFor(
    `document.querySelector('[data-testid="editor-title-input"]') !== null`,
    `${opts.type} editor title input`,
  );

  // Fill title
  await browser.setInputValue(
    `document.querySelector('[data-testid="editor-title-input"]')`,
    opts.title,
  );
  await sleep(300);

  // Focus Koenig body and insert text
  await browser.clickSelector(
    `document.querySelector('[data-testid="editor-body"] [contenteditable="true"]') || document.querySelector('[contenteditable="true"]')`,
    `${opts.type} Koenig body`,
  );
  await sleep(200);
  await browser.typeText(opts.body);
  await sleep(500);

  // Upload feature image if requested (via real Chrome file chooser click on Dropzone)
  if (opts.featureImagePath) {
    await browser.waitFor(
      `Boolean(document.querySelector('[data-testid="editor-feature-image"] [data-slot="image-upload-dropzone"], [data-testid="editor-feature-image"] [role="button"]'))`,
      'feature image dropzone',
    );
    await browser.uploadViaFileChooser(
      `document.querySelector('[data-testid="editor-feature-image"] [data-slot="image-upload-dropzone"]') || document.querySelector('[data-testid="editor-feature-image"] [role="button"]')`,
      opts.featureImagePath,
    );
    await browser.waitFor(
      `(() => {
        const imgs = Array.from(document.querySelectorAll('img'));
        return imgs.some(img => img.src.includes('/content/images/') && img.complete && img.naturalWidth > 0);
      })()`,
      'uploaded feature image rendered in editor',
      20_000,
    );
    console.log(`[e2e] Feature image uploaded & rendered in editor`);
  }

  // Open settings sidebar if slug or tag needed
  if (opts.slug || opts.tagName) {
    await browser.clickSelector(
      `document.querySelector('[data-testid="settings-menu-toggle"]') || document.querySelector('button[aria-label*="Settings"]')`,
      'Editor settings toggle',
    );
    await browser.waitFor(
      `document.querySelector('[data-testid="post-settings-sidebar"]') !== null`,
      'Post settings sidebar',
    );
    await sleep(300);

    if (opts.slug) {
      await browser.setInputValue(
        `document.querySelector('[data-testid="settings-slug-input"]')`,
        opts.slug,
      );
      await browser.eval(
        `document.querySelector('[data-testid="settings-slug-input"]')?.blur()`,
      );
      await sleep(400);
    }

    if (opts.tagName) {
      await browser.setInputValue(
        `document.querySelector('[data-testid="settings-tags-input"]')`,
        opts.tagName,
      );
      await browser.waitFor(
        `document.querySelectorAll('[data-testid="settings-tags-list"] [role="option"]').length > 0`,
        'Settings tags dropdown options',
        10_000,
      );
      await browser.clickSelector(
        `Array.from(document.querySelectorAll('[data-testid="settings-tags-list"] [role="option"]')).find(o => (o.innerText || '').toLowerCase().includes(${JSON.stringify(opts.tagName.toLowerCase())})) || document.querySelector('[data-testid="settings-tags-list"] [role="option"]')`,
        'Select tag option',
      );
      await browser.waitFor(
        `Array.from(document.querySelectorAll('[data-testid="settings-tags-token"]')).some(t => (t.innerText || '').toLowerCase().includes(${JSON.stringify(opts.tagName.toLowerCase())}))`,
        'Tag token visible',
        10_000,
      );
      await sleep(300);
    }

    // Close settings sidebar
    await browser.clickSelector(
      `document.querySelector('[data-testid="settings-menu-toggle"]') || document.querySelector('button[aria-label*="Settings"]')`,
      'Close settings sidebar',
    );
    await sleep(400);
  }

  // Wait briefly for autosave so Publish button is enabled
  await browser.waitFor(
    `(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /^Publish$/i.test((b.innerText || '').trim()));
      return btn && !btn.disabled;
    })()`,
    `${opts.type} Publish button enabled`,
    15_000,
  );

  // Click Publish
  await browser.clickSelector(
    `Array.from(document.querySelectorAll('button')).find(b => /^Publish$/i.test((b.innerText || '').trim()))`,
    'Publish button',
  );
  await sleep(600);

  // Publish flow step 1: "Continue, final review"
  await browser.waitFor(
    `Boolean(Array.from(document.querySelectorAll('button')).find(b => /continue, final review/i.test(b.innerText || '')))`,
    'Continue, final review button',
  );
  await browser.clickSelector(
    `Array.from(document.querySelectorAll('button')).find(b => /continue, final review/i.test(b.innerText || ''))`,
    'Continue, final review',
  );
  await sleep(600);

  // Publish flow step 2: "Publish post, right now" / "Publish page, right now"
  await browser.waitFor(
    `Boolean(Array.from(document.querySelectorAll('button')).find(b => /publish (post|page), right now/i.test(b.innerText || '')))`,
    'Publish right now button',
  );
  await browser.clickSelector(
    `Array.from(document.querySelectorAll('button')).find(b => /publish (post|page), right now/i.test(b.innerText || ''))`,
    'Publish right now',
  );

  // Wait for publish completion screen
  await browser.waitFor(
    `Boolean(document.querySelector('[data-testid="publish-flow-complete"]')) || /boom|published/i.test(document.body?.innerText || '')`,
    `${opts.type} publish completion`,
    20_000,
  );
  await sleep(500);
  console.log(`[e2e] Published ${opts.type}: "${opts.title}"`);
}

async function addTagToExistingPostViaUI(
  browser: CDPBrowser,
  baseUrl: string,
  postTitle: string,
  tagName: string,
) {
  await browser.goto(`${baseUrl}/ghost/#/posts`, 800);
  await browser.waitFor(
    `document.body.innerText.includes(${JSON.stringify(postTitle)})`,
    'Posts list showing target post',
  );
  // Click the post title link to open editor
  await browser.clickSelector(
    `Array.from(document.querySelectorAll('a, h3, span, div')).find(el => el.children.length === 0 && (el.innerText || '').trim() === ${JSON.stringify(postTitle)})`,
    'Open published post in editor',
  );
  await browser.waitFor(
    `document.querySelector('[data-testid="editor-title-input"]') !== null`,
    'Post editor loaded for tagging',
  );
  await sleep(400);

  // Open settings sidebar
  await browser.clickSelector(
    `document.querySelector('[data-testid="settings-menu-toggle"]') || document.querySelector('button[aria-label*="Settings"]')`,
    'Open post settings sidebar',
  );
  await browser.waitFor(
    `document.querySelector('[data-testid="settings-tags-input"]') !== null`,
    'Settings tags input',
  );
  await browser.setInputValue(
    `document.querySelector('[data-testid="settings-tags-input"]')`,
    tagName,
  );
  await browser.waitFor(
    `document.querySelectorAll('[data-testid="settings-tags-list"] [role="option"]').length > 0`,
    'Settings tags dropdown options',
    10_000,
  );
  await browser.clickSelector(
    `Array.from(document.querySelectorAll('[data-testid="settings-tags-list"] [role="option"]')).find(o => (o.innerText || '').toLowerCase().includes(${JSON.stringify(tagName.toLowerCase())})) || document.querySelector('[data-testid="settings-tags-list"] [role="option"]')`,
    'Select existing tag option',
  );
  await browser.waitFor(
    `Array.from(document.querySelectorAll('[data-testid="settings-tags-token"]')).some(t => (t.innerText || '').toLowerCase().includes(${JSON.stringify(tagName.toLowerCase())}))`,
    'Tag token added to post',
    10_000,
  );
  await sleep(400);

  // Close settings sidebar; Ghost 6.81 auto-saves tag changes or enables Update button
  await browser.clickSelector(
    `document.querySelector('[data-testid="settings-menu-toggle"]') || document.querySelector('button[aria-label*="Settings"]')`,
    'Close post settings sidebar',
  );
  await sleep(600);

  const canClickUpdate = await browser.eval<boolean>(`(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => /^Update$/i.test((b.innerText || '').trim()));
    return Boolean(btn && !btn.disabled);
  })()`);
  if (canClickUpdate) {
    await browser.clickSelector(
      `Array.from(document.querySelectorAll('button')).find(b => /^Update$/i.test((b.innerText || '').trim()))`,
      'Update post button',
    );
    await browser.waitFor(
      `(() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b => /^(Update|Updated)$/i.test((b.innerText || '').trim()));
        return Boolean(btn && btn.disabled) || /updated/i.test(document.body?.innerText || '');
      })()`,
      'Post updated confirmation',
      15_000,
    );
  }
  await sleep(600);
  console.log(`[e2e] Tagged post "${postTitle}" with "${tagName}" (clickedUpdate=${canClickUpdate})`);
}

async function createTagViaUI(
  browser: CDPBrowser,
  baseUrl: string,
  name: string,
  slug: string,
) {
  await browser.goto(`${baseUrl}/ghost/#/tags/new`, 800);
  await browser.waitFor(
    `document.querySelector('[data-testid="tag-detail-form"]') !== null`,
    'New tag form',
  );
  await browser.setInputValue(
    `document.querySelector('#tag-name, input[name="name"], [data-testid="tag-core-data-card"] input')`,
    name,
  );
  await sleep(250);
  // Set slug explicitly
  await browser.setInputValue(
    `document.querySelector('#tag-slug, input[name="slug"], [data-testid="tag-core-data-card"] input[id*="slug"]') || document.querySelectorAll('[data-testid="tag-core-data-card"] input')[2]`,
    slug,
  );
  await sleep(250);
  await browser.clickSelector(
    `Array.from(document.querySelectorAll('button')).find(b => /^Save$/i.test((b.innerText || '').trim()))`,
    'Save tag button',
  );
  await browser.waitFor(
    `!location.hash.endsWith('/tags/new') || /saved/i.test(document.body?.innerText || '')`,
    'Tag saved confirmation',
    15_000,
  );
  await sleep(500);
  console.log(`[e2e] Created tag "${name}" (${slug})`);
}

async function createMemberViaUI(
  browser: CDPBrowser,
  baseUrl: string,
  opts: { name: string; email: string; note: string },
) {
  await browser.goto(`${baseUrl}/ghost/#/members/new`, 800);
  await browser.waitFor(
    `document.querySelector('[data-testid="member-detail"]') !== null && document.querySelectorAll('input').length >= 2`,
    'New member form',
  );
  // Locate Name, Email, Note inputs by label/id/type
  await browser.setInputValue(
    `document.querySelector('#member-name, input[name="name"]') || (() => { const lbl = Array.from(document.querySelectorAll('label')).find(l => /^Name$/i.test(l.innerText.trim())); return lbl ? document.getElementById(lbl.htmlFor) : document.querySelectorAll('main input')[0]; })()`,
    opts.name,
  );
  await browser.setInputValue(
    `document.querySelector('#member-email, input[name="email"], input[type="email"]') || (() => { const lbl = Array.from(document.querySelectorAll('label')).find(l => /^Email$/i.test(l.innerText.trim())); return lbl ? document.getElementById(lbl.htmlFor) : document.querySelectorAll('main input')[1]; })()`,
    opts.email,
  );
  await browser.setInputValue(
    `document.querySelector('#member-note, textarea[name="note"], main textarea')`,
    opts.note,
  );
  await sleep(300);

  await browser.clickSelector(
    `Array.from(document.querySelectorAll('button')).find(b => /^Save$/i.test((b.innerText || '').trim()))`,
    'Save member button',
  );
  await browser.waitFor(
    `!location.hash.endsWith('/members/new')`,
    'Member saved redirect',
    15_000,
  );
  await sleep(500);
  console.log(`[e2e] Created member "${opts.name}" <${opts.email}>`);
}

async function run() {
  const sharedDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-phase2-e2e-'));
  const imgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-phase2-imgs-'));
  const banner1Path = path.join(imgDir, 'dopame-banner-1.png');
  const banner2Path = path.join(imgDir, 'dopame-banner-2.png');

  const b1Size = await createSampleBannerPng(banner1Path, {
    title: 'Ghost 6.81 Live',
    subtitle: 'Local-First Publishing on Dopame OS + bun:sqlite',
    bg1: '#0f172a',
    bg2: '#2563eb',
  });
  const b2Size = await createSampleBannerPng(banner2Path, {
    title: 'Pass 2 Verified',
    subtitle: 'Persistent SQLite & Asset Storage Across Restarts',
    bg1: '#1e1b4b',
    bg2: '#e11d48',
  });
  console.log(`[e2e] Generated sample PNGs: banner1=${b1Size}B, banner2=${b2Size}B`);
  console.log(`[e2e] Shared ACDE_APP_DATA=${sharedDataDir}`);

  const pass1Telemetry: PassTelemetry = {
    pass: 1,
    bootMs: 0,
    sigtermMs: 0,
    sigtermExitCode: -1,
    leftoverProcesses: 0,
    totalRequests: 0,
    http5xx: [],
    failedRequests: [],
    externalRequests: [],
    imageUploads: [],
    consoleErrors: [],
    pageErrors: [],
    backendFatalLines: [],
  };

  const pass2Telemetry: PassTelemetry = {
    pass: 2,
    bootMs: 0,
    sigtermMs: 0,
    sigtermExitCode: -1,
    leftoverProcesses: 0,
    totalRequests: 0,
    http5xx: [],
    failedRequests: [],
    externalRequests: [],
    imageUploads: [],
    consoleErrors: [],
    pageErrors: [],
    backendFatalLines: [],
  };

  const results: Record<string, any> = {
    sharedDataDir,
    pass1: {},
    pass2: {},
    screenshots: {},
  };

  let activeGw: ReturnType<typeof Bun.spawn> | null = null;

  try {
    // =========================================================================
    // PASS 1: Fresh empty ACDE_APP_DATA
    // =========================================================================
    console.log('\n==================== PASS 1 (FRESH DATA DIR) ====================');
    const port1 = await getFreePort();
    const cdpPort1 = await getFreePort();
    const baseUrl1 = `http://127.0.0.1:${port1}`;
    const gw1 = await startGateway(port1, sharedDataDir, pass1Telemetry);
    activeGw = gw1.proc;
    console.log(`[e2e:p1] Gateway ready at ${baseUrl1}, Ghost boot=${gw1.health.bootMs}ms`);

    const browser1 = new CDPBrowser(
      cdpPort1,
      path.join(imgDir, 'chrome-pass1'),
      pass1Telemetry,
    );

    try {
      await browser1.launch();

      // --- CORE 1: Setup + Sign out + Sign in ---
      browser1.currentPhase = 'pass1-core1-setup';
      await browser1.goto(`${baseUrl1}/ghost/#/setup`, 800);
      await browser1.waitFor(`document.querySelectorAll('input').length >= 4`, 'setup inputs');
      await browser1.setInputValue(`document.querySelectorAll('input')[0]`, INITIAL_SITE_TITLE);
      await browser1.setInputValue(`document.querySelectorAll('input')[1]`, ADMIN_NAME);
      await browser1.setInputValue(`document.querySelectorAll('input')[2]`, ADMIN_EMAIL);
      await browser1.setInputValue(`document.querySelectorAll('input')[3]`, ADMIN_PASS);
      await browser1.clickSelector(
        `document.querySelector('button[type="submit"]') || document.querySelector('button')`,
        'Create account submit',
      );
      await browser1.waitFor(
        `!location.hash.includes('/setup') || location.hash.includes('/setup/onboarding')`,
        'Redirect after setup',
        25_000,
      );
      await browser1.waitFor(
        `Boolean(document.querySelector('nav, aside, [data-sidebar]'))`,
        'Admin sidebar rendered after setup',
      );
      await sleep(1000);

      // Sign out via UI (user profile menu -> Sign out)
      browser1.currentPhase = 'pass1-core1-signout';
      await browser1.clickSelector(
        `Array.from(document.querySelectorAll('button')).find(b => (b.innerText || '').includes(${JSON.stringify(ADMIN_EMAIL)}))`,
        'User profile menu button',
      );
      await sleep(400);
      await browser1.clickSelector(
        `Array.from(document.querySelectorAll('[role="menuitem"], a, button')).find(el => /sign out/i.test((el.innerText || '').trim()))`,
        'Sign out menu item',
      );
      await browser1.waitFor(
        `location.hash.includes('/signin') && document.querySelector('input[type="password"]') !== null`,
        'Redirected to /signin after sign out',
        15_000,
      );
      console.log('[e2e:p1] Signed out cleanly via UI');

      // Sign back in via UI
      browser1.currentPhase = 'pass1-core1-signin';
      await signInViaUI(browser1, baseUrl1);
      // Navigate to Analytics/Dashboard so screenshot shows clean Admin dashboard
      await browser1.goto(`${baseUrl1}/ghost/#/analytics`, 1200);
      await browser1.waitFor(
        `Boolean(document.querySelector('nav, aside, [data-sidebar]')) && document.body.innerText.includes(${JSON.stringify(INITIAL_SITE_TITLE)})`,
        'Admin dashboard after re-login',
      );
      await sleep(800);
      const shot1Path = path.join(ARTIFACTS_DIR, 'phase2-core1-setup-auth.png');
      results.screenshots.core1 = {
        path: shot1Path,
        bytes: await browser1.screenshot(shot1Path),
      };
      console.log(`[e2e:p1] Core 1 PASS -> ${shot1Path}`);

      // --- CORE 2: Create Post + Upload Real Image + Publish + View Home & Post ---
      browser1.currentPhase = 'pass1-core2-post';
      const post1Title = 'Ghost 6.81 在 Dopame OS 的首次发布测试';
      await createAndPublishEditorContent(browser1, baseUrl1, {
        type: 'post',
        title: post1Title,
        body: '这是一篇在 Dopame OS 本地化 Ghost 6.81 环境中通过 Koenig 编辑器撰写、上传真实本地 PNG 配图并直接发布的测试文章。Powered by Bun 1.4.5 and bun:sqlite.',
        featureImagePath: banner1Path,
      });

      const imagesAfterCore2 = listImagesOnDisk(sharedDataDir);
      console.log('[e2e:p1] Images on disk after Core 2:', imagesAfterCore2);
      if (imagesAfterCore2.length === 0) {
        throw new Error('Expected uploaded PNG file in $ACDE_APP_DATA/content/images/');
      }
      const upload201 = pass1Telemetry.imageUploads.some((r) => r.status === 201);
      if (!upload201) {
        throw new Error(
          `Expected POST /ghost/api/admin/images/upload/ to return 201, got: ${JSON.stringify(pass1Telemetry.imageUploads)}`,
        );
      }

      // Open public homepage /
      await browser1.goto(`${baseUrl1}/`, 1200);
      await browser1.waitFor(
        `document.body.innerText.includes(${JSON.stringify(post1Title)})`,
        'Homepage displays published post title',
      );
      const homeImgs = await browser1.eval<{ src: string; complete: boolean; naturalWidth: number }[]>(
        `Array.from(document.querySelectorAll('img')).map(i => ({ src: i.src, complete: i.complete, naturalWidth: i.naturalWidth }))`,
      );
      const uploadedHomeImg = homeImgs.find(
        (i) => i.src.includes('/content/images/') && i.complete && i.naturalWidth > 0,
      );
      if (!uploadedHomeImg) {
        throw new Error(`Uploaded image not loaded on homepage: ${JSON.stringify(homeImgs)}`);
      }
      const shot2Path = path.join(ARTIFACTS_DIR, 'phase2-core2-post-image-home.png');
      results.screenshots.core2 = {
        path: shot2Path,
        bytes: await browser1.screenshot(shot2Path),
      };

      // Also visit post detail page and verify body + image loaded
      const post1Href = await browser1.eval<string>(`(() => {
        const links = Array.from(document.querySelectorAll('a'));
        const hit = links.find(a => (a.innerText || '').includes(${JSON.stringify(post1Title)}));
        return hit ? hit.href : '';
      })()`);
      if (!post1Href) throw new Error('Could not find link to published post on homepage');
      await browser1.goto(post1Href, 1000);
      const postPageCheck = await browser1.eval<{
        hasTitle: boolean;
        hasBody: boolean;
        imgLoaded: boolean;
      }>(`({
        hasTitle: document.body.innerText.includes(${JSON.stringify(post1Title)}),
        hasBody: document.body.innerText.includes('Koenig 编辑器'),
        imgLoaded: Array.from(document.querySelectorAll('img')).some(i => i.src.includes('/content/images/') && i.complete && i.naturalWidth > 0)
      })`);
      if (!postPageCheck.hasTitle || !postPageCheck.hasBody || !postPageCheck.imgLoaded) {
        throw new Error(`Post detail check failed: ${JSON.stringify(postPageCheck)}`);
      }
      results.pass1.core2 = { post1Href, postPageCheck, uploadedHomeImg, imagesAfterCore2 };
      console.log(`[e2e:p1] Core 2 PASS -> ${shot2Path}`);

      // --- CORE 3: Create Standalone Page + Create Tag + Tag Post + Verify Archive ---
      browser1.currentPhase = 'pass1-core3-page-tag';
      await createAndPublishEditorContent(browser1, baseUrl1, {
        type: 'page',
        title: '关于本站',
        body: 'Dopame OS 本地化 Ghost 6.81 出版站点独立关于页面（slug: about-dopame）。',
        slug: 'about-dopame',
      });

      // Verify /about-dopame/ returns 200 and renders properly
      const aboutRes = await fetch(`${baseUrl1}/about-dopame/`);
      if (aboutRes.status !== 200) {
        throw new Error(`Expected /about-dopame/ HTTP 200, got ${aboutRes.status}`);
      }
      await browser1.goto(`${baseUrl1}/about-dopame/`, 900);
      const aboutCheck = await browser1.eval<{ hasTitle: boolean; hasBody: boolean }>(`({
        hasTitle: document.body.innerText.includes('关于本站'),
        hasBody: document.body.innerText.includes('about-dopame')
      })`);
      if (!aboutCheck.hasTitle || !aboutCheck.hasBody) {
        throw new Error(`Standalone page /about-dopame/ check failed: ${JSON.stringify(aboutCheck)}`);
      }
      console.log('[e2e:p1] Verified standalone page /about-dopame/ HTTP 200');

      // Create tag Dopame Migration (dopame-migration)
      await createTagViaUI(browser1, baseUrl1, 'Dopame Migration', 'dopame-migration');

      // Tag the published post via editor UI
      await addTagToExistingPostViaUI(browser1, baseUrl1, post1Title, 'Dopame Migration');

      // Visit /tag/dopame-migration/
      await browser1.goto(`${baseUrl1}/tag/dopame-migration/`, 1200);
      const tagArchiveCheck = await browser1.eval<{
        hasTagName: boolean;
        hasPost: boolean;
        imgLoaded: boolean;
      }>(`({
        hasTagName: document.body.innerText.includes('Dopame Migration'),
        hasPost: document.body.innerText.includes(${JSON.stringify(post1Title)}),
        imgLoaded: Array.from(document.querySelectorAll('img')).some(i => i.src.includes('/content/images/') && i.complete && i.naturalWidth > 0)
      })`);
      if (!tagArchiveCheck.hasTagName || !tagArchiveCheck.hasPost || !tagArchiveCheck.imgLoaded) {
        throw new Error(`Tag archive check failed: ${JSON.stringify(tagArchiveCheck)}`);
      }
      const shot3Path = path.join(ARTIFACTS_DIR, 'phase2-core3-page-tag-archive.png');
      results.screenshots.core3 = {
        path: shot3Path,
        bytes: await browser1.screenshot(shot3Path),
      };
      results.pass1.core3 = { aboutStatus: aboutRes.status, aboutCheck, tagArchiveCheck };
      console.log(`[e2e:p1] Core 3 PASS -> ${shot3Path}`);

      // --- CORE 4: Update Site Title & Accent Color + Verify Home ---
      browser1.currentPhase = 'pass1-core4-branding';
      await browser1.goto(`${baseUrl1}/ghost/#/settings/general`, 1000);
      await browser1.waitFor(
        `document.body.innerText.includes('Title & description')`,
        'General settings loaded',
      );
      // Click Edit button inside Title & description section directly (avoid sticky-header mouse hit overlap)
      await browser1.waitFor(
        `Boolean(Array.from(document.querySelectorAll('button')).find(b => /^Edit$/i.test((b.innerText || '').trim())))`,
        'Title & description Edit button visible',
      );
      await browser1.eval(`(() => {
        const scope = document.querySelector('[data-testid="title-and-description"]') || document;
        const btn = Array.from(scope.querySelectorAll('button')).find(b => /^Edit$/i.test((b.innerText || '').trim()));
        if (btn) btn.click();
      })()`);
      await browser1.waitFor(`document.querySelector('#site-title') !== null`, '#site-title input');
      await browser1.setInputValue(`document.querySelector('#site-title')`, UPDATED_SITE_TITLE);
      await sleep(250);
      await browser1.clickSelector(
        `(() => {
          const input = document.querySelector('#site-title');
          const sec = input?.closest('[data-testid="title-and-description"], section, div.rounded-lg, div.border');
          const scope = sec || document;
          return Array.from(scope.querySelectorAll('button')).find(b => /^Save$/i.test(b.innerText.trim()));
        })()`,
        'Save site title button',
      );
      await browser1.waitFor(
        `document.querySelector('#site-title') === null`,
        'Title & description edit closed after save',
        12_000,
      );
      await sleep(400);

      // Update Accent Color in Design modal (open ColorPicker popover -> fill Hex color -> Save)
      await browser1.goto(`${baseUrl1}/ghost/#/settings/design/edit`, 1200);
      await browser1.waitFor(
        `document.querySelector('[data-testid="accent-color-picker"]') !== null`,
        'Accent color picker in Design modal',
      );
      await browser1.clickSelector(
        `document.querySelector('[data-testid="accent-color-picker"] button[aria-label="Pick color"]') || document.querySelector('[data-testid="accent-color-picker"] button') || document.querySelector('[data-testid="accent-color-picker"]')`,
        'Open accent color picker popover',
      );
      await browser1.waitFor(
        `document.querySelector('input[aria-label="Hex color"]') !== null`,
        'Hex color input inside popover',
        10_000,
      );
      await browser1.setInputValue(
        `document.querySelector('input[aria-label="Hex color"]')`,
        UPDATED_ACCENT,
      );
      await browser1.pressKey('Enter', 'Enter', 13);
      await sleep(600);
      await browser1.pressKey('Escape', 'Escape', 27);
      await sleep(500);
      await browser1.waitFor(
        `Boolean(Array.from(document.querySelectorAll('[role="dialog"] button, button')).find(b => /^Save$/i.test((b.innerText || '').trim()) && !b.disabled))`,
        'Design Save button enabled',
        10_000,
      );
      await browser1.eval(`(() => {
        const btn = Array.from(document.querySelectorAll('[role="dialog"] button, button')).find(b => /^Save$/i.test((b.innerText || '').trim()) && !b.disabled);
        if (btn) btn.click();
      })()`);
      await browser1.waitFor(
        `Boolean(Array.from(document.querySelectorAll('[role="dialog"] button, button')).find(b => /^Saved$/i.test((b.innerText || '').trim()))) || !location.hash.includes('/design/edit')`,
        'Design Saved confirmation',
        12_000,
      ).catch(() => {});
      await sleep(1000);

      // Verify updated title & --ghost-accent-color on public home /
      await browser1.goto(`${baseUrl1}/`, 1200);
      const brandCheck = await browser1.eval<{
        docTitle: string;
        bodyHasTitle: boolean;
        accentVar: string;
      }>(`({
        docTitle: document.title,
        bodyHasTitle: document.body.innerText.includes(${JSON.stringify(UPDATED_SITE_TITLE)}),
        accentVar: getComputedStyle(document.documentElement).getPropertyValue('--ghost-accent-color').trim()
      })`);
      console.log('[e2e:p1] Homepage branding check:', brandCheck);
      if (
        !brandCheck.docTitle.includes(UPDATED_SITE_TITLE) ||
        !brandCheck.bodyHasTitle ||
        brandCheck.accentVar.toLowerCase() !== UPDATED_ACCENT.toLowerCase()
      ) {
        throw new Error(`Branding check failed: ${JSON.stringify(brandCheck)}`);
      }
      const shot4Path = path.join(ARTIFACTS_DIR, 'phase2-core4-branding-home.png');
      results.screenshots.core4 = {
        path: shot4Path,
        bytes: await browser1.screenshot(shot4Path),
      };
      results.pass1.core4 = brandCheck;
      console.log(`[e2e:p1] Core 4 PASS -> ${shot4Path}`);

      // --- CORE 5: Add Member (No Email) + Verify Members List ---
      browser1.currentPhase = 'pass1-core5-member';
      await createMemberViaUI(browser1, baseUrl1, {
        name: 'Lin Reader',
        email: 'lin.reader@dopame.local',
        note: 'Dopame OS Phase 2 member verification (no outbound SMTP)',
      });
      await browser1.goto(`${baseUrl1}/ghost/#/members`, 1000);
      await browser1.waitFor(
        `document.body.innerText.includes('Lin Reader') && document.body.innerText.includes('lin.reader@dopame.local')`,
        'Members list displays Lin Reader',
      );
      await sleep(600);
      const shot5Path = path.join(ARTIFACTS_DIR, 'phase2-core5-member-added.png');
      results.screenshots.core5 = {
        path: shot5Path,
        bytes: await browser1.screenshot(shot5Path),
      };
      results.pass1.db = queryDbCounts(sharedDataDir);
      results.pass1.images = listImagesOnDisk(sharedDataDir);
      console.log(`[e2e:p1] Core 5 PASS -> ${shot5Path}`);
    } catch (err) {
      const domDiag = await browser1
        .eval<string>(
          `JSON.stringify({
            imgs: Array.from(document.querySelectorAll('img')).map(i => ({ src: i.src, complete: i.complete, w: i.naturalWidth })),
            featHtml: document.querySelector('[data-testid="editor-feature-image"]')?.outerHTML?.slice(0, 800) || null,
            toasts: Array.from(document.querySelectorAll('[data-sonner-toast], [role="alert"]')).map(e => e.innerText),
          })`,
        )
        .catch(() => 'eval failed');
      console.error('[e2e:p1:diag]', JSON.stringify({
        domDiag,
        imageUploads: pass1Telemetry.imageUploads,
        http5xx: pass1Telemetry.http5xx,
        failedRequests: pass1Telemetry.failedRequests,
        consoleErrors: pass1Telemetry.consoleErrors.slice(-10),
        pageErrors: pass1Telemetry.pageErrors.slice(-5),
        gwLogsTail: gw1.logs.slice(-20),
      }, null, 2));
      throw err;
    } finally {
      await browser1.close();
    }

    // SIGTERM #1
    await stopGatewayAndCheck(gw1.proc, gw1.health.pid, pass1Telemetry);
    activeGw = null;
    console.log(
      `[e2e:p1] SIGTERM #1 completed in ${pass1Telemetry.sigtermMs}ms (exitCode=${pass1Telemetry.sigtermExitCode}, leftovers=${pass1Telemetry.leftoverProcesses})`,
    );

    // =========================================================================
    // PASS 2: Restart reusing EXACT SAME ACDE_APP_DATA + Persistence + 2nd Regression
    // =========================================================================
    console.log('\n==================== PASS 2 (RESTART + PERSISTENCE + REGRESSION) ====================');
    const port2 = await getFreePort();
    const cdpPort2 = await getFreePort();
    const baseUrl2 = `http://127.0.0.1:${port2}`;
    const gw2 = await startGateway(port2, sharedDataDir, pass2Telemetry);
    activeGw = gw2.proc;
    console.log(`[e2e:p2] Restarted gateway at ${baseUrl2}, Ghost boot=${gw2.health.bootMs}ms`);

    // Verify setup is already completed (status: true)
    const setupCheck2 = await (
      await fetch(`${baseUrl2}/ghost/api/admin/authentication/setup/`)
    ).json();
    if (setupCheck2?.setup?.[0]?.status !== true) {
      throw new Error(`Pass 2 expected setup status=true, got ${JSON.stringify(setupCheck2)}`);
    }

    const browser2 = new CDPBrowser(
      cdpPort2,
      path.join(imgDir, 'chrome-pass2'),
      pass2Telemetry,
    );

    try {
      await browser2.launch();
      browser2.currentPhase = 'pass2-persistence-public';

      // Verify Pass 1 persistence on public site BEFORE logging in
      await browser2.goto(`${baseUrl2}/`, 1000);
      const persistHome = await browser2.eval<{
        title: string;
        accent: string;
        hasPost1: boolean;
        imgLoaded: boolean;
      }>(`({
        title: document.title,
        accent: getComputedStyle(document.documentElement).getPropertyValue('--ghost-accent-color').trim(),
        hasPost1: document.body.innerText.includes('Ghost 6.81 在 Dopame OS 的首次发布测试'),
        imgLoaded: Array.from(document.querySelectorAll('img')).some(i => i.src.includes('/content/images/') && i.complete && i.naturalWidth > 0)
      })`);
      if (
        !persistHome.title.includes(UPDATED_SITE_TITLE) ||
        persistHome.accent.toLowerCase() !== UPDATED_ACCENT.toLowerCase() ||
        !persistHome.hasPost1 ||
        !persistHome.imgLoaded
      ) {
        throw new Error(`Pass 2 home persistence failed: ${JSON.stringify(persistHome)}`);
      }

      // Verify /about-dopame/ persisted
      await browser2.goto(`${baseUrl2}/about-dopame/`, 800);
      const persistAbout = await browser2.eval<boolean>(
        `document.body.innerText.includes('关于本站') && document.body.innerText.includes('about-dopame')`,
      );
      if (!persistAbout) throw new Error('Pass 2 standalone page /about-dopame/ did not persist');

      // Verify /tag/dopame-migration/ persisted
      await browser2.goto(`${baseUrl2}/tag/dopame-migration/`, 800);
      const persistTag = await browser2.eval<boolean>(
        `document.body.innerText.includes('Dopame Migration') && document.body.innerText.includes('Ghost 6.81 在 Dopame OS 的首次发布测试')`,
      );
      if (!persistTag) throw new Error('Pass 2 tag archive did not persist');

      // Sign in with Pass 1 admin credentials
      browser2.currentPhase = 'pass2-signin-member-persist';
      await signInViaUI(browser2, baseUrl2);

      // Verify Lin Reader persisted in Members list
      await browser2.goto(`${baseUrl2}/ghost/#/members`, 1000);
      await browser2.waitFor(
        `document.body.innerText.includes('Lin Reader') && document.body.innerText.includes('lin.reader@dopame.local')`,
        'Pass 2 persisted member Lin Reader',
      );
      console.log('[e2e:p2] 100% Pass 1 persistence verified!');

      // --- Pass 2 Regression: 2nd post with 2nd uploaded image + tag + 2nd member ---
      browser2.currentPhase = 'pass2-regression-post2';
      const post2Title = 'Pass 2 持久化与连续发布验证';
      await createAndPublishEditorContent(browser2, baseUrl2, {
        type: 'post',
        title: post2Title,
        body: '重启复用同一 ACDE_APP_DATA 后发布的第二篇测试文章，验证连续上传图片、打标签与 SQLite 稳定性。',
        featureImagePath: banner2Path,
        tagName: 'Dopame Migration',
      });

      // Verify both posts appear on / and /tag/dopame-migration/ with loaded images
      await browser2.goto(`${baseUrl2}/tag/dopame-migration/`, 1000);
      const archive2 = await browser2.eval<{
        hasPost1: boolean;
        hasPost2: boolean;
        loadedImgs: number;
      }>(`({
        hasPost1: document.body.innerText.includes('Ghost 6.81 在 Dopame OS 的首次发布测试'),
        hasPost2: document.body.innerText.includes(${JSON.stringify(post2Title)}),
        loadedImgs: Array.from(document.querySelectorAll('img')).filter(i => i.src.includes('/content/images/') && i.complete && i.naturalWidth > 0).length
      })`);
      if (!archive2.hasPost1 || !archive2.hasPost2 || archive2.loadedImgs < 2) {
        throw new Error(`Pass 2 tag archive regression failed: ${JSON.stringify(archive2)}`);
      }

      // Add 2nd member Chen Subscriber
      browser2.currentPhase = 'pass2-regression-member2';
      await createMemberViaUI(browser2, baseUrl2, {
        name: 'Chen Subscriber',
        email: 'chen.subscriber@dopame.local',
        note: 'Second member added during Pass 2 regression',
      });

      await browser2.goto(`${baseUrl2}/ghost/#/members`, 1000);
      await browser2.waitFor(
        `document.body.innerText.includes('Lin Reader') && document.body.innerText.includes('Chen Subscriber')`,
        'Pass 2 Members list displays both members',
      );

      results.pass2 = {
        setupStatus: setupCheck2.setup[0].status,
        persistHome,
        persistAbout,
        persistTag,
        archive2,
        db: queryDbCounts(sharedDataDir),
        images: listImagesOnDisk(sharedDataDir),
      };
      console.log('[e2e:p2] Pass 2 regression PASSED!');
    } finally {
      await browser2.close();
    }

    // SIGTERM #2
    await stopGatewayAndCheck(gw2.proc, gw2.health.pid, pass2Telemetry);
    activeGw = null;
    console.log(
      `[e2e:p2] SIGTERM #2 completed in ${pass2Telemetry.sigtermMs}ms (exitCode=${pass2Telemetry.sigtermExitCode}, leftovers=${pass2Telemetry.leftoverProcesses})`,
    );

    results.telemetry = { pass1: pass1Telemetry, pass2: pass2Telemetry };
    const telemetryPath = path.join(ARTIFACTS_DIR, 'phase2-e2e-telemetry.json');
    fs.writeFileSync(telemetryPath, JSON.stringify(results, null, 2));

    console.log('\n==================== PHASE 2 E2E SUMMARY ====================');
    console.log(
      JSON.stringify(
        {
          pass1: {
            bootMs: pass1Telemetry.bootMs,
            sigtermMs: pass1Telemetry.sigtermMs,
            totalRequests: pass1Telemetry.totalRequests,
            http5xx: pass1Telemetry.http5xx.length,
            failedRequests: pass1Telemetry.failedRequests.length,
            externalRequests: pass1Telemetry.externalRequests,
            imageUploads: pass1Telemetry.imageUploads.map((r) => r.status),
            consoleErrors: pass1Telemetry.consoleErrors,
            pageErrors: pass1Telemetry.pageErrors,
            backendFatalLines: pass1Telemetry.backendFatalLines,
          },
          pass2: {
            bootMs: pass2Telemetry.bootMs,
            sigtermMs: pass2Telemetry.sigtermMs,
            totalRequests: pass2Telemetry.totalRequests,
            http5xx: pass2Telemetry.http5xx.length,
            failedRequests: pass2Telemetry.failedRequests.length,
            externalRequests: pass2Telemetry.externalRequests,
            imageUploads: pass2Telemetry.imageUploads.map((r) => r.status),
            consoleErrors: pass2Telemetry.consoleErrors,
            pageErrors: pass2Telemetry.pageErrors,
            backendFatalLines: pass2Telemetry.backendFatalLines,
          },
          dbFinal: results.pass2.db,
          imagesFinal: results.pass2.images,
          screenshots: results.screenshots,
        },
        null,
        2,
      ),
    );

    // Zero-tolerance assertions
    const issues: string[] = [];
    for (const t of [pass1Telemetry, pass2Telemetry]) {
      if (t.http5xx.length > 0) issues.push(`Pass ${t.pass} had ${t.http5xx.length} HTTP 5xx`);
      if (t.failedRequests.length > 0)
        issues.push(`Pass ${t.pass} had ${t.failedRequests.length} failed requests`);
      if (t.externalRequests.length > 0)
        issues.push(
          `Pass ${t.pass} made ${t.externalRequests.length} external requests: ${t.externalRequests.map((r) => r.url).join(', ')}`,
        );
      if (t.pageErrors.length > 0)
        issues.push(`Pass ${t.pass} had ${t.pageErrors.length} pageErrors`);
      if (t.consoleErrors.length > 0)
        issues.push(`Pass ${t.pass} had ${t.consoleErrors.length} consoleErrors`);
      if (t.backendFatalLines.length > 0)
        issues.push(`Pass ${t.pass} had ${t.backendFatalLines.length} backend fatal errors`);
      if (t.sigtermMs >= 2000) issues.push(`Pass ${t.pass} SIGTERM took ${t.sigtermMs}ms`);
      if (t.leftoverProcesses > 0) issues.push(`Pass ${t.pass} left ${t.leftoverProcesses} processes`);
    }

    if (issues.length > 0) {
      console.error('\n[PHASE2_ASSERTION_ISSUES]', issues);
      process.exitCode = 1;
    } else {
      console.log('\n[PHASE2_ALL_GREEN] Zero-tolerance dual-pass E2E passed 100%!');
    }
  } finally {
    if (activeGw && activeGw.exitCode === null) {
      try {
        activeGw.kill('SIGTERM');
        await activeGw.exited;
      } catch {}
    }
    fs.rmSync(sharedDataDir, { recursive: true, force: true });
    fs.rmSync(imgDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('[PHASE2_E2E_FAILED]', err);
  process.exit(1);
});
