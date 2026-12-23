import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const dockerfile = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
const nvmrc = readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim();

const FROM_BASE = /^FROM node:([^\s@]+)-alpine@sha256:([0-9a-f]+) AS base$/m;

describe('Dockerfile base image', () => {
  it('pins the base image by a 64-hex sha256 digest', () => {
    const match = FROM_BASE.exec(dockerfile);
    expect(match).not.toBeNull();
    expect(match![2]).toMatch(/^[0-9a-f]{64}$/);
  });

  it('uses the Node version named in .nvmrc', () => {
    const match = FROM_BASE.exec(dockerfile);
    expect(match?.[1]).toBe(nvmrc);
  });

  it('every FROM node line carries a digest', () => {
    const lines = dockerfile.split('\n').filter((l) => /^FROM node:/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/@sha256:[0-9a-f]{64}\b/);
  });

  it('does not describe migrations as a Helm pre-upgrade hook', () => {
    expect(dockerfile).not.toMatch(/pre-upgrade/i);
  });

  it('does not mention the removed allowScripts key', () => {
    expect(dockerfile).not.toMatch(/allowScripts/);
  });
});
