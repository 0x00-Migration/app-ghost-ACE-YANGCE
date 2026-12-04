import fs from 'node:fs';
import path from 'node:path';
import { GhostService } from './services/ghost';
import { GhostApiBridge, GhostBridgeError } from './services/ghost-api';

const PORT = Number(process.env.PORT || 3000);
const ghost = new GhostService({ gatewayPort: PORT });
const ghostApi = new GhostApiBridge(ghost);

// Start Ghost immediately in background so the gateway responds to health/UI probes with zero delay
ghost.start().catch((err) => {
  console.error('[dopame-ghost] Failed to start Ghost:', err);
});

function resolveStudioDir(): string {
  const candidates = [
    path.resolve(import.meta.dir, 'studio'),
    path.resolve(process.cwd(), 'src', 'studio'),
    path.resolve(import.meta.dir, '..', 'src', 'studio'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0];
}

const STUDIO_DIR = resolveStudioDir();

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
]);

function isAcdeRuntime(request: Request, url: URL): boolean {
  if (process.env.ACDE_APP_SOCKETS || process.env.ACDE_APP_CHANNEL) {
    return true;
  }
  const host = (request.headers.get('host') || url.hostname || '').toLowerCase();
  return host === 'acde.local' || host.startsWith('acde.local:');
}

