import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Database as BunDatabase } from 'bun:sqlite';
import type { GhostService } from './ghost';

const BRIDGE_INTEGRATION_SLUG = 'dopame-studio-bridge';
const BRIDGE_INTEGRATION_NAME = 'Dopame Studio Bridge';

export class GhostBridgeError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'GhostBridgeError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface SiteBranding {
  title: string;
  description: string;
  accentColor: string;
  lang: string;
  url: string;
}

export interface CreatePostInput {
  title: string;
  content: string;
  tag?: string;
  tags?: string[];
  status?: 'published' | 'draft';
  generateImage?: boolean;
  excerpt?: string;
}

export interface CreatePageAndTagInput {
  pageTitle?: string;
  pageSlug?: string;
  pageContent?: string;
  tagName?: string;
  tagSlug?: string;
}

export interface UpdateBrandingInput {
  title?: string;
  description?: string;
  accentColor?: string;
}

export interface CreateMemberInput {
  name: string;
  email: string;
  note?: string;
  labels?: string[];
}

export interface DopameGhostBackupV1 {
  schema: 'dopame-ghost-backup/v1';
  exportedAt: string;
  site: {
    title: string;
    description: string;
    accentColor: string;
    lang: string;
  };
  tags: Array<{
    name: string;
    slug: string;
    description: string | null;
    accent_color: string | null;
  }>;
  pages: Array<{
    title: string;
    slug: string;
    status: string;
    html: string;
    custom_excerpt: string | null;
    feature_image: string | null;
    tags: string[];
    published_at: string | null;
  }>;
  posts: Array<{
    title: string;
    slug: string;
    status: string;
    html: string;
    custom_excerpt: string | null;
    feature_image: string | null;
    tags: string[];
    published_at: string | null;
  }>;
  members: Array<{
    name: string | null;
    email: string;
    note: string | null;
    labels: string[];
    subscribed: boolean;
  }>;
}

export interface BackupImportResult {
  valid: boolean;
  dryRun: boolean;
  created: {
    tags: number;
    pages: number;
    posts: number;
    members: number;
  };
  skipped: {
    tags: number;
    pages: number;
    posts: number;
    members: number;
  };
  errors: string[];
}

interface AdminApiKey {
  id: string;
  secret: string;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function mintAdminJwt(key: AdminApiKey): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: key.id }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iat: nowSec,
      exp: nowSec + 240,
      aud: '/admin/',
    }),
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', Buffer.from(key.secret, 'hex'))
    .update(signingInput)
    .digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

function generateObjectId(): string {
  // 24-hex ObjectId compatible with Ghost's bson-objectid schema
  const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0');
  const rand = crypto.randomBytes(8).toString('hex');
  return (ts + rand).slice(0, 24);
}

