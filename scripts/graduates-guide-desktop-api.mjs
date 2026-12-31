#!/usr/bin/env node
/**
 * Desktop engine API. The Tauri shell and the browser preview both call this.
 * Reads and writes stay inside CAREER_OPS_VAULT. No network.
 */
import fs from 'node:fs';
import path from 'node:path';

const vault = process.env.CAREER_OPS_VAULT || '';
const command = process.argv[2] || '';
const args = process.argv.slice(3);

function fail(message, code = 1) {
  process.stdout.write(JSON.stringify({ ok: false, error: message }) + '\n');
  process.exit(code);
}

function vaultRoot() {
  if (!vault) fail('CAREER_OPS_VAULT is not set');
  const root = path.resolve(vault);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) fail(`Vault not found: ${root}`);
  return root;
}

function inside(root, rel) {
  const full = path.resolve(root, rel);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (full !== root && !full.startsWith(prefix)) fail('Path is outside the vault');
  return full;
}

function read(root, rel) {
  const full = inside(root, rel);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
}

function latestDaily(root) {
  const dir = path.join(root, 'data');
  if (!fs.existsSync(dir)) return null;
  const names = fs.readdirSync(dir).filter((name) => /^daily-mission-\d{4}-\d{2}-\d{2}\.md$/.test(name)).sort();
  return names.length ? path.join('data', names[names.length - 1]) : null;
}

function field(block, label) {
  const match = block.match(new RegExp(`\\*\\*${label}\\*\\*\\s*\\|\\s*([^|]+)\\|`));
  return match ? match[1].trim() : '';
}

