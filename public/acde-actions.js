import actions from 'acde:actions';

const REGISTERED_ACTIONS = [
  'get_site_health',
  'create_and_publish_post',
  'create_page_and_tag',
  'update_site_branding',
  'create_member',
];

async function invokeBackendAction(name, args, call) {
  try {
    const res = await fetch(`/api/actions/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(args ?? {}),
      signal: call?.signal,
    });
    const data = await res.json().catch(() => null);
    if (data && typeof data === 'object' && ('ok' in data || 'error' in data)) {
      return data;
    }
    if (!res.ok) {
      return {
        error: {
          code: 'BACKEND_ERROR',
          message: `Action ${name} failed with HTTP ${res.status}`,
        },
      };
    }
    return { ok: true, output: data };
  } catch (err) {
    return {
      error: {
        code: 'ACTION_BRIDGE_ERROR',
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

if (actions && typeof actions.handle === 'function' && !globalThis.__DOPAME_GHOST_ACTIONS_REGISTERED__) {
  globalThis.__DOPAME_GHOST_ACTIONS_REGISTERED__ = true;

  actions.handle('get_site_health', (args, call) =>
    invokeBackendAction('get_site_health', args, call),
  );
  actions.handle('create_and_publish_post', (args, call) =>
    invokeBackendAction('create_and_publish_post', args, call),
  );
  actions.handle('create_page_and_tag', (args, call) =>
    invokeBackendAction('create_page_and_tag', args, call),
  );
  actions.handle('update_site_branding', (args, call) =>
    invokeBackendAction('update_site_branding', args, call),
  );
  actions.handle('create_member', (args, call) =>
    invokeBackendAction('create_member', args, call),
  );
}

export { REGISTERED_ACTIONS };
