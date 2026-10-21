import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';

test('mobile navigation starts collapsed before enhancement and opens when requested', async () => {
  const header = await readFile(new URL('../src/components/global/Header.astro', import.meta.url), 'utf8');
  const mobileStyles = header.match(/@media \(max-width: 48rem\) \{([\s\S]*?)\n  \}/)?.[1] ?? '';

  expect(mobileStyles).toMatch(/(?:^|\n)\s*\.primary-nav\s*\{[^}]*display:\s*none;/);
  expect(mobileStyles).toMatch(/\.site-header--enhanced \.primary-nav\[data-open='true'\]\s*\{[^}]*display:\s*grid;/);
});