function scriptPaths(text, root) {
  const found = new Set();
  for (const match of text.matchAll(/`([^`]+\.md)`/g)) found.add(match[1].replace(/\\/g, '/'));
  for (const match of text.matchAll(/\(([^)]+\.md)\)/g)) found.add(match[1].replace(/\\/g, '/'));
  return [...found].filter((rel) => {
    try { return fs.existsSync(inside(root, rel)); } catch { return false; }
  });
}

function parseDaily(root) {
  const rel = latestDaily(root);
  if (!rel) {
    return { ok: true, date: new Date().toISOString().slice(0, 10), oneThing: '', path: '', missions: [] };
  }
  const text = read(root, rel);
  const one = text.match(/If you only do one thing:\*\*\s*(.+)/);
  const missions = [];
  const blocks = text.split(/^### Mission /m).slice(1);
  for (const block of blocks) {
    const head = block.match(/^(\d+)\s+[—-]\s+(.+?)(?:\s+\(([^)]+)\))?\s*$/m);
    if (!head) continue;
    const action = field(block, 'Action');
    missions.push({
      priority: Number(head[1]),
      title: head[2].trim(),
      time: (head[3] || '').trim(),
      who: field(block, 'Who'),
      action,
      done: field(block, 'Done when'),
      scriptPaths: scriptPaths(action, root),
    });
  }
  const dateMatch = rel.match(/(\d{4}-\d{2}-\d{2})/);
  return {
    ok: true,
    date: dateMatch ? dateMatch[1] : '',
    oneThing: one ? one[1].trim() : (missions[0]?.title || ''),
    path: rel.replace(/\\/g, '/'),
    missions: missions.slice(0, 5),
  };
}

function splitRow(line) {
  return line.split('|').slice(1, -1).map((cell) => cell.trim());
}

function packLinks(notes, root) {
  const links = [];
  for (const match of notes.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const raw = match[1].replace(/\\/g, '/');
    const rel = raw.startsWith('../') ? raw.slice(3) : raw;
    try {
      if (fs.existsSync(inside(root, rel))) links.push(rel);
    } catch { /* a link that leaves the vault is dropped */ }
  }
  return links;
}

function parseQueue(root) {
  const text = read(root, 'data/applications.md');
  const entries = [];
  for (const line of text.split('\n')) {
    if (!/^\|\s*\d+\s*\|/.test(line)) continue;
    const cells = splitRow(line);
    if (cells.length < 9 || cells[0] === '#') continue;
    const score = cells[4] || '';
    const scoreNum = Number.parseFloat(score);
    const notes = cells[8] || '';
    entries.push({
      num: Number(cells[0]),
      date: cells[1] || '',
      company: cells[2] || '',
      role: cells[3] || '',
      score,
      status: cells[5] || '',
      notes,
      scoreNum: Number.isFinite(scoreNum) ? scoreNum : 0,
      packLinks: packLinks(notes, root),
    });
  }
  entries.sort((a, b) => b.scoreNum - a.scoreNum || a.num - b.num);
  return { ok: true, entries, count: entries.length };
}

function parseParts(content) {
  const parts = [];
  let current = null;
  let buffer = [];
  const flush = () => {
    if (current) parts.push({ ...current, content: buffer.join('\n').trim() });
  };
  for (const line of content.split('\n')) {
    const match = line.match(/^(#{1,2})\s*(?:PART|Part)\s+(\d+)\s*[—–-]?\s*(.*)$/i);
    if (match) {
      flush();
      current = { num: Number(match[2]), title: (match[3] || '').trim() || `Part ${match[2]}` };
      buffer = [];
    } else if (current) buffer.push(line);
  }
  flush();
  if (!parts.length) return [{ num: 0, title: 'Document', content: content.trim() }];
  return parts;
}

function packMeta(root, rel) {
  if (!rel) return { ok: false, error: 'pack path missing' };
  const full = inside(root, rel);
  if (!fs.existsSync(full)) return { ok: false, path: rel, name: path.basename(rel), meta: {}, parts: [], error: 'Pack not found' };
  const content = fs.readFileSync(full, 'utf8');
  const partsFull = parseParts(content);
  return {
    ok: true,
    path: rel.replace(/\\/g, '/'),
    name: path.basename(rel),
    meta: {},
    parts: partsFull.map((part) => ({ num: part.num, title: part.title })),
    content,
    partsFull,
  };
}

function followupScript(root, company) {
  const dir = path.join(root, 'interview-prep');
  if (!fs.existsSync(dir)) return '';
  const slug = company.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const names = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith('.md'));
  const exact = names.find((name) => name.toLowerCase() === `${slug}-followup.md`);
  if (exact) return `interview-prep/${exact}`;
  const loose = names.find((name) => name.toLowerCase().includes(slug) && name.toLowerCase().includes('followup'));
  return loose ? `interview-prep/${loose}` : '';
}

function followups(root) {
  const queue = parseQueue(root).entries.filter((entry) => /interview|applied|follow/i.test(entry.status));
  return {
    entries: queue.map((entry) => ({
      num: entry.num,
      company: entry.company,
      role: entry.role,
      urgency: entry.status,
      scriptPath: followupScript(root, entry.company),
    })),
  };
}

function updateNote(root, numText, notes) {
  const num = Number(numText);
  if (!Number.isInteger(num) || num < 1) fail('Note update needs an existing row number');
  const file = inside(root, 'data/applications.md');
  if (!fs.existsSync(file)) fail('applications.md is missing');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  let found = false;
  const next = lines.map((line) => {
    if (!new RegExp(`^\\|\\s*${num}\\s*\\|`).test(line)) return line;
    const cells = splitRow(line);
    if (cells.length < 9) return line;
    cells[8] = notes;
    found = true;
    return `| ${cells.join(' | ')} |`;
  });
  if (!found) fail(`No application row ${num}`);
  fs.writeFileSync(file, next.join('\n'));
  return { ok: true, num, notes };
}

function health(root) {
  const missing = ['data/applications.md', 'cv.md'].filter((rel) => !fs.existsSync(path.join(root, rel)));
  return {
    ok: missing.length === 0,
    vault: root,
    engine: 'graduates-guide-desktop-api',
    doctor: { onboardingNeeded: missing.length > 0, missing, warnings: [] },
    verify: { ok: missing.length === 0, errors: missing.map((rel) => `Missing ${rel}`), warnings: [] },
  };
}

const root = vaultRoot();
let result;
if (command === 'health') result = health(root);
else if (command === 'daily') result = parseDaily(root);
else if (command === 'queue') result = parseQueue(root);
else if (command === 'pack-meta') result = packMeta(root, args[0] || '');
else if (command === 'followups') result = followups(root);
else if (command === 'tracker-update-note') result = updateNote(root, args[0] || '', args.slice(1).join(' '));
else fail(`Unknown command: ${command || '(none)'}`);

if (result && result.ok === false) {
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exit(1);
}
process.stdout.write(JSON.stringify(result) + '\n');
