import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');

type LockEntry = {
  version?: string;
  resolved?: string;
  integrity?: string;
  link?: boolean;
};

type Lockfile = { packages: Record<string, LockEntry> };

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(join(ROOT, name), 'utf8')) as T;
}

const lock = readJson<Lockfile>('package-lock.json');
const pkg = readJson<Record<string, unknown>>('package.json');

describe('package-lock.json', () => {
  it('gives every non-root, non-link package resolved and integrity', () => {
    const missing = Object.entries(lock.packages)
      .filter(([path, entry]) => path !== '' && !entry.link)
      .filter(([, entry]) => !entry.resolved || !entry.integrity)
      .map(([path]) => path);
    expect(missing).toEqual([]);
  });

  it('pins a stable playwright-core release', () => {
    const entry = lock.packages['node_modules/playwright-core'];
    expect(entry?.version).toBeDefined();
    expect(entry?.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('package.json', () => {
  it('has no allowScripts key', () => {
    expect(Object.hasOwn(pkg, 'allowScripts')).toBe(false);
  });
});
