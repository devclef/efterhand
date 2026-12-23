import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');

const config = readFileSync(join(ROOT, 'eslint.config.mjs'), 'utf8');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function versionOf(name: string): string | undefined {
  return pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
}

function major(version: string | undefined): string | undefined {
  return version?.match(/(\d+)\./)?.[1];
}

describe('eslint.config.mjs', () => {
  it('does not use FlatCompat', () => {
    expect(config).not.toMatch(/FlatCompat/);
  });

  it('does not load @eslint/eslintrc', () => {
    expect(config).not.toMatch(/@eslint\/eslintrc/);
    expect(versionOf('@eslint/eslintrc')).toBeUndefined();
  });

  it('imports the native flat configs from eslint-config-next', () => {
    expect(config).toContain('eslint-config-next/core-web-vitals');
    expect(config).toContain('eslint-config-next/typescript');
  });
});

describe('package.json', () => {
  it('keeps eslint-config-next on the same major as next', () => {
    const next = major(versionOf('next'));
    expect(next).toBeDefined();
    expect(major(versionOf('eslint-config-next'))).toBe(next);
  });
});