function sqliteTimestampNow(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

export function markdownOrTextToHtml(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '<p></p>';
  // If caller already passed HTML tags, preserve them safely
  if (/^<(p|h[1-6]|div|ul|ol|blockquote|pre|article|section)\b/i.test(trimmed)) {
    return trimmed;
  }

  const lines = trimmed.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let inList = false;
  let inCode = false;
  let codeLines: string[] = [];

  const closeList = () => {
    if (inList) {
      blocks.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      closeList();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        blocks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
        codeLines = [];
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    const t = line.trim();
    if (!t) {
      closeList();
      continue;
    }

    const hMatch = /^(#{1,3})\s+(.+)$/.exec(t);
    if (hMatch) {
      closeList();
      const level = hMatch[1].length;
      blocks.push(`<h${level}>${formatInlineMarkdown(hMatch[2])}</h${level}>`);
      continue;
    }

    const liMatch = /^[-*]\s+(.+)$/.exec(t);
    if (liMatch) {
      if (!inList) {
        blocks.push('<ul>');
        inList = true;
      }
      blocks.push(`<li>${formatInlineMarkdown(liMatch[1])}</li>`);
      continue;
    }

    const quoteMatch = /^>\s+(.+)$/.exec(t);
    if (quoteMatch) {
      closeList();
      blocks.push(`<blockquote><p>${formatInlineMarkdown(quoteMatch[1])}</p></blockquote>`);
      continue;
    }

    closeList();
    blocks.push(`<p>${formatInlineMarkdown(t)}</p>`);
  }

  closeList();
  if (inCode && codeLines.length > 0) {
    blocks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }

  return blocks.join('\n');
}

function slugify(text: string): string {
  const ascii = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii.length >= 2) {
    return ascii.slice(0, 80);
  }
  return `item-${crypto.randomBytes(4).toString('hex')}`;
}

function isValidHexColor(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return ['Ghost Publication'];
  const lines: string[] = [];
  let current = '';
  for (const ch of clean) {
    current += ch;
    const weight = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 2 : 1;
    // Approximate width tracking
    let curLen = 0;
    for (const c of current) {
      curLen += /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(c) ? 2 : 1;
    }
    if (curLen >= maxChars && (ch === ' ' || weight === 2)) {
      lines.push(current.trim());
      current = '';
      if (lines.length >= maxLines) break;
    }
  }
  if (current.trim() && lines.length < maxLines) {
    lines.push(current.trim());
  }
  return lines.slice(0, maxLines);
}

export class GhostApiBridge {
  private readonly ghost: GhostService;
  private cachedKey: AdminApiKey | null = null;
  private sharpFn: ((input: Buffer) => { png: () => { toBuffer: () => Promise<Buffer> } }) | null = null;

  constructor(ghost: GhostService) {
    this.ghost = ghost;
  }

  public clearKeyCache(): void {
    this.cachedKey = null;
  }

  private getSharp(): (input: Buffer) => { png: () => { toBuffer: () => Promise<Buffer> } } {
    if (!this.sharpFn) {
      const req = createRequire(path.join(this.ghost.getVendorDir(), 'package.json'));
      this.sharpFn = req('sharp');
    }
    return this.sharpFn!;
  }

  private async ensureReady(): Promise<number> {
    if (!this.ghost.isReady()) {
      await this.ghost.waitUntilReady(15_000);
    }
    const port = this.ghost.getPort();
    if (!this.ghost.isReady() || !port) {
      throw new GhostBridgeError('GHOST_NOT_READY', 'Ghost backend is still starting up', 503);
    }
    return port;
  }

  public async isSetupComplete(): Promise<boolean> {
    const port = await this.ensureReady();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/ghost/api/admin/authentication/setup/`, {
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const json = (await res.json()) as { setup?: Array<{ status?: boolean }> };
        if (typeof json?.setup?.[0]?.status === 'boolean') {
          return json.setup[0].status;
        }
      }
    } catch {
      // Fallback to SQLite check
    }
    return this.ghost.getHealthSnapshot().setupComplete;
  }

  private async ensureAdminApiKey(): Promise<AdminApiKey> {
    const setupDone = await this.isSetupComplete();
    if (!setupDone) {
      throw new GhostBridgeError(
        'SETUP_REQUIRED',
        'Ghost initial setup is not complete yet. Open /ghost/ to create the local owner account first.',
        409,
      );
    }

    if (this.cachedKey) {
      return this.cachedKey;
    }

    const dbPath = this.ghost.getDbPath();
    const db = new BunDatabase(dbPath, { readonly: false, create: false });
    try {
      db.exec('PRAGMA busy_timeout = 5000;');

      const activeOwner = db
        .prepare(
          `SELECT u.id
           FROM users u
           INNER JOIN roles_users ru ON ru.user_id = u.id
           INNER JOIN roles r ON r.id = ru.role_id
           WHERE u.status = 'active' AND r.name IN ('Owner', 'Administrator')
           ORDER BY CASE WHEN r.name = 'Owner' THEN 0 ELSE 1 END
           LIMIT 1`,
        )
        .get() as { id: string } | null;

      if (!activeOwner?.id) {
        throw new GhostBridgeError(
          'SETUP_REQUIRED',
          'No active Ghost owner/administrator account exists yet.',
          409,
        );
      }

      const existing = db
        .prepare(
          `SELECT ak.id, ak.secret, ak.user_id
           FROM api_keys ak
           INNER JOIN integrations i ON i.id = ak.integration_id
           WHERE i.slug = ? AND ak.type = 'admin'
           LIMIT 1`,
        )
        .get(BRIDGE_INTEGRATION_SLUG) as (AdminApiKey & { user_id: string | null }) | null;

      if (existing?.id && existing?.secret) {
        if (!existing.user_id) {
          db.prepare(`UPDATE api_keys SET user_id = ?, updated_at = ? WHERE id = ?`).run(
            activeOwner.id,
            sqliteTimestampNow(),
            existing.id,
          );
        }
        this.cachedKey = { id: existing.id, secret: existing.secret };
        return this.cachedKey;
      }

      const roleRow = db
        .prepare(`SELECT id FROM roles WHERE name = 'Admin Integration' LIMIT 1`)
        .get() as { id: string } | null;

      if (!roleRow?.id) {
        throw new GhostBridgeError(
          'ADMIN_ROLE_MISSING',
          'Ghost Admin Integration role was not found in SQLite.',
          500,
        );
      }

      const now = sqliteTimestampNow();
      let integrationRow = db
        .prepare(`SELECT id FROM integrations WHERE slug = ? LIMIT 1`)
        .get(BRIDGE_INTEGRATION_SLUG) as { id: string } | null;

      let integrationId: string;
      if (integrationRow?.id) {
        integrationId = integrationRow.id;
      } else {
        integrationId = generateObjectId();
        db.prepare(
          `INSERT INTO integrations (id, type, name, slug, icon_image, description, created_at, updated_at)
           VALUES (?, 'custom', ?, ?, NULL, ?, ?, ?)`,
        ).run(
          integrationId,
          BRIDGE_INTEGRATION_NAME,
          BRIDGE_INTEGRATION_SLUG,
          'Local Dopame OS Publishing Studio & Agent Actions Bridge',
          now,
          now,
        );
      }

      const keyId = generateObjectId();
      const secret = crypto.randomBytes(32).toString('hex');
      db.prepare(
        `INSERT INTO api_keys (id, type, secret, role_id, integration_id, user_id, last_seen_at, last_seen_version, created_at, updated_at)
         VALUES (?, 'admin', ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      ).run(keyId, secret, roleRow.id, integrationId, activeOwner.id, now, now);

      this.cachedKey = { id: keyId, secret };
      return this.cachedKey;
    } finally {
      try {
        db.close(false);
      } catch {
        // ignore
      }
    }
  }

  private async adminFetch(apiPath: string, init: RequestInit = {}): Promise<Response> {
    const port = await this.ensureReady();
    const key = await this.ensureAdminApiKey();
    const token = mintAdminJwt(key);
    const publicUrl = new URL(this.ghost.getPublicUrl());

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Ghost ${token}`);
    headers.set('Accept-Version', 'v6.0');
    headers.set('Host', publicUrl.host);
    headers.set('X-Forwarded-Host', publicUrl.host);
    headers.set('X-Forwarded-Proto', publicUrl.protocol.replace(':', '') || 'http');

    const url = `http://127.0.0.1:${port}/ghost/api/admin${apiPath}`;
    let res = await fetch(url, { ...init, headers });

    // If Ghost rotated or cleared the key, retry once with a fresh lookup
    if (res.status === 401) {
      this.cachedKey = null;
      const retryKey = await this.ensureAdminApiKey();
      headers.set('Authorization', `Ghost ${mintAdminJwt(retryKey)}`);
      res = await fetch(url, { ...init, headers });
    }
    return res;
  }

  private async adminJson<T>(apiPath: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && typeof init.body === 'string' && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    const res = await this.adminFetch(apiPath, { ...init, headers });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const ghostErr = (parsed as { errors?: Array<{ message?: string; context?: string }> } | null)
        ?.errors?.[0];
      const msg = [ghostErr?.message, ghostErr?.context].filter(Boolean).join(' — ') || text || `Ghost Admin API error (${res.status})`;
      throw new GhostBridgeError('GHOST_API_ERROR', msg, res.status >= 400 && res.status < 600 ? res.status : 502);
    }

    return parsed as T;
  }

  public async generateCoverPngBuffer(opts: {
    title: string;
    subtitle?: string;
    accentColor?: string;
  }): Promise<Buffer> {
    const accent = opts.accentColor && isValidHexColor(opts.accentColor) ? opts.accentColor : '#2563EB';
    const titleLines = wrapLines(opts.title, 26, 3);
    const subtitle = (opts.subtitle || 'Ghost Publishing Studio • Local-First Edition').slice(0, 64);

    const titleTspans = titleLines
      .map(
        (line, idx) =>
          `<tspan x="84" dy="${idx === 0 ? 0 : 72}">${escapeXml(line)}</tspan>`,
      )
      .join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="55%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="${escapeXml(accent)}"/>
    </linearGradient>
    <radialGradient id="glow" cx="85%" cy="18%" r="52%">
      <stop offset="0%" stop-color="${escapeXml(accent)}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${escapeXml(accent)}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect x="52" y="52" width="1096" height="526" rx="24" fill="#ffffff" fill-opacity="0.06" stroke="#ffffff" stroke-opacity="0.16" stroke-width="2"/>
  <rect x="84" y="96" width="12" height="44" rx="6" fill="${escapeXml(accent)}"/>
  <text x="114" y="128" fill="#e2e8f0" font-family="DejaVu Sans, Helvetica, Arial, sans-serif" font-size="24" font-weight="600" letter-spacing="1.2">${escapeXml(subtitle)}</text>
  <text x="84" y="250" fill="#ffffff" font-family="DejaVu Sans, Helvetica, Arial, sans-serif" font-size="56" font-weight="700">${titleTspans}</text>
  <rect x="84" y="492" width="220" height="6" rx="3" fill="${escapeXml(accent)}"/>
  <text x="84" y="538" fill="#cbd5e1" font-family="DejaVu Sans, Helvetica, Arial, sans-serif" font-size="22">Dopame OS • SQLite Local Publishing</text>
</svg>`;

    const sharp = this.getSharp();
    return sharp(Buffer.from(svg, 'utf8')).png().toBuffer();
  }

  public async uploadCoverImage(title: string, subtitle?: string, accentColor?: string): Promise<string> {
    const png = await this.generateCoverPngBuffer({ title, subtitle, accentColor });
    const form = new FormData();
    const filename = `cover-${slugify(title).slice(0, 32)}-${Date.now()}.png`;
    form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), filename);
    form.append('purpose', 'image');

    const res = await this.adminFetch('/images/upload/', {
      method: 'POST',
      body: form,
    });
    const text = await res.text();
    let parsed: { images?: Array<{ url?: string }>; errors?: Array<{ message?: string }> } | null = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    if (!res.ok || !parsed?.images?.[0]?.url) {
      throw new GhostBridgeError(
        'IMAGE_UPLOAD_FAILED',
        parsed?.errors?.[0]?.message || text || `Image upload failed (${res.status})`,
        502,
      );
    }
    return parsed.images[0].url;
  }

  public async getBranding(): Promise<SiteBranding> {
    const data = await this.adminJson<{
      settings: Array<{ key: string; value: string | null }>;
    }>('/settings/');
    const map = new Map<string, string>();
    for (const s of data.settings || []) {
      map.set(s.key, s.value ?? '');
    }
    return {
      title: map.get('title') || 'Ghost',
      description: map.get('description') || '',
      accentColor: map.get('accent_color') || '#FF1A75',
      lang: map.get('locale') || 'en',
      url: this.ghost.getPublicUrl(),
    };
  }

  public async updateSiteBranding(input: UpdateBrandingInput): Promise<SiteBranding> {
    const settingsToUpdate: Array<{ key: string; value: string }> = [];

    if (input.title !== undefined) {
      if (typeof input.title !== 'string' || !input.title.trim()) {
        throw new GhostBridgeError('INVALID_INPUT', 'Site title must be a non-empty string.', 400);
      }
      settingsToUpdate.push({ key: 'title', value: input.title.trim().slice(0, 150) });
    }

    if (input.description !== undefined) {
      if (typeof input.description !== 'string') {
        throw new GhostBridgeError('INVALID_INPUT', 'Site description must be a string.', 400);
      }
      settingsToUpdate.push({ key: 'description', value: input.description.trim().slice(0, 200) });
    }

    if (input.accentColor !== undefined) {
      if (typeof input.accentColor !== 'string' || !isValidHexColor(input.accentColor.trim())) {
        throw new GhostBridgeError(
          'INVALID_ACCENT_COLOR',
          'accentColor must be a 6-digit hex color matching ^#[0-9a-fA-F]{6}$ (e.g. #2563EB).',
          400,
        );
      }
      settingsToUpdate.push({ key: 'accent_color', value: input.accentColor.trim().toUpperCase() });
    }

    if (settingsToUpdate.length === 0) {
      throw new GhostBridgeError(
        'INVALID_INPUT',
        'Provide at least one field to update: title, description, or accentColor.',
        400,
      );
    }

    await this.adminJson('/settings/', {
      method: 'PUT',
      body: JSON.stringify({ settings: settingsToUpdate }),
    });

    return this.getBranding();
  }

  public async createAndPublishPost(input: CreatePostInput): Promise<{
    id: string;
    title: string;
    slug: string;
    status: string;
    url: string;
    editorUrl: string;
    featureImage: string | null;
    tags: string[];
  }> {
    if (!input || typeof input.title !== 'string' || !input.title.trim()) {
      throw new GhostBridgeError('INVALID_INPUT', 'Post title is required and must be non-empty.', 400);
    }
    if (typeof input.content !== 'string' || !input.content.trim()) {
      throw new GhostBridgeError('INVALID_INPUT', 'Post content is required and must be non-empty.', 400);
    }
    const status = input.status ?? 'published';
    if (status !== 'published' && status !== 'draft') {
      throw new GhostBridgeError('INVALID_INPUT', 'status must be "published" or "draft".', 400);
    }

    const title = input.title.trim();
    const html = markdownOrTextToHtml(input.content);

    const tagNames: string[] = [];
    if (typeof input.tag === 'string' && input.tag.trim()) {
      tagNames.push(...input.tag.split(',').map((s) => s.trim()).filter(Boolean));
    }
    if (Array.isArray(input.tags)) {
      for (const t of input.tags) {
        if (typeof t === 'string' && t.trim()) {
          tagNames.push(t.trim());
        }
      }
    }
    const uniqueTags = Array.from(new Set(tagNames));

    let featureImage: string | null = null;
    if (input.generateImage) {
      let accent = '#2563EB';
      try {
        const branding = await this.getBranding();
        accent = branding.accentColor;
      } catch {
        // default accent
      }
      featureImage = await this.uploadCoverImage(
        title,
        uniqueTags[0] ? `#${uniqueTags[0]} • Ghost Studio` : 'Ghost Publishing Studio',
        accent,
      );
    }

    const postPayload: Record<string, unknown> = {
      title,
      html,
      status,
      tags: uniqueTags.map((name) => ({ name })),
    };
    if (featureImage) {
      postPayload.feature_image = featureImage;
      postPayload.feature_image_alt = `${title} cover image`;
    }
    if (typeof input.excerpt === 'string' && input.excerpt.trim()) {
      postPayload.custom_excerpt = input.excerpt.trim().slice(0, 300);
    }

    const res = await this.adminJson<{
      posts: Array<{
        id: string;
        title: string;
        slug: string;
        status: string;
        url: string;
        feature_image: string | null;
        tags?: Array<{ name: string }>;
      }>;
    }>('/posts/?source=html', {
      method: 'POST',
      body: JSON.stringify({ posts: [postPayload] }),
    });

    const created = res.posts[0];
    return {
      id: created.id,
      title: created.title,
      slug: created.slug,
      status: created.status,
      url: created.status === 'published' ? `/${created.slug}/` : `/ghost/#/editor/post/${created.id}`,
      editorUrl: `/ghost/#/editor/post/${created.id}`,
      featureImage: created.feature_image ?? null,
      tags: (created.tags || []).map((t) => t.name),
    };
  }

  public async createPageAndTag(input: CreatePageAndTagInput): Promise<{
    tag: { id: string; name: string; slug: string; existed: boolean } | null;
    page: { id: string; title: string; slug: string; url: string; editorUrl: string } | null;
  }> {
    const hasTag = typeof input?.tagName === 'string' && input.tagName.trim().length > 0;
    const hasPage = typeof input?.pageTitle === 'string' && input.pageTitle.trim().length > 0;

    if (!hasTag && !hasPage) {
      throw new GhostBridgeError(
        'INVALID_INPUT',
        'Provide at least one of pageTitle or tagName.',
        400,
      );
    }

    let tagResult: { id: string; name: string; slug: string; existed: boolean } | null = null;
    if (hasTag) {
      const name = input.tagName!.trim();
      const slug = input.tagSlug?.trim() ? slugify(input.tagSlug.trim()) : slugify(name);

      // Check existing tag by slug first so calls are cleanly idempotent
      const existingTags = await this.adminJson<{
        tags: Array<{ id: string; name: string; slug: string }>;
      }>('/tags/?limit=all');
      const found = (existingTags.tags || []).find((t) => t.slug === slug);
      if (found) {
        tagResult = { id: found.id, name: found.name, slug: found.slug, existed: true };
      } else {
        const createdTag = await this.adminJson<{
          tags: Array<{ id: string; name: string; slug: string }>;
        }>('/tags/', {
          method: 'POST',
          body: JSON.stringify({
            tags: [{ name, slug }],
          }),
        });
        const t = createdTag.tags[0];
        tagResult = { id: t.id, name: t.name, slug: t.slug, existed: false };
      }
    }

    let pageResult: { id: string; title: string; slug: string; url: string; editorUrl: string } | null = null;
    if (hasPage) {
      const title = input.pageTitle!.trim();
      const slug = input.pageSlug?.trim() ? slugify(input.pageSlug.trim()) : slugify(title);
      const html = markdownOrTextToHtml(
        input.pageContent?.trim() || `# ${title}\n\nPublished locally via Ghost Publishing Studio.`,
      );
      const pagePayload: Record<string, unknown> = {
        title,
        slug,
        html,
        status: 'published',
      };
      if (tagResult) {
        pagePayload.tags = [{ name: tagResult.name }];
      }
      const createdPage = await this.adminJson<{
        pages: Array<{ id: string; title: string; slug: string }>;
      }>('/pages/?source=html', {
        method: 'POST',
        body: JSON.stringify({ pages: [pagePayload] }),
      });
      const p = createdPage.pages[0];
      pageResult = {
        id: p.id,
        title: p.title,
        slug: p.slug,
        url: `/${p.slug}/`,
        editorUrl: `/ghost/#/editor/page/${p.id}`,
      };
    }

    return { tag: tagResult, page: pageResult };
  }

  public async createMember(input: CreateMemberInput): Promise<{
    id: string;
    name: string;
    email: string;
    note: string | null;
    labels: string[];
  }> {
    if (!input || typeof input.name !== 'string' || !input.name.trim()) {
      throw new GhostBridgeError('INVALID_INPUT', 'Member name is required and must be non-empty.', 400);
    }
    if (typeof input.email !== 'string' || !isValidEmail(input.email)) {
      throw new GhostBridgeError('INVALID_EMAIL', 'A valid email address is required.', 400);
    }

    const labels = Array.isArray(input.labels)
      ? input.labels
          .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
          .map((l) => ({ name: l.trim() }))
      : [];

    const payload: Record<string, unknown> = {
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      subscribed: true,
    };
    if (typeof input.note === 'string' && input.note.trim()) {
      payload.note = input.note.trim().slice(0, 500);
    }
    if (labels.length > 0) {
      payload.labels = labels;
    }

    const res = await this.adminJson<{
      members: Array<{
        id: string;
        name: string;
        email: string;
        note: string | null;
        labels?: Array<{ name: string }>;
      }>;
    }>('/members/', {
      method: 'POST',
      body: JSON.stringify({ members: [payload] }),
    });

    const m = res.members[0];
    return {
      id: m.id,
      name: m.name,
      email: m.email,
      note: m.note ?? null,
      labels: (m.labels || []).map((l) => l.name),
    };
  }

  public async exportBackupJson(): Promise<DopameGhostBackupV1> {
    const [branding, tagsRes, postsRes, pagesRes, membersRes] = await Promise.all([
      this.getBranding(),
      this.adminJson<{
        tags: Array<{
          name: string;
          slug: string;
          description: string | null;
          accent_color: string | null;
        }>;
      }>('/tags/?limit=all'),
      this.adminJson<{
        posts: Array<{
          title: string;
          slug: string;
          status: string;
          html: string | null;
          custom_excerpt: string | null;
          feature_image: string | null;
          tags?: Array<{ name: string }>;
          published_at: string | null;
        }>;
      }>('/posts/?limit=all&formats=html&include=tags'),
      this.adminJson<{
        pages: Array<{
          title: string;
          slug: string;
          status: string;
          html: string | null;
          custom_excerpt: string | null;
          feature_image: string | null;
          tags?: Array<{ name: string }>;
          published_at: string | null;
        }>;
      }>('/pages/?limit=all&formats=html&include=tags'),
      this.adminJson<{
        members: Array<{
          name: string | null;
          email: string;
          note: string | null;
          subscribed: boolean;
          labels?: Array<{ name: string }>;
        }>;
      }>('/members/?limit=all&include=labels'),
    ]);

    return {
      schema: 'dopame-ghost-backup/v1',
      exportedAt: new Date().toISOString(),
      site: {
        title: branding.title,
        description: branding.description,
        accentColor: branding.accentColor,
        lang: branding.lang,
      },
      tags: (tagsRes.tags || []).map((t) => ({
        name: t.name,
        slug: t.slug,
        description: t.description ?? null,
        accent_color: t.accent_color ?? null,
      })),
      pages: (pagesRes.pages || []).map((p) => ({
        title: p.title,
        slug: p.slug,
        status: p.status,
        html: p.html ?? '',
        custom_excerpt: p.custom_excerpt ?? null,
        feature_image: p.feature_image ?? null,
        tags: (p.tags || []).map((t) => t.name),
        published_at: p.published_at ?? null,
      })),
      posts: (postsRes.posts || []).map((p) => ({
        title: p.title,
        slug: p.slug,
        status: p.status,
        html: p.html ?? '',
        custom_excerpt: p.custom_excerpt ?? null,
        feature_image: p.feature_image ?? null,
        tags: (p.tags || []).map((t) => t.name),
        published_at: p.published_at ?? null,
      })),
      members: (membersRes.members || []).map((m) => ({
        name: m.name ?? null,
        email: m.email,
        note: m.note ?? null,
        labels: (m.labels || []).map((l) => l.name),
        subscribed: Boolean(m.subscribed),
      })),
    };
  }

  public async exportMarkdownArchive(): Promise<string> {
    const snap = await this.exportBackupJson();
    const stripTags = (html: string) =>
      html
        .replace(/<\/(p|h[1-6]|li|blockquote|div|pre)>/gi, '\n\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    const parts: string[] = [
      '---',
      `schema: ${snap.schema}`,
      `exported_at: ${snap.exportedAt}`,
      `site_title: ${JSON.stringify(snap.site.title)}`,
      `site_description: ${JSON.stringify(snap.site.description)}`,
      `accent_color: ${JSON.stringify(snap.site.accentColor)}`,
      `counts: { posts: ${snap.posts.length}, pages: ${snap.pages.length}, tags: ${snap.tags.length}, members: ${snap.members.length} }`,
      '---',
      '',
      `# ${snap.site.title} — Ghost Archive`,
      '',
      snap.site.description ? `> ${snap.site.description}` : '',
      '',
      `## Tags (${snap.tags.length})`,
      ...snap.tags.map((t) => `- **${t.name}** (\`${t.slug}\`)${t.description ? ` — ${t.description}` : ''}`),
      '',
      `## Posts (${snap.posts.length})`,
    ];

    for (const p of snap.posts) {
      parts.push(
        '',
        `### ${p.title}`,
        `- Slug: \`${p.slug}\` | Status: \`${p.status}\`${p.tags.length ? ` | Tags: ${p.tags.join(', ')}` : ''}`,
        '',
        stripTags(p.html) || '_(empty)_',
      );
    }

    parts.push('', `## Pages (${snap.pages.length})`);
    for (const pg of snap.pages) {
      parts.push(
        '',
        `### ${pg.title}`,
        `- Slug: \`${pg.slug}\` | Status: \`${pg.status}\``,
        '',
        stripTags(pg.html) || '_(empty)_',
      );
    }

    parts.push(
      '',
      `## Members (${snap.members.length})`,
      ...snap.members.map(
        (m) =>
          `- ${m.name || '(Unnamed)'} <${m.email}>${m.labels.length ? ` [${m.labels.join(', ')}]` : ''}`,
      ),
      '',
    );

    return parts.join('\n');
  }

  public async importBackupJson(rawPayload: unknown, dryRun = false): Promise<BackupImportResult> {
    if (!rawPayload || typeof rawPayload !== 'object') {
      throw new GhostBridgeError('INVALID_BACKUP', 'Backup payload must be a JSON object.', 400);
    }
    const payload = rawPayload as Partial<DopameGhostBackupV1>;
    if (payload.schema !== 'dopame-ghost-backup/v1') {
      throw new GhostBridgeError(
        'INVALID_BACKUP_SCHEMA',
        'Backup JSON must declare "schema": "dopame-ghost-backup/v1".',
        400,
      );
    }

    const tags = Array.isArray(payload.tags) ? payload.tags : [];
    const pages = Array.isArray(payload.pages) ? payload.pages : [];
    const posts = Array.isArray(payload.posts) ? payload.posts : [];
    const members = Array.isArray(payload.members) ? payload.members : [];

    const result: BackupImportResult = {
      valid: true,
      dryRun,
      created: { tags: 0, pages: 0, posts: 0, members: 0 },
      skipped: { tags: 0, pages: 0, posts: 0, members: 0 },
      errors: [],
    };

    const [existingTagsRes, existingPagesRes, existingPostsRes, existingMembersRes] =
      await Promise.all([
        this.adminJson<{ tags: Array<{ slug: string }> }>('/tags/?limit=all'),
        this.adminJson<{ pages: Array<{ slug: string }> }>('/pages/?limit=all'),
        this.adminJson<{ posts: Array<{ slug: string }> }>('/posts/?limit=all'),
        this.adminJson<{ members: Array<{ email: string }> }>('/members/?limit=all'),
      ]);

    const existingTagSlugs = new Set((existingTagsRes.tags || []).map((t) => t.slug.toLowerCase()));
    const existingPageSlugs = new Set((existingPagesRes.pages || []).map((p) => p.slug.toLowerCase()));
    const existingPostSlugs = new Set((existingPostsRes.posts || []).map((p) => p.slug.toLowerCase()));
    const existingEmails = new Set(
      (existingMembersRes.members || []).map((m) => m.email.toLowerCase()),
    );

    for (const tag of tags) {
      if (!tag?.name || typeof tag.name !== 'string') continue;
      const slug = (tag.slug && typeof tag.slug === 'string' ? tag.slug : slugify(tag.name)).toLowerCase();
      if (existingTagSlugs.has(slug)) {
        result.skipped.tags += 1;
        continue;
      }
      if (dryRun) {
        result.created.tags += 1;
        existingTagSlugs.add(slug);
        continue;
      }
      try {
        await this.adminJson('/tags/', {
          method: 'POST',
          body: JSON.stringify({
            tags: [
              {
                name: tag.name.trim(),
                slug,
                description: tag.description ?? undefined,
                accent_color:
                  tag.accent_color && isValidHexColor(tag.accent_color)
                    ? tag.accent_color
                    : undefined,
              },
            ],
          }),
        });
        existingTagSlugs.add(slug);
        result.created.tags += 1;
      } catch (err) {
        result.errors.push(`tag:${slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    for (const page of pages) {
      if (!page?.title || typeof page.title !== 'string') continue;
      const slug = (page.slug && typeof page.slug === 'string' ? page.slug : slugify(page.title)).toLowerCase();
      if (existingPageSlugs.has(slug)) {
        result.skipped.pages += 1;
        continue;
      }
      if (dryRun) {
        result.created.pages += 1;
        existingPageSlugs.add(slug);
        continue;
      }
      try {
        await this.adminJson('/pages/?source=html', {
          method: 'POST',
          body: JSON.stringify({
            pages: [
              {
                title: page.title.trim(),
                slug,
                status: page.status === 'draft' ? 'draft' : 'published',
                html: markdownOrTextToHtml(page.html || `<p>${escapeHtml(page.title)}</p>`),
                custom_excerpt: page.custom_excerpt ?? undefined,
                tags: Array.isArray(page.tags)
                  ? page.tags.filter((t) => typeof t === 'string' && t.trim()).map((name) => ({ name }))
                  : [],
              },
            ],
          }),
        });
        existingPageSlugs.add(slug);
        result.created.pages += 1;
      } catch (err) {
        result.errors.push(`page:${slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    for (const post of posts) {
      if (!post?.title || typeof post.title !== 'string') continue;
      const slug = (post.slug && typeof post.slug === 'string' ? post.slug : slugify(post.title)).toLowerCase();
      if (existingPostSlugs.has(slug)) {
        result.skipped.posts += 1;
        continue;
      }
      if (dryRun) {
        result.created.posts += 1;
        existingPostSlugs.add(slug);
        continue;
      }
      try {
        await this.adminJson('/posts/?source=html', {
          method: 'POST',
          body: JSON.stringify({
            posts: [
              {
                title: post.title.trim(),
                slug,
                status: post.status === 'draft' ? 'draft' : 'published',
                html: markdownOrTextToHtml(post.html || `<p>${escapeHtml(post.title)}</p>`),
                custom_excerpt: post.custom_excerpt ?? undefined,
                tags: Array.isArray(post.tags)
                  ? post.tags.filter((t) => typeof t === 'string' && t.trim()).map((name) => ({ name }))
                  : [],
              },
            ],
          }),
        });
        existingPostSlugs.add(slug);
        result.created.posts += 1;
      } catch (err) {
        result.errors.push(`post:${slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    for (const member of members) {
      if (!member?.email || typeof member.email !== 'string' || !isValidEmail(member.email)) {
        continue;
      }
      const email = member.email.trim().toLowerCase();
      if (existingEmails.has(email)) {
        result.skipped.members += 1;
        continue;
      }
      if (dryRun) {
        result.created.members += 1;
        existingEmails.add(email);
        continue;
      }
      try {
        await this.adminJson('/members/', {
          method: 'POST',
          body: JSON.stringify({
            members: [
              {
                name: member.name?.trim() || email.split('@')[0],
                email,
                note: member.note ?? undefined,
                subscribed: member.subscribed !== false,
                labels: Array.isArray(member.labels)
                  ? member.labels
                      .filter((l) => typeof l === 'string' && l.trim())
                      .map((name) => ({ name }))
                  : [],
              },
            ],
          }),
        });
        existingEmails.add(email);
        result.created.members += 1;
      } catch (err) {
        result.errors.push(`member:${email}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return result;
  }
}
