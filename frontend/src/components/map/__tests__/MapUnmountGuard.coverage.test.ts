import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    return path.endsWith('.tsx') && !/\.test\.tsx$/.test(path) ? [path] : [];
  });
}

describe('every map has the unmount guard', () => {
  it('renders MapUnmountGuard inside every MapContainer', () => {
    const maps = sourceFiles(SRC).filter((file) => readFileSync(file, 'utf8').includes('<MapContainer'));
    // A floor, so a broken file walk cannot pass this test by finding nothing.
    expect(maps.length).toBeGreaterThanOrEqual(12);
    const missing = maps.filter((file) => !readFileSync(file, 'utf8').includes('<MapUnmountGuard'));
    expect(missing).toEqual([]);
  });
});
