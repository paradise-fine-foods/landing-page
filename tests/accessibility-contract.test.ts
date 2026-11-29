import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';

const source = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('mobile navigation opens at its first link, closes when focus leaves, and has a 44px toggle target', async () => {
  const header = await source('../src/components/global/Header.astro');

  expect(header).toMatch(/toggle\.addEventListener\('keydown'[\s\S]*?firstLink\.focus\(\)/);
  expect(header).toMatch(/focusout/);
  expect(header).toMatch(/!navigation\.contains\(target\)/);
  expect(header).toMatch(/min-inline-size:\s*2\.75rem/);
  expect(header).toMatch(/min-block-size:\s*2\.75rem/);
  expect(header).toMatch(/event\.key === 'Escape'[\s\S]*?toggle\.focus\(\)/);
});

test('language switch accessible name contains its visible locale abbreviation', async () => {
  const switcher = await source('../src/components/global/LanguageSwitcher.astro');

  expect(switcher).toMatch(/aria-label=\{`\$\{targetLocale\.toUpperCase\(\)\} \$\{ui\[locale\]\.header\.language\}`\}/);
});

test('form and catalog fields share a control boundary token and invalid enquiry fields use the error token', async () => {
  const [tokens, enquiry, catalog] = await Promise.all([
    source('../src/styles/tokens.css'),
    source('../src/components/forms/EnquiryForm.astro'),
    source('../src/components/catalog/CatalogFilters.astro'),
  ]);

  expect(tokens).toMatch(/--color-input-border:\s*#737a73/i);
  expect(enquiry).toMatch(/border: 1px solid var\(--color-input-border\)/);
  expect(enquiry).toMatch(/\[aria-invalid='true'\][^{]*\{[^}]*border-color:\s*var\(--color-error\)/);
  expect(catalog).toMatch(/border: 1px solid var\(--color-input-border\)/);
});
