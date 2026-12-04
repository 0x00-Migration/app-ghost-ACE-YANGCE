import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dir, '..');
const ARTIFACTS_DIR = path.resolve(REPO_ROOT, '..', 'artifacts');
const ACDEV_BIN = path.join(os.homedir(), '.acdev', 'bin', 'acdev');
const BUN_DIR = path.join(os.homedir(), '.bun', 'bin');

fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

interface CmdResult {
  cmd: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  json: any;
}

async function runAcdev(args: string[], env: Record<string, string>, timeoutMs = 45_000): Promise<CmdResult> {
  const proc = Bun.spawn([ACDEV_BIN, ...args], {
    cwd: REPO_ROOT,
    env,
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const timer = setTimeout(() => {
    try {
      proc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }, timeoutMs);

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearTimeout(timer);

  let json: any = null;
  try {
    json = JSON.parse(stdout.trim());
  } catch {
    json = null;
  }

  return {
    cmd: `acdev ${args.map((a) => (a.includes(' ') || a.includes('{') ? `'${a}'` : a)).join(' ')}`,
    exitCode,
    stdout: stdout.trim(),
    stderr: stderr.trim(),
    json,
  };
}

async function main() {
  const xdgDataHome = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-acdev-actions-data-'));
  const env: Record<string, string> = {
    ...process.env,
    PATH: `${path.dirname(ACDEV_BIN)}:${BUN_DIR}:${process.env.PATH || ''}`,
    XDG_DATA_HOME: xdgDataHome,
  };

  console.log(`[acdev-actions-e2e] Launching acdev dev --headless (XDG_DATA_HOME=${xdgDataHome})`);

  const devProc = Bun.spawn([ACDEV_BIN, 'dev', '--headless'], {
    cwd: REPO_ROOT,
    env,
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const devLogs: string[] = [];
  const pump = (stream: ReadableStream<Uint8Array> | null, prefix: string) => {
    if (!stream) return;
    const reader = stream.getReader();
    const dec = new TextDecoder();
    (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const text = dec.decode(value, { stream: true });
          for (const line of text.split('\n')) {
            if (line.trim()) devLogs.push(`${prefix}${line}`);
          }
        }
      } catch {
        // closed
      }
    })();
  };
  pump(devProc.stdout, '[out] ');
  pump(devProc.stderr, '[err] ');

  try {
    // Wait until acdev dev session is alive and ghost window is open & rendered
    let sessionReady = false;
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const waitRes = await runAcdev(['wait', 'window', 'ghost', '--timeout', '5000'], env, 15_000);
      if (waitRes.exitCode === 0) {
        sessionReady = true;
        break;
      }
      await Bun.sleep(1000);
    }
    assert(sessionReady, `acdev dev ghost window did not appear. Logs:\n${devLogs.slice(-30).join('\n')}`);

    // Wait until page finishes booting Ghost and renders injected quick nav + registers acde:actions
    const waitNav = await runAcdev(
      ['wait', 'eval', 'ghost', 'Boolean(document.getElementById("dopame-quick-nav"))', '--timeout', '45000'],
      env,
      50_000,
    );
    console.log('[acdev-actions-e2e] wait quick-nav:', waitNav.exitCode, waitNav.stdout || waitNav.stderr);

    // Step 1: Capture `acdev inspect` semantic output
    const inspectHome = await runAcdev(['inspect'], env);
    assert(inspectHome.exitCode === 0, `acdev inspect failed: ${inspectHome.stderr}`);
    assert(inspectHome.stdout.includes('window'), 'acdev inspect missing window line');
    console.log('[acdev-actions-e2e] acdev inspect (/) captured:', inspectHome.stdout.split('\n').length, 'lines');

    // Step 2: Pre-setup action call: get_site_health
    const preHealth = await runAcdev(['action', 'ghost', 'get_site_health', '{}'], env);
    console.log('[acdev-actions-e2e] pre-setup get_site_health:', preHealth.exitCode, preHealth.stdout);
    assert(preHealth.exitCode === 0, `get_site_health failed: ${preHealth.stdout} ${preHealth.stderr}`);
    assert(preHealth.json?.ok === true, 'get_site_health ok !== true');
    assert(preHealth.json?.output?.ready === true, 'Ghost not ready in get_site_health');
    assert(preHealth.json?.output?.sqlite?.tables === 118, 'Expected 118 SQLite tables');
    assert(preHealth.json?.output?.sqlite?.migrations === 419, 'Expected 419 SQLite migrations');

    // Step 3: Complete initial owner setup inside acde.local sandbox via Ghost's setup API
    if (!preHealth.json.output.setupComplete) {
      const setupJs = `(async () => {
        const res = await fetch('/ghost/api/admin/authentication/setup/', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'accept-version': 'v6.0' },
          body: JSON.stringify({
            setup: [{
              name: 'Dopame Owner',
              email: 'owner@example.com',
              password: 'K9#mV4!xQ8@pL2$z',
              blogTitle: 'Dopame Ghost Sandbox'
            }]
          })
        });
        return { status: res.status, body: await res.text() };
      })()`;
      const setupEval = await runAcdev(['eval', 'ghost', setupJs], env);
      console.log('[acdev-actions-e2e] Sandbox owner setup:', setupEval.exitCode, setupEval.stdout.slice(0, 200));
      assert(setupEval.exitCode === 0, `Setup eval failed: ${setupEval.stderr}`);
    }

    // Step 4: Execute ALL 5 POSITIVE `acdev action ghost <name>` calls
    const positiveRuns: Array<{ name: string; result: CmdResult }> = [];

    const pos1 = await runAcdev(['action', 'ghost', 'get_site_health', '{}'], env);
    assert(pos1.exitCode === 0 && pos1.json?.ok === true && pos1.json?.output?.setupComplete === true, `pos1 failed: ${pos1.stdout} ${pos1.stderr}`);
    positiveRuns.push({ name: 'get_site_health', result: pos1 });
    console.log('[acdev-actions-e2e] [1/5] get_site_health OK');

    const pos2 = await runAcdev(
      [
        'action',
        'ghost',
        'create_and_publish_post',
        JSON.stringify({
          title: 'Agent Action Illustrated Release',
          content: '## Automated Publish\n\nPublished via **acde:actions** with an auto-generated Sharp PNG cover image.',
          tag: 'AgentOps',
          status: 'published',
          generateImage: true,
        }),
      ],
      env,
    );
    assert(
      pos2.exitCode === 0 &&
        pos2.json?.ok === true &&
        pos2.json?.output?.status === 'published' &&
        String(pos2.json?.output?.featureImage || '').includes('/content/images/'),
      `pos2 failed: ${pos2.stdout} ${pos2.stderr}`,
    );
    positiveRuns.push({ name: 'create_and_publish_post', result: pos2 });
    console.log('[acdev-actions-e2e] [2/5] create_and_publish_post OK ->', pos2.json.output.url);

    const pos3 = await runAcdev(
      [
        'action',
        'ghost',
        'create_page_and_tag',
        JSON.stringify({
          pageTitle: 'Agent Architecture Guide',
          pageSlug: 'agent-architecture',
          pageContent: '## Local-First Architecture\n\nCreated directly through Ghost acde:actions.',
          tagName: 'Automation',
          tagSlug: 'automation',
        }),
      ],
      env,
    );
    assert(
      pos3.exitCode === 0 &&
        pos3.json?.ok === true &&
        pos3.json?.output?.tag?.slug === 'automation' &&
        pos3.json?.output?.page?.slug === 'agent-architecture',
      `pos3 failed: ${pos3.stdout} ${pos3.stderr}`,
    );
    positiveRuns.push({ name: 'create_page_and_tag', result: pos3 });
    console.log('[acdev-actions-e2e] [3/5] create_page_and_tag OK ->', pos3.json.output.page.url);

    const pos4 = await runAcdev(
      [
        'action',
        'ghost',
        'update_site_branding',
        JSON.stringify({
          title: 'Dopame Ghost Actions Verified',
          description: 'Live site branding synchronized by Dopame system agent action',
          accentColor: '#0F766E',
        }),
      ],
      env,
    );
    assert(
      pos4.exitCode === 0 &&
        pos4.json?.ok === true &&
        pos4.json?.output?.accentColor === '#0F766E' &&
        pos4.json?.output?.title === 'Dopame Ghost Actions Verified',
      `pos4 failed: ${pos4.stdout} ${pos4.stderr}`,
    );
    positiveRuns.push({ name: 'update_site_branding', result: pos4 });
    console.log('[acdev-actions-e2e] [4/5] update_site_branding OK ->', pos4.json.output.accentColor);

    const pos5 = await runAcdev(
      [
        'action',
        'ghost',
        'create_member',
        JSON.stringify({
          name: 'Agent Subscriber',
          email: 'agent-subscriber@example.com',
          note: 'Created via acdev action E2E',
          labels: ['AgentVerified'],
        }),
      ],
      env,
    );
    assert(
      pos5.exitCode === 0 &&
        pos5.json?.ok === true &&
        pos5.json?.output?.email === 'agent-subscriber@example.com',
      `pos5 failed: ${pos5.stdout} ${pos5.stderr}`,
    );
    positiveRuns.push({ name: 'create_member', result: pos5 });
    console.log('[acdev-actions-e2e] [5/5] create_member OK ->', pos5.json.output.email);

    // Step 5: Execute 3 NEGATIVE invalid-input action calls
    const negativeRuns: Array<{ name: string; case: string; result: CmdResult }> = [];

    const neg1 = await runAcdev(
      ['action', 'ghost', 'update_site_branding', JSON.stringify({ accentColor: 'not-a-color' })],
      env,
    );
    assert(neg1.exitCode !== 0 && Boolean(neg1.json?.error), `neg1 should have failed cleanly: ${neg1.stdout}`);
    negativeRuns.push({ name: 'update_site_branding', case: 'invalid_hex_accent_color', result: neg1 });
    console.log('[acdev-actions-e2e] [Neg 1/3] invalid accentColor rejected cleanly:', neg1.json.error.code);

    const neg2 = await runAcdev(
      ['action', 'ghost', 'create_member', JSON.stringify({ name: 'Bad Email', email: 'not-an-email' })],
      env,
    );
    assert(neg2.exitCode !== 0 && Boolean(neg2.json?.error), `neg2 should have failed cleanly: ${neg2.stdout}`);
    negativeRuns.push({ name: 'create_member', case: 'invalid_email', result: neg2 });
    console.log('[acdev-actions-e2e] [Neg 2/3] invalid email rejected cleanly:', neg2.json.error.code);

    const neg3 = await runAcdev(['action', 'ghost', 'create_page_and_tag', '{}'], env);
    assert(neg3.exitCode !== 0 && Boolean(neg3.json?.error), `neg3 should have failed cleanly: ${neg3.stdout}`);
    negativeRuns.push({ name: 'create_page_and_tag', case: 'missing_both_pageTitle_and_tagName', result: neg3 });
    console.log('[acdev-actions-e2e] [Neg 3/3] empty create_page_and_tag rejected cleanly:', neg3.json.error.code);

    // Step 6: Verify SQLite/Ghost effects via post-action get_site_health + reload & inspect `/_studio`
    const postHealth = await runAcdev(['action', 'ghost', 'get_site_health', '{}'], env);
    assert(postHealth.exitCode === 0 && postHealth.json?.ok === true, 'postHealth failed');
    const c = postHealth.json.output.counts;
    assert(c.posts >= 2 && c.pages >= 2 && c.tags >= 2 && c.members >= 1, `Unexpected post-action counts: ${JSON.stringify(c)}`);
    assert(postHealth.json.output.images.count >= 1, 'Expected >=1 uploaded cover image after create_and_publish_post');

    // Navigate inside acdev window to /_studio?lang=en and capture `acdev inspect`
    await runAcdev(['eval', 'ghost', `location.href = '/_studio?lang=en'`], env);
    await runAcdev(['wait', 'element', 'Publish to Ghost', '--timeout', '20000'], env, 25_000);
    const inspectStudio = await runAcdev(['inspect'], env);
    assert(inspectStudio.exitCode === 0, `acdev inspect on /_studio failed: ${inspectStudio.stderr}`);

    // Step 7: Check `acdev console --level errors`
    const consoleErrRes = await runAcdev(['console', '--level', 'errors'], env);
    console.log('[acdev-actions-e2e] acdev console --level errors:', JSON.stringify(consoleErrRes.stdout));
    const errorLines = consoleErrRes.stdout
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('(no ') && !s.startsWith('no '));

    // Step 8: Clean `acdev stop`
    const stopRes = await runAcdev(['stop'], env);
    console.log('[acdev-actions-e2e] acdev stop:', stopRes.exitCode, stopRes.stdout || stopRes.stderr);
    await Promise.race([devProc.exited, Bun.sleep(5000)]);

    const report = {
      timestamp: new Date().toISOString(),
      preSetupHealth: preHealth,
      positiveActions: positiveRuns,
      negativeActions: negativeRuns,
      postActionsHealth: postHealth,
      inspectHome: {
        exitCode: inspectHome.exitCode,
        lineCount: inspectHome.stdout.split('\n').length,
        sample: inspectHome.stdout.split('\n').slice(0, 45),
      },
      inspectStudioEn: {
        exitCode: inspectStudio.exitCode,
        lineCount: inspectStudio.stdout.split('\n').length,
        sample: inspectStudio.stdout.split('\n').slice(0, 45),
      },
      consoleErrors: {
        cmd: consoleErrRes.cmd,
        exitCode: consoleErrRes.exitCode,
        rawStdout: consoleErrRes.stdout,
        errorLines,
      },
      stop: {
        cmd: stopRes.cmd,
        exitCode: stopRes.exitCode,
        stdout: stopRes.stdout,
        stderr: stopRes.stderr,
      },
      devWarnings: devLogs.filter((l) => /warn|error|no_handler/i.test(l)).slice(0, 30),
    };

    const outPath = path.join(ARTIFACTS_DIR, 'phase3-actions-e2e.json');
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(`[acdev-actions-e2e] Saved evidence JSON to ${outPath}`);

    assert(errorLines.length === 0, `acdev console --level errors returned errors: ${JSON.stringify(errorLines)}`);
    assert(stopRes.exitCode === 0, `acdev stop failed: ${stopRes.stderr}`);

    console.log('[acdev-actions-e2e] ALL 5 POSITIVE + 3 NEGATIVE ACTIONS + INSPECT + 0 CONSOLE ERRORS PASSED 100%!');
  } finally {
    try {
      await runAcdev(['stop'], env, 8000);
    } catch {
      // ignore
    }
    try {
      devProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    await Promise.race([devProc.exited, Bun.sleep(3000)]);
    fs.rmSync(xdgDataHome, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[acdev-actions-e2e] FAILED:', err);
  process.exit(1);
});