function injectScriptsIntoHtml(html: string, includeAcdeActions: boolean): string {
  const tags = [
    '<script defer src="/_studio/dopame-inject.js"></script>',
    includeAcdeActions ? '<script type="module" src="/acde-actions.js"></script>' : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${tags}\n</body>`);
  }
  return `${html}\n${tags}`;
}

function serveStudioAsset(filename: string, contentType: string, includeAcdeActions = false): Response {
  const fullPath = path.join(STUDIO_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    return new Response('Studio asset not found', { status: 404 });
  }
  let body = fs.readFileSync(fullPath, 'utf8');
  if (filename === 'index.html' && includeAcdeActions) {
    body = body.replace(
      /<\/head>/i,
      '    <script type="module" src="/acde-actions.js"></script>\n  </head>',
    );
  }
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': contentType,
      'cache-control': 'no-cache',
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new GhostBridgeError('INVALID_JSON', 'Request body must be a JSON object.', 400);
  } catch (err) {
    if (err instanceof GhostBridgeError) throw err;
    throw new GhostBridgeError('INVALID_JSON', 'Malformed JSON request body.', 400);
  }
}

function errorToResponse(err: unknown, asActionResult = false): Response {
  if (err instanceof GhostBridgeError) {
    return Response.json(
      asActionResult
        ? { error: { code: err.code, message: err.message } }
        : { error: { code: err.code, message: err.message } },
      { status: err.statusCode, headers: { 'cache-control': 'no-store' } },
    );
  }
  const msg = err instanceof Error ? err.message : String(err);
  return Response.json(
    { error: { code: 'INTERNAL_ERROR', message: msg } },
    { status: 500, headers: { 'cache-control': 'no-store' } },
  );
}

async function handleAction(actionName: string, request: Request): Promise<Response> {
  if (request.method.toUpperCase() !== 'POST') {
    return Response.json(
      { error: { code: 'METHOD_NOT_ALLOWED', message: 'Actions require POST.' } },
      { status: 405 },
    );
  }

  try {
    const args = await readJsonBody(request);

    switch (actionName) {
      case 'get_site_health': {
        const health = ghost.getHealthSnapshot();
        return Response.json(
          {
            ok: true,
            output: {
              status: health.status,
              ready: health.ready,
              setupComplete: health.setupComplete,
              pid: health.pid,
              port: health.port,
              publicUrl: health.publicUrl,
              bootMs: health.bootMs,
              uptimeMs: health.uptimeMs,
              sqlite: {
                exists: health.sqlite.exists,
                bytes: health.sqlite.bytes,
                tables: health.sqlite.tables,
                migrations: health.sqlite.migrations,
              },
              counts: health.counts,
              images: {
                count: health.images.count,
                totalBytes: health.images.totalBytes,
              },
            },
          },
          { headers: { 'cache-control': 'no-store' } },
        );
      }

      case 'create_and_publish_post': {
        const output = await ghostApi.createAndPublishPost({
          title: args.title as string,
          content: args.content as string,
          tag: args.tag as string | undefined,
          status: args.status as 'published' | 'draft' | undefined,
          generateImage: Boolean(args.generateImage),
        });
        return Response.json({ ok: true, output }, { headers: { 'cache-control': 'no-store' } });
      }

      case 'create_page_and_tag': {
        const output = await ghostApi.createPageAndTag({
          pageTitle: args.pageTitle as string | undefined,
          pageSlug: args.pageSlug as string | undefined,
          pageContent: args.pageContent as string | undefined,
          tagName: args.tagName as string | undefined,
          tagSlug: args.tagSlug as string | undefined,
        });
        return Response.json({ ok: true, output }, { headers: { 'cache-control': 'no-store' } });
      }

      case 'update_site_branding': {
        const output = await ghostApi.updateSiteBranding({
          title: args.title as string | undefined,
          description: args.description as string | undefined,
          accentColor: args.accentColor as string | undefined,
        });
        return Response.json({ ok: true, output }, { headers: { 'cache-control': 'no-store' } });
      }

      case 'create_member': {
        const output = await ghostApi.createMember({
          name: args.name as string,
          email: args.email as string,
          note: args.note as string | undefined,
          labels: Array.isArray(args.labels) ? (args.labels as string[]) : undefined,
        });
        return Response.json({ ok: true, output }, { headers: { 'cache-control': 'no-store' } });
      }

      default:
        return Response.json(
          { error: { code: 'NO_ACTION', message: `Unknown action: ${actionName}` } },
          { status: 404, headers: { 'cache-control': 'no-store' } },
        );
    }
  } catch (err) {
    return errorToResponse(err, true);
  }
}

function renderBootLoadingHtml(status: string, lastError: string | null): string {
  const escapedError = lastError
    ? lastError.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    : '';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <title>Ghost — Starting…</title>
    <style>
      :root { color-scheme: light dark; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font: 15px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #f8f9fb;
        color: #15171a;
      }
      @media (prefers-color-scheme: dark) {
        body { background: #15171a; color: #f4f5f7; }
        .card { background: #1e2126; border-color: #2f343d; }
      }
      .card {
        width: min(440px, 92vw);
        padding: 32px;
        border-radius: 14px;
        border: 1px solid #e5e7eb;
        background: #ffffff;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.06);
        text-align: center;
      }
      .spinner {
        width: 32px;
        height: 32px;
        margin: 0 auto 16px;
        border-radius: 50%;
        border: 3px solid rgba(125, 135, 150, 0.25);
        border-top-color: #15171a;
        animation: spin 0.8s linear infinite;
      }
      @media (prefers-color-scheme: dark) {
        .spinner { border-top-color: #ffffff; }
      }
      @keyframes spin { to { transform: rotate(360deg); } }
      h1 { margin: 0 0 8px; font-size: 20px; font-weight: 650; }
      p { margin: 0; opacity: 0.78; font-size: 14px; }
      pre {
        margin-top: 16px;
        padding: 12px;
        border-radius: 8px;
        background: rgba(220, 38, 38, 0.1);
        color: #dc2626;
        text-align: left;
        white-space: pre-wrap;
        word-break: break-word;
        font-size: 12px;
      }
    </style>
  </head>
  <body>
    <main class="card" role="status" aria-live="polite">
      <div class="spinner" aria-hidden="true"></div>
      <h1>Starting Ghost…</h1>
      <p id="boot-msg">${
        status === 'error'
          ? 'Ghost encountered an error during startup.'
          : 'Initializing local SQLite database and publishing engine.'
      }</p>
      ${escapedError ? `<pre id="boot-err">${escapedError}</pre>` : ''}
    </main>
    <script>
      (function () {
        var rendered = false;
        async function poll() {
          if (rendered) return;
          try {
            var res = await fetch('/api/dopame/health', { cache: 'no-store' });
            if (res.ok) {
              var data = await res.json();
              if (data && data.ready) {
                rendered = true;
                var target = window.location.pathname + window.location.search;
                var pageRes = await fetch(target, { cache: 'no-store', headers: { Accept: 'text/html' } });
                var html = await pageRes.text();
                document.open();
                document.write(html);
                document.close();
                return;
              }
              if (data && data.status === 'error') {
                var msg = document.getElementById('boot-msg');
                if (msg) msg.textContent = 'Ghost startup failed: ' + (data.lastError || 'unknown error');
                return;
              }
            }
          } catch (_) {}
          setTimeout(poll, 450);
        }
        setTimeout(poll, 350);
      })();
    </script>
  </body>
</html>`;
}

function stripSecureFromCookie(cookie: string): string {
  return cookie.replace(/;\s*Secure(?=\s*;|\s*$)/gi, '');
}

async function proxyToGhost(request: Request): Promise<Response> {
  const ghostPort = ghost.getPort();
  if (!ghostPort) {
    return Response.json({ error: 'Ghost backend port unavailable' }, { status: 503 });
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `http://127.0.0.1:${ghostPort}${incomingUrl.pathname}${incomingUrl.search}`;
  const publicUrl = new URL(ghost.getPublicUrl());

  const forwardHeaders = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || lower === 'host' || lower === 'accept-encoding') {
      return;
    }
    forwardHeaders.append(key, value);
  });

  // Request uncompressed upstream body so Bun's fetch doesn't mismatch content-encoding/content-length
  forwardHeaders.set('accept-encoding', 'identity');
  forwardHeaders.set('host', incomingUrl.host || publicUrl.host);
  forwardHeaders.set('x-forwarded-host', incomingUrl.host || publicUrl.host);
  forwardHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', '') || 'http');
  forwardHeaders.set('x-forwarded-for', '127.0.0.1');

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body,
      redirect: 'manual',
    });
  } catch (err) {
    return Response.json(
      {
        error: 'Failed to reach Ghost backend',
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }

  const responseHeaders = new Headers();
  upstreamRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      HOP_BY_HOP_HEADERS.has(lower) ||
      lower === 'set-cookie' ||
      lower === 'content-encoding' ||
      lower === 'content-length'
    ) {
      return;
    }
    if (lower === 'location') {
      const ghostOrigin = `http://127.0.0.1:${ghostPort}`;
      const rewritten = value.startsWith(ghostOrigin)
        ? `${incomingUrl.origin}${value.slice(ghostOrigin.length)}`
        : value;
      responseHeaders.set('location', rewritten);
      return;
    }
    responseHeaders.append(key, value);
  });

  // Forward all Set-Cookie headers individually, dropping Secure flag over plain HTTP (acde.local / 127.0.0.1)
  const setCookies =
    typeof upstreamRes.headers.getSetCookie === 'function'
      ? upstreamRes.headers.getSetCookie()
      : [];
  const isHttp = incomingUrl.protocol === 'http:';
  for (const cookie of setCookies) {
    responseHeaders.append('set-cookie', isHttp ? stripSecureFromCookie(cookie) : cookie);
  }

  const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
  const isInjectableHtml =
    method === 'GET' &&
    upstreamRes.status === 200 &&
    contentType.includes('text/html') &&
    !incomingUrl.pathname.startsWith('/ghost/api/') &&
    !incomingUrl.pathname.startsWith('/content/') &&
    !incomingUrl.pathname.startsWith('/assets/');

  if (isInjectableHtml) {
    const rawHtml = await upstreamRes.text();
    const enhancedHtml = injectScriptsIntoHtml(rawHtml, isAcdeRuntime(request, incomingUrl));
    return new Response(enhancedHtml, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: responseHeaders,
    });
  }

  return new Response(method === 'HEAD' ? null : upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: responseHeaders,
  });
}

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  idleTimeout: 60,
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    // Standalone fallback when running outside acde_host (acde_host serves static public/acde-actions.js directly)
    if (url.pathname === '/acde-actions.js') {
      return new Response('/* acde:actions bridge active only inside Dopame OS runtime */\n', {
        status: 200,
        headers: {
          'content-type': 'application/javascript; charset=utf-8',
          'cache-control': 'no-cache',
        },
      });
    }

    // Ghost Publishing Studio UI & injector assets
    if (url.pathname === '/_studio' || url.pathname === '/_studio/') {
      return serveStudioAsset(
        'index.html',
        'text/html; charset=utf-8',
        isAcdeRuntime(request, url),
      );
    }
    if (url.pathname === '/_studio/studio.css') {
      return serveStudioAsset('studio.css', 'text/css; charset=utf-8');
    }
    if (url.pathname === '/_studio/studio.js') {
      return serveStudioAsset('studio.js', 'application/javascript; charset=utf-8');
    }
    if (url.pathname === '/_studio/dopame-inject.js') {
      return serveStudioAsset('dopame-inject.js', 'application/javascript; charset=utf-8');
    }

    // Health & runtime control endpoints (work even before Ghost setup)
    if (url.pathname === '/api/dopame/health') {
      return Response.json(ghost.getHealthSnapshot(), {
        headers: { 'cache-control': 'no-store' },
      });
    }

    if (url.pathname === '/api/dopame/restart' && method === 'POST') {
      try {
        ghostApi.clearKeyCache();
        const result = await ghost.restart();
        return Response.json(
          { ok: true, ...result },
          { headers: { 'cache-control': 'no-store' } },
        );
      } catch (err) {
        return errorToResponse(err);
      }
    }

    // Standard Dopame OS Actions backend dispatcher
    if (url.pathname.startsWith('/api/actions/')) {
      const actionName = decodeURIComponent(url.pathname.slice('/api/actions/'.length));
      return handleAction(actionName, request);
    }

    // Studio API endpoints
    if (url.pathname === '/api/dopame/studio/branding') {
      try {
        if (method === 'GET') {
          const branding = await ghostApi.getBranding();
          return Response.json(branding, { headers: { 'cache-control': 'no-store' } });
        }
        if (method === 'PUT' || method === 'POST') {
          const body = await readJsonBody(request);
          const branding = await ghostApi.updateSiteBranding({
            title: body.title as string | undefined,
            description: body.description as string | undefined,
            accentColor: body.accentColor as string | undefined,
          });
          return Response.json(branding, { headers: { 'cache-control': 'no-store' } });
        }
      } catch (err) {
        return errorToResponse(err);
      }
    }

    if (url.pathname === '/api/dopame/studio/publish' && method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const post = await ghostApi.createAndPublishPost({
          title: body.title as string,
          content: body.content as string,
          tag: body.tag as string | undefined,
          tags: Array.isArray(body.tags) ? (body.tags as string[]) : undefined,
          status: body.status as 'published' | 'draft' | undefined,
          generateImage: Boolean(body.generateImage),
          excerpt: body.excerpt as string | undefined,
        });
        return Response.json({ ok: true, post }, { headers: { 'cache-control': 'no-store' } });
      } catch (err) {
        return errorToResponse(err);
      }
    }

    if (url.pathname === '/api/dopame/studio/backup' && method === 'GET') {
      try {
        const snap = await ghostApi.exportBackupJson();
        return Response.json(snap, { headers: { 'cache-control': 'no-store' } });
      } catch (err) {
        return errorToResponse(err);
      }
    }

    if (url.pathname === '/api/dopame/studio/backup.md' && method === 'GET') {
      try {
        const md = await ghostApi.exportMarkdownArchive();
        return new Response(md, {
          status: 200,
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      } catch (err) {
        return errorToResponse(err);
      }
    }

    if (url.pathname === '/api/dopame/studio/import' && method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const dryRun = url.searchParams.get('dryRun') === '1';
        const result = await ghostApi.importBackupJson(body, dryRun);
        return Response.json(result, { headers: { 'cache-control': 'no-store' } });
      } catch (err) {
        return errorToResponse(err);
      }
    }

    if (url.pathname === '/api/dopame/studio/members' && method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const member = await ghostApi.createMember({
          name: body.name as string,
          email: body.email as string,
          note: body.note as string | undefined,
          labels: Array.isArray(body.labels) ? (body.labels as string[]) : undefined,
        });
        return Response.json({ ok: true, member }, { headers: { 'cache-control': 'no-store' } });
      } catch (err) {
        return errorToResponse(err);
      }
    }

    // Local offline stubs for Ghost Admin external assets
    if (url.pathname === '/api/dopame/noop.js') {
      return new Response('/* disabled in local-first Dopame OS mode */\n', {
        status: 200,
        headers: {
          'content-type': 'application/javascript; charset=utf-8',
          'cache-control': 'public, max-age=86400',
        },
      });
    }

    if (url.pathname === '/api/dopame/changelog.json') {
      return Response.json(
        { entries: [] },
        { headers: { 'cache-control': 'public, max-age=3600' } },
      );
    }

    if (url.pathname === '/api/dopame/ghost-orb.svg') {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
        <defs><linearGradient id="o" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#15171a"/><stop offset="100%" stop-color="#4b5563"/></linearGradient></defs>
        <circle cx="32" cy="32" r="26" fill="none" stroke="url(#o)" stroke-width="5"/>
        <circle cx="32" cy="32" r="18" fill="none" stroke="#9ca3af" stroke-width="2" opacity="0.5"/>
      </svg>`;
      return new Response(svg, {
        status: 200,
        headers: {
          'content-type': 'image/svg+xml; charset=utf-8',
          'cache-control': 'public, max-age=86400',
        },
      });
    }

    if (!ghost.isReady()) {
      const accept = request.headers.get('accept') || '';
      const isHtmlNav =
        method === 'GET' &&
        (accept.includes('text/html') || url.pathname === '/' || url.pathname.startsWith('/ghost'));
      if (isHtmlNav) {
        // Hold the initial page request while Ghost completes startup (typically 2-9s) so the
        // first response under acde.local delivers Ghost directly with zero reload-triggered recycling.
        const readyNow = await ghost.waitUntilReady(25_000);
        if (readyNow && ghost.isReady()) {
          return proxyToGhost(request);
        }
        const snap = ghost.getHealthSnapshot();
        return new Response(renderBootLoadingHtml(snap.status, snap.lastError), {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      }
      return Response.json(
        {
          error: 'Ghost is starting up',
          status: ghost.getStatus(),
        },
        {
          status: 503,
          headers: { 'retry-after': '1', 'cache-control': 'no-store' },
        },
      );
    }

    return proxyToGhost(request);
  },
});

console.log(`[dopame-ghost] Gateway listening on http://127.0.0.1:${server.port}`);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[dopame-ghost] Received ${signal}, shutting down...`);
  try {
    server.stop(true);
  } catch {
    // ignore
  }
  await ghost.stop();
  process.exit(0);
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
