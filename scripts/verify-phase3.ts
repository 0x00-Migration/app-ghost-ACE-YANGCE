import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dir, '..');
const ARTIFACTS_DIR = path.resolve(REPO_ROOT, '..', 'artifacts');
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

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

class CDPClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private listeners = new Map<string, Array<(params: any) => void>>();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) {
            entry.reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          } else {
            entry.resolve(msg.result);
          }
        }
      } else if (msg.method) {
        const list = this.listeners.get(msg.method);
        if (list) {
          for (const fn of list) fn(msg.params);
        }
      }
    };
  }

  static async connect(wsUrl: string): Promise<CDPClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      ws.onopen = () => resolve(new CDPClient(ws));
      ws.onerror = (e) => reject(new Error(`CDP connect error: ${String(e)}`));
    });
  }

  on(method: string, fn: (params: any) => void): void {
    const list = this.listeners.get(method) || [];
    list.push(fn);
    this.listeners.set(method, list);
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval<T = any>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Page eval error: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ''}`,
      );
    }
    return res.result?.value as T;
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function waitForCondition(
  cdp: CDPClient,
  expr: string,
  timeoutMs = 20_000,
  label = 'condition',
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await cdp.eval<boolean>(`Boolean(${expr})`).catch(() => false);
    if (ok) return;
    await Bun.sleep(200);
  }
  const debug = await cdp.eval<string>(
    `JSON.stringify({ href: location.href, brandingResult: document.getElementById('branding-result')?.innerText, publishResult: document.getElementById('publish-result')?.innerText, importResult: document.getElementById('import-result')?.innerText, restartResult: document.getElementById('restart-result')?.innerText })`,
  ).catch(() => '{}');
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms (debug=${debug})`);
}

async function captureScreenshot(cdp: CDPClient, filename: string): Promise<string> {
  const outPath = path.join(ARTIFACTS_DIR, filename);
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
  });
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  console.log(`[phase3-e2e] Saved screenshot: ${outPath}`);
  return outPath;
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'checkbox',
  'switch',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'listbox',
  'slider',
  'spinbutton',
  'radio',
]);

async function auditAXTree(cdp: CDPClient, routeLabel: string) {
  // Allow MutationObserver & SPA animations to settle
  await Bun.sleep(1000);
  const tree = await cdp.send('Accessibility.getFullAXTree');
  const nodes: any[] = tree.nodes || [];
  let interactiveTotal = 0;
  const unnamed: Array<{ role: string; nodeId: string; backendDOMNodeId?: number }> = [];

  for (const node of nodes) {
    if (node.ignored) continue;
    const role = String(node.role?.value || '').toLowerCase();
    if (!INTERACTIVE_ROLES.has(role)) continue;
    interactiveTotal += 1;
    const nameVal = String(node.name?.value || '').trim();
    if (!nameVal) {
      unnamed.push({
        role,
        nodeId: node.nodeId,
        backendDOMNodeId: node.backendDOMNodeId,
      });
    }
  }

  let unnamedDetails: any[] = [];
  if (unnamed.length > 0) {
    for (const item of unnamed.slice(0, 10)) {
      let html = '';
      if (item.backendDOMNodeId) {
        try {
          const desc = await cdp.send('DOM.getOuterHTML', {
            backendNodeId: item.backendDOMNodeId,
          });
          html = String(desc.outerHTML || '').slice(0, 220);
        } catch {
          // ignore
        }
      }
      unnamedDetails.push({ ...item, html });
    }
  }

  console.log(
    `[AXTree] ${routeLabel}: totalNodes=${nodes.length}, interactive=${interactiveTotal}, unnamed=${unnamed.length}`,
  );
  if (unnamedDetails.length > 0) {
    console.error(`[AXTree] Unnamed controls on ${routeLabel}:`, JSON.stringify(unnamedDetails, null, 2));
  }

  return {
    route: routeLabel,
    totalNodes: nodes.length,
    interactiveTotal,
    unnamedCount: unnamed.length,
    unnamedDetails,
  };
}

