import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');

type Version = [number, number, number];

function parseVersion(text: string): Version {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(text.trim());
  if (!match) throw new Error(`not a version: ${text}`);
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * Checks a version against the subset of npm ranges the engines field uses:
 * alternatives joined by `||`, each either `^x.y.z` or `>=x.y.z`.
 */
function satisfies(version: string, range: string): boolean {
  const v = parseVersion(version);
  return range.split('||').some((part) => {
    const clause = part.trim();
    if (clause.startsWith('^')) {
      const min = parseVersion(clause.slice(1));
      return v[0] === min[0] && compare(v, min) >= 0;
    }
    if (clause.startsWith('>=')) {
      return compare(v, parseVersion(clause.slice(2))) >= 0;
    }
    throw new Error(`unsupported range clause: ${clause}`);
  });
}

const nvmrc = readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim();
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  engines?: { node?: string };
};
const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')) as {
  packages: Record<string, { engines?: { node?: string } }>;
};

describe('pinned Node version', () => {
  it('.nvmrc names Node 22 or later', () => {
    expect(parseVersion(nvmrc)[0]).toBeGreaterThanOrEqual(22);
  });

  // fast-check 5 needs Node >=22.12.0, so .nvmrc pins a full version above it.
  it('.nvmrc pins a full version at or above 22.12.0', () => {
    expect(nvmrc).toMatch(/^\d+\.\d+\.\d+$/);
    expect(compare(parseVersion(nvmrc), [22, 12, 0])).toBeGreaterThanOrEqual(0);
    expect(satisfies(nvmrc, pkg.engines!.node!)).toBe(true);
  });

  it('the Dockerfile base image runs Node 22.12.0 or later', () => {
    const dockerfile = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
    const tag = /^FROM node:(\d+(?:\.\d+){0,2})-alpine/m.exec(dockerfile)?.[1];
    expect(tag).toBeDefined();
    expect(compare(parseVersion(tag!), [22, 12, 0])).toBeGreaterThanOrEqual(0);
  });

  it('locked fast-check accepts the pinned .nvmrc Node', () => {
    const fastCheck = lock.packages['node_modules/fast-check']?.engines?.node;
    expect(fastCheck).toBe('>=22.12.0');
    expect(satisfies(nvmrc, fastCheck!)).toBe(true);
  });

  it('package.json declares engines.node', () => {
    expect(typeof pkg.engines?.node).toBe('string');
    expect(pkg.engines?.node).not.toBe('');
  });

  // ESLint 10 needs Node ^20.19 || ^22.13 || >=24, so the floor is 22.13.
  it('engines.node accepts Node 22.13+ and Node 24+', () => {
    const range = pkg.engines!.node!;
    expect(satisfies('22.13.0', range)).toBe(true);
    expect(satisfies('24.0.0', range)).toBe(true);
    expect(satisfies('22.12.0', range)).toBe(false);
    expect(satisfies('22.11.0', range)).toBe(false);
    expect(satisfies('20.19.0', range)).toBe(false);
  });

  it('engines.node accepts the Node running the tests', () => {
    expect(satisfies(process.version, pkg.engines!.node!)).toBe(true);
  });

  it('package-lock.json root entry carries the same engines', () => {
    expect(lock.packages['']?.engines?.node).toBe(pkg.engines?.node);
  });
});
