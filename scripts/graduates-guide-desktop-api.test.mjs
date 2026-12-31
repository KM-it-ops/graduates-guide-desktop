import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const api = path.join(root, 'scripts', 'graduates-guide-desktop-api.mjs');
const vault = path.join(root, 'fixtures', 'sanitized-vault');

function run(command, args = []) {
  const result = spawnSync(process.execPath, [api, command, ...args], {
    env: { ...process.env, CAREER_OPS_VAULT: vault },
    encoding: 'utf8',
  });
  return { code: result.status, body: JSON.parse(result.stdout) };
}

describe('graduates-guide desktop API', () => {
  it('reads the sample vault for Today and Queue', () => {
    const daily = run('daily');
    expect(daily.code).toBe(0);
    expect(daily.body.missions.length).toBeGreaterThan(0);
    expect(daily.body.oneThing).toMatch(/Sample Bank/);

    const queue = run('queue');
    expect(queue.code).toBe(0);
    expect(queue.body.count).toBe(2);
    expect(queue.body.entries[0].company).toBe('Example Corp');
    expect(queue.body.entries[0].packLinks).toContain('interview-prep/example-corp-junior-analyst-apply.md');
  });

  it('opens a script pack and refuses a path outside the vault', () => {
    const pack = run('pack-meta', ['interview-prep/example-corp-junior-analyst-apply.md']);
    expect(pack.code).toBe(0);
    expect(pack.body.partsFull.some((part) => part.num === 2)).toBe(true);

    const escaped = run('pack-meta', ['../package.json']);
    expect(escaped.code).not.toBe(0);
  });
});
