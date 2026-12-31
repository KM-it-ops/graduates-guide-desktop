import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const api = path.join(root, 'scripts', 'graduates-guide-desktop-api.mjs');
const fixture = path.join(root, 'fixtures', 'sanitized-vault');

const state = {
  vault: fixture,
  theme: 'dark',
};

function json(res, code, body) {
  const raw = JSON.stringify(body);
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(raw);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

function runEngine(command, args) {
  const result = spawnSync(process.execPath, [api, command, ...args], {
    env: { ...process.env, CAREER_OPS_VAULT: state.vault },
    encoding: 'utf8',
  });
  const text = (result.stdout || '').trim();
  try { return { code: result.status ?? 1, body: JSON.parse(text || '{}') }; }
  catch { return { code: 1, body: { error: result.stderr || text || 'Engine returned no JSON' } }; }
}

function safeFile(rel) {
  const vault = path.resolve(state.vault);
  const full = path.resolve(vault, rel);
  const prefix = vault.endsWith(path.sep) ? vault : vault + path.sep;
  if (full !== vault && !full.startsWith(prefix)) throw new Error('Path is outside the vault');
  return full;
}

export function previewMiddleware(req, res, next) {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (!url.pathname.startsWith('/api/gg/')) return next();

  const handle = async () => {
    if (url.pathname === '/api/gg/config' && req.method === 'GET') {
      return json(res, 200, {
        vault_path: state.vault,
        theme: state.theme,
        engine_version: 'preview',
        app_version: '0.1.0',
      });
    }
    if (url.pathname === '/api/gg/vault' && req.method === 'POST') {
      const body = await readBody(req);
      const nextVault = path.resolve(String(body.path || ''));
      if (!fs.existsSync(nextVault)) return json(res, 400, { error: 'Vault folder not found' });
      state.vault = nextVault;
      return json(res, 200, {
        vault_path: state.vault,
        theme: state.theme,
        engine_version: 'preview',
        app_version: '0.1.0',
      });
    }
    if (url.pathname === '/api/gg/theme' && req.method === 'POST') {
      const body = await readBody(req);
      state.theme = body.theme === 'light' ? 'light' : 'dark';
      return json(res, 200, {
        vault_path: state.vault,
        theme: state.theme,
        engine_version: 'preview',
        app_version: '0.1.0',
      });
    }
    if (url.pathname === '/api/gg/engine') {
      const command = url.searchParams.get('command') || '';
      const args = [];
      if (url.searchParams.get('arg')) args.push(url.searchParams.get('arg'));
      if (url.searchParams.get('arg2')) args.push(url.searchParams.get('arg2'));
      const result = runEngine(command, args);
      return json(res, result.code === 0 ? 200 : 400, result.body);
    }
    if (url.pathname === '/api/gg/file' && req.method === 'GET') {
      const full = safeFile(url.searchParams.get('path') || '');
      if (!fs.existsSync(full)) return json(res, 404, { error: 'File not found' });
      return json(res, 200, { content: fs.readFileSync(full, 'utf8') });
    }
    if (url.pathname === '/api/gg/file' && req.method === 'POST') {
      const body = await readBody(req);
      const rel = String(body.path || '');
      const allowed = /^(cv\.md|config\/profile\.yml|modes\/_profile\.md|vault\.json)$/.test(rel);
      if (!allowed) return json(res, 400, { error: 'That file cannot be written from the preview' });
      const full = safeFile(rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, String(body.content || ''));
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'Unknown preview route' });
  };

  handle().catch((err) => json(res, 500, { error: err instanceof Error ? err.message : 'Preview failed' }));
}