async function main() {
  const gatewayPort = await getFreePort();
  const chromeDebugPort = await getFreePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-phase3-e2e-'));
  const chromeProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-phase3-chrome-'));
  const baseUrl = `http://127.0.0.1:${gatewayPort}`;

  console.log(`[phase3-e2e] Starting gateway on ${baseUrl}, dataDir=${dataDir}`);

  const serverProc = Bun.spawn([process.execPath, path.join(REPO_ROOT, 'src', 'server.ts')], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(gatewayPort),
      ACDE_APP_DATA: dataDir,
      GHOST_PUBLIC_URL: baseUrl,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  let chromeProc: ReturnType<typeof Bun.spawn> | null = null;
  let cdp: CDPClient | null = null;

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const http5xx: Array<{ url: string; status: number }> = [];
  const externalRequests: string[] = [];
  const failedRequests: Array<{ url: string; reason: string }> = [];

  try {
    // Wait for Ghost ready
    const deadline = Date.now() + 90_000;
    let health: any = null;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${baseUrl}/api/dopame/health`);
        if (res.ok) {
          health = await res.json();
          if (health.ready) break;
        }
      } catch {
        // waiting
      }
      await Bun.sleep(300);
    }
    assert(health?.ready, 'Ghost failed to become ready within 90s');
    assert(health.setupComplete === false, 'Expected setupComplete=false before setup');
    assert(health.sqlite.tables === 118, `Expected 118 tables, got ${health.sqlite.tables}`);
    assert(health.sqlite.migrations === 419, `Expected 419 migrations, got ${health.sqlite.migrations}`);

    // Verify pre-setup write guard returns 409 SETUP_REQUIRED
    const preSetupRes = await fetch(`${baseUrl}/api/dopame/studio/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Blocked', content: 'Blocked' }),
    });
    assert(preSetupRes.status === 409, `Expected 409 before setup, got ${preSetupRes.status}`);
    const preSetupBody = (await preSetupRes.json()) as any;
    assert(preSetupBody?.error?.code === 'SETUP_REQUIRED', 'Expected SETUP_REQUIRED error code');
    console.log('[phase3-e2e] Pre-setup health & 409 SETUP_REQUIRED guard verified');

    // Launch real headless Chrome
    chromeProc = Bun.spawn(
      [
        CHROME_PATH,
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        `--remote-debugging-port=${chromeDebugPort}`,
        `--user-data-dir=${chromeProfileDir}`,
        '--window-size=1440,920',
        'about:blank',
      ],
      { stdout: 'pipe', stderr: 'pipe' },
    );

    let targetWsUrl = '';
    const chromeDeadline = Date.now() + 20_000;
    while (Date.now() < chromeDeadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${chromeDebugPort}/json/list`);
        if (res.ok) {
          const targets = (await res.json()) as any[];
          const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (pageTarget) {
            targetWsUrl = pageTarget.webSocketDebuggerUrl;
            break;
          }
        }
      } catch {
        // waiting
      }
      await Bun.sleep(200);
    }
    assert(targetWsUrl, 'Failed to connect to headless Chrome CDP');

    cdp = await CDPClient.connect(targetWsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Accessibility.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 920,
      deviceScaleFactor: 2,
      mobile: false,
    });

    const reqUrlMap = new Map<string, string>();
    cdp.on('Network.requestWillBeSent', (p) => {
      const u = String(p.request?.url || '');
      reqUrlMap.set(p.requestId, u);
      if (
        u.startsWith('http://') ||
        u.startsWith('https://')
      ) {
        if (!u.startsWith(baseUrl) && !u.startsWith(`http://127.0.0.1:${gatewayPort}`)) {
          externalRequests.push(u);
        }
      }
    });
    cdp.on('Network.responseReceived', (p) => {
      if (p.response?.status >= 500) {
        http5xx.push({ url: p.response.url, status: p.response.status });
      }
    });
    cdp.on('Network.loadingFailed', (p) => {
      const u = reqUrlMap.get(p.requestId) || '';
      if (p.canceled) return;
      if (u.startsWith(baseUrl)) {
        failedRequests.push({ url: u, reason: p.errorText || 'failed' });
      }
    });
    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        const text = (p.args || []).map((a: any) => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(text);
      }
    });
    cdp.on('Runtime.exceptionThrown', (p) => {
      pageErrors.push(
        p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'pageerror',
      );
    });

    // Step A: Complete Ghost initial owner setup via real browser on /ghost/
    await cdp.send('Page.navigate', { url: `${baseUrl}/ghost/` });
    await waitForCondition(
      cdp,
      `document.querySelector('input#blog-title') || document.querySelector('input[name="blog-title"]')`,
      30_000,
      'Ghost setup form',
    );
    await cdp.eval(`(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      const setVal = (sel, val) => {
        const el = document.querySelector(sel);
        if (!el) throw new Error('Missing ' + sel);
        el.focus();
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setVal('#blog-title', 'Dopame Editorial');
      setVal('#name', 'Yangce Editor');
      setVal('#email', 'editor@example.com');
      setVal('#password', 'K9#mV4!xQ8@pL2$z');
      const btn = document.querySelector('button[type="submit"]');
      if (!btn) throw new Error('Missing submit');
      btn.click();
    })()`);

    await waitForCondition(
      cdp,
      `location.hash.includes('dashboard') || location.hash.includes('analytics') || location.hash.includes('setup/done') || document.querySelector('.gh-nav')`,
      30_000,
      'Ghost setup completion',
    );
    await Bun.sleep(1000);
    console.log('[phase3-e2e] Ghost owner setup completed via real browser');

    // Step B: Feature 1 — Templates & 1-Click Illustrated Publisher (ZH mode)
    await cdp.send('Page.navigate', { url: `${baseUrl}/_studio?lang=zh#templates` });
    await waitForCondition(cdp, `document.querySelectorAll('.template-card').length === 4`, 15_000, '4 template cards');
    await waitForCondition(cdp, `document.getElementById('pill-db')?.textContent?.includes('118')`, 10_000, 'health pill');

    // Pick template #2 (Release Notes) and publish with generated local PNG cover
    await cdp.eval(`(() => {
      const card = document.querySelector('.template-card[data-template-id="release"]');
      card.click();
      document.getElementById('post-gen-image').checked = true;
      document.getElementById('btn-publish-post').click();
    })()`);

    await waitForCondition(
      cdp,
      `!document.getElementById('publish-result').classList.contains('hidden') && document.getElementById('publish-result').classList.contains('result-ok')`,
      20_000,
      'Feature 1 publish result',
    );
    const publishedPostHref = await cdp.eval<string>(
      `document.querySelector('#publish-result a')?.getAttribute('href') || ''`,
    );
    assert(publishedPostHref.startsWith('/'), `Expected published post href, got ${publishedPostHref}`);
    await waitForCondition(
      cdp,
      `document.getElementById('pill-db')?.textContent?.includes('118') && document.getElementById('setup-banner')?.classList.contains('hidden')`,
      10_000,
      'updated health pill after publish',
    );
    await captureScreenshot(cdp, 'phase3-feat1-templates-publisher.png');

    // Verify published post + generated PNG cover image on public blog
    await cdp.send('Page.navigate', { url: `${baseUrl}${publishedPostHref}` });
    await waitForCondition(cdp, `document.querySelector('article img')`, 15_000, 'published post cover image');
    const coverInfo = await cdp.eval<{ src: string; naturalWidth: number; hasQuickNav: boolean }>(`(() => {
      const img = document.querySelector('article img');
      return {
        src: img ? img.src : '',
        naturalWidth: img ? img.naturalWidth : 0,
        hasQuickNav: Boolean(document.getElementById('dopame-quick-nav')),
      };
    })()`);
    assert(
      coverInfo.naturalWidth >= 400 && coverInfo.src.includes('/content/images/'),
      `Expected Ghost uploaded PNG cover, got ${JSON.stringify(coverInfo)}`,
    );
    assert(coverInfo.hasQuickNav, 'Expected #dopame-quick-nav injected on public post page');
    console.log('[phase3-e2e] Feature 1 verified:', coverInfo);

    // Step C: Feature 2 — Branding & Accent Color Live Palette Studio
    await cdp.send('Page.navigate', { url: `${baseUrl}/_studio?lang=zh#branding` });
    await waitForCondition(cdp, `document.getElementById('brand-title')?.value?.length > 0`, 15_000, 'branding loaded');

    await cdp.eval(`(() => {
      const title = document.getElementById('brand-title');
      const desc = document.getElementById('brand-desc');
      title.value = 'Dopame Ghost Studio';
      title.dispatchEvent(new Event('input', { bubbles: true }));
      desc.value = '本地优先高速出版引擎与双语写作工作室';
      desc.dispatchEvent(new Event('input', { bubbles: true }));
      const tealBtn = document.querySelector('.swatch-btn[data-hex="#0F766E"]');
      tealBtn.click();
      document.getElementById('btn-save-branding').click();
    })()`);

    await waitForCondition(
      cdp,
      `!document.getElementById('branding-result').classList.contains('hidden') && document.getElementById('branding-result').classList.contains('result-ok')`,
      15_000,
      'Feature 2 branding sync result',
    );
    await captureScreenshot(cdp, 'phase3-feat2-branding-studio.png');

    // Verify branding accent color & title reflected live on `/`
    await cdp.send('Page.navigate', { url: `${baseUrl}/` });
    await waitForCondition(cdp, `document.title.includes('Dopame Ghost Studio')`, 15_000, 'updated site title on /');
    const accentCss = await cdp.eval<string>(
      `getComputedStyle(document.documentElement).getPropertyValue('--ghost-accent-color').trim()`,
    );
    assert(accentCss.toLowerCase() === '#0f766e', `Expected --ghost-accent-color #0f766e on /, got ${accentCss}`);
    console.log('[phase3-e2e] Feature 2 verified: accent=', accentCss);

    // Step D: Feature 3 — Backup Export & Incremental JSON Importer
    const backupRes = await fetch(`${baseUrl}/api/dopame/studio/backup`);
    assert(backupRes.ok, 'Backup JSON endpoint failed');
    const backupJson = (await backupRes.json()) as any;
    const backupText = JSON.stringify(backupJson);
    assert(backupJson.schema === 'dopame-ghost-backup/v1', 'Backup schema mismatch');
    assert(!/password|secret|session|api_key/i.test(backupText), 'Backup JSON leaked sensitive field names!');
    const mdRes = await fetch(`${baseUrl}/api/dopame/studio/backup.md`);
    assert(mdRes.ok, 'Backup Markdown endpoint failed');
    const mdText = await mdRes.text();
    assert(mdText.includes('schema: dopame-ghost-backup/v1') && mdText.includes('# Dopame Ghost Studio'), 'Markdown archive invalid');

    await cdp.send('Page.navigate', { url: `${baseUrl}/_studio?lang=zh#backup` });
    await waitForCondition(cdp, `document.getElementById('btn-preview-backup')`, 10_000, 'backup tab');

    // Load live snapshot into editor, append 1 new tag + 1 new post + 1 new member, and click Incremental Import
    await cdp.eval(`(async () => {
      document.getElementById('btn-preview-backup').click();
      await new Promise(r => setTimeout(r, 700));
      const ta = document.getElementById('backup-json-input');
      const snap = JSON.parse(ta.value);
      snap.tags.push({ name: 'Migrated Tag', slug: 'migrated-tag', description: 'Imported via Studio', accent_color: '#0F766E' });
      snap.posts.push({ title: 'Imported Architecture Note', slug: 'imported-architecture-note', status: 'published', html: '<p>Imported cleanly without duplicating existing posts.</p>', custom_excerpt: null, feature_image: null, tags: ['Migrated Tag'], published_at: null });
      snap.members.push({ name: 'Backup Reader', email: 'backup-reader@example.com', note: 'Imported from JSON snapshot', labels: ['VIP'], subscribed: true });
      ta.value = JSON.stringify(snap, null, 2);
      document.getElementById('btn-import-backup').click();
    })()`);

    await waitForCondition(
      cdp,
      `!document.getElementById('import-result').classList.contains('hidden') && document.getElementById('import-result').classList.contains('result-ok')`,
      20_000,
      'Feature 3 incremental import result',
    );
    const importSummary = await cdp.eval<string>(`document.getElementById('import-result').innerText`);
    assert(importSummary.includes('1'), `Unexpected import summary: ${importSummary}`);
    await captureScreenshot(cdp, 'phase3-feat3-backup-import.png');
    console.log('[phase3-e2e] Feature 3 verified');

    // Step E: Feature 4 — Live Health & SQLite Monitor + 1-Click Graceful Restart
    await cdp.eval(`document.getElementById('tab-health').click()`);
    await waitForCondition(
      cdp,
      `!document.getElementById('panel-health').classList.contains('hidden') && document.getElementById('m-db-schema')?.textContent?.includes('118')`,
      15_000,
      'health monitor panel visible',
    );

    const beforeRestart = await (await fetch(`${baseUrl}/api/dopame/health`)).json() as any;
    const oldPid = beforeRestart.pid;
    const oldPostCount = beforeRestart.counts.posts;
    assert(beforeRestart.images.count >= 1, 'Expected at least 1 generated local PNG image in content/images');

    await cdp.eval(`document.getElementById('btn-restart-ghost').click()`);
    await waitForCondition(
      cdp,
      `!document.getElementById('restart-result').classList.contains('hidden') && document.getElementById('restart-result').classList.contains('result-ok')`,
      30_000,
      'Feature 4 graceful restart result',
    );
    const afterRestart = await (await fetch(`${baseUrl}/api/dopame/health`)).json() as any;
    assert(afterRestart.pid && afterRestart.pid !== oldPid, `Expected new PID after restart (old=${oldPid}, new=${afterRestart.pid})`);
    assert(afterRestart.counts.posts === oldPostCount, 'Post count changed after restart!');
    assert(afterRestart.sqlite.tables === 118 && afterRestart.sqlite.migrations === 419, 'SQLite schema changed after restart!');
    await captureScreenshot(cdp, 'phase3-feat4-health-monitor.png');
    console.log(`[phase3-e2e] Feature 4 verified: PID ${oldPid} -> ${afterRestart.pid}, zero data loss`);

    // Step F: Persistent Bilingual EN Mode + 0 Chinese Leakage Check
    await cdp.send('Page.navigate', { url: `${baseUrl}/_studio?lang=en#templates` });
    await waitForCondition(cdp, `document.documentElement.lang === 'en'`, 10_000, 'EN mode active');
    await Bun.sleep(600);
    // Verify persistence across reload without ?lang query param
    await cdp.send('Page.navigate', { url: `${baseUrl}/_studio#templates` });
    await waitForCondition(cdp, `document.documentElement.lang === 'en'`, 10_000, 'EN persisted via localStorage');
    await Bun.sleep(600);

    const enLeakCheck = await cdp.eval<{
      lang: string;
      stored: string | null;
      chineseMatches: string[];
    }>(`(() => {
      const isVisible = (el) => {
        if (!el) return false;
        if (el.closest('.hidden')) return false;
        const st = getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden';
      };
      const chunks = [
        document.title,
        document.body.innerText,
        ...Array.from(document.querySelectorAll('[aria-label],[placeholder],[title]')).map(el =>
          [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title')].filter(Boolean).join(' ')
        ),
        ...Array.from(document.querySelectorAll('input,textarea,select')).filter(isVisible).map(el => el.value || '')
      ];
      const matches = [];
      for (const c of chunks) {
        const m = String(c || '').match(/[\\u4e00-\\u9fff]+/g);
        if (m) matches.push(...m);
      }
      return {
        lang: document.documentElement.lang,
        stored: localStorage.getItem('dopame_ghost_lang'),
        chineseMatches: Array.from(new Set(matches)),
      };
    })()`);
    assert(enLeakCheck.stored === 'en', `Expected localStorage dopame_ghost_lang=en, got ${enLeakCheck.stored}`);
    assert(
      enLeakCheck.chineseMatches.length === 0,
      `Chinese leakage detected in EN mode: ${JSON.stringify(enLeakCheck.chineseMatches)}`,
    );
    await captureScreenshot(cdp, 'phase3-studio-en.png');
    console.log('[phase3-e2e] Persistent EN mode verified with 0 Chinese characters');

    // Step G: Full CDP Accessibility.getFullAXTree Audit across all 7 pages
    const axPages = [
      { label: '/_studio', url: `${baseUrl}/_studio?lang=zh` },
      { label: '/_studio?lang=en', url: `${baseUrl}/_studio?lang=en` },
      { label: '/', url: `${baseUrl}/` },
      { label: '/ghost/#/posts', url: `${baseUrl}/ghost/#/posts` },
      { label: '/ghost/#/tags', url: `${baseUrl}/ghost/#/tags` },
      { label: '/ghost/#/members', url: `${baseUrl}/ghost/#/members` },
      { label: '/ghost/#/settings/general', url: `${baseUrl}/ghost/#/settings/general` },
    ];

    const axResults: any[] = [];
    for (const pg of axPages) {
      await cdp.send('Page.navigate', { url: pg.url });
      await waitForCondition(cdp, `document.readyState === 'complete'`, 20_000, `load ${pg.label}`);
      if (pg.label.startsWith('/ghost/')) {
        await waitForCondition(
          cdp,
          `document.querySelector('#dopame-quick-nav') && (document.querySelector('main') || document.querySelector('[data-testid]') || document.querySelector('.gh-main'))`,
          20_000,
          `Ghost admin route ${pg.label}`,
        );
      }
      const res = await auditAXTree(cdp, pg.label);
      axResults.push(res);
    }

    const totalUnnamed = axResults.reduce((acc, r) => acc + r.unnamedCount, 0);
    const auditReport = {
      timestamp: new Date().toISOString(),
      enZeroChineseLeakage: enLeakCheck,
      restartVerification: {
        oldPid,
        newPid: afterRestart.pid,
        postsPreserved: afterRestart.counts.posts,
        tables: afterRestart.sqlite.tables,
        migrations: afterRestart.sqlite.migrations,
      },
      axTreeAudit: axResults,
      totals: {
        unnamedInteractiveControls: totalUnnamed,
        consoleErrors: consoleErrors.length,
        pageErrors: pageErrors.length,
        http5xx: http5xx.length,
        externalRequests: externalRequests.length,
        failedRequests: failedRequests.length,
      },
      errors: {
        consoleErrors,
        pageErrors,
        http5xx,
        externalRequests,
        failedRequests,
      },
    };

    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'phase3-cdp-audit.json'),
      JSON.stringify(auditReport, null, 2),
    );

    assert(totalUnnamed === 0, `AXTree audit found ${totalUnnamed} unnamed interactive controls`);
    assert(consoleErrors.length === 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
    assert(pageErrors.length === 0, `Page errors: ${JSON.stringify(pageErrors)}`);
    assert(http5xx.length === 0, `HTTP 5xx errors: ${JSON.stringify(http5xx)}`);
    assert(externalRequests.length === 0, `External requests: ${JSON.stringify(externalRequests)}`);
    assert(failedRequests.length === 0, `Failed requests: ${JSON.stringify(failedRequests)}`);

    console.log('[phase3-e2e] ALL 4 FEATURES + BILINGUAL 0-LEAK + 7-PAGE AXTREE AUDIT PASSED 100%!');
  } finally {
    cdp?.close();
    if (chromeProc) {
      try {
        chromeProc.kill('SIGTERM');
      } catch {
        // ignore
      }
      await Promise.race([chromeProc.exited, Bun.sleep(2000)]);
    }
    try {
      serverProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    const exited = await Promise.race([
      serverProc.exited.then(() => true),
      Bun.sleep(3500).then(() => false),
    ]);
    if (!exited) {
      serverProc.kill('SIGKILL');
      await serverProc.exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(chromeProfileDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[phase3-e2e] FAILED:', err);
  process.exit(1);
});
