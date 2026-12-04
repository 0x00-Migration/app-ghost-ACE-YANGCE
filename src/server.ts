import { GhostService } from './services/ghost';

const PORT = Number(process.env.PORT || 3000);
const ghost = new GhostService({ gatewayPort: PORT });

// Start Ghost immediately in background so the gateway responds to health/UI probes with zero delay
ghost.start().catch((err) => {
  console.error('[dopame-ghost] Failed to start Ghost:', err);
});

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

    if (url.pathname === '/api/dopame/health') {
      return Response.json(ghost.getHealthSnapshot(), {
        headers: { 'cache-control': 'no-store' },
      });
    }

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
        request.method === 'GET' &&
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
