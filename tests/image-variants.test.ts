import { describe, expect, test } from 'bun:test';
import { thumbnailAssetUrl } from '../src/lib/cms/directus/assets';

describe('thumbnailAssetUrl', () => {
  test('scales landscape, portrait, and square transforms proportionally', () => {
    expect(thumbnailAssetUrl('/api/cms-images/landscape?width=2500&height=1250&fit=cover&format=webp', 640))
      .toBe('/api/cms-images/landscape?width=640&height=320&fit=cover&format=webp');
    expect(thumbnailAssetUrl('/api/cms-images/portrait?width=1000&height=2000&fit=cover&format=webp', 800))
      .toBe('/api/cms-images/portrait?width=400&height=800&fit=cover&format=webp');
    expect(thumbnailAssetUrl('/api/cms-images/square?width=1000&height=1000&fit=cover&format=webp', 320))
      .toBe('/api/cms-images/square?width=320&height=320&fit=cover&format=webp');
  });

  test('never upscales and rounds dimensions to at least one pixel', () => {
    expect(thumbnailAssetUrl('/api/cms-images/small?width=100&height=200&fit=cover&format=webp', 640))
      .toBe('/api/cms-images/small?width=100&height=200&fit=cover&format=webp');
    expect(thumbnailAssetUrl('/api/cms-images/thin?width=1&height=999&fit=cover&format=webp', 1))
      .toBe('/api/cms-images/thin?width=1&height=1&fit=cover&format=webp');
  });

  test('returns the original for invalid limits, dimensions, or unrelated URLs', () => {
    for (const maxEdge of [0, -1, 1.5, Number.NaN]) {
      const source = '/api/cms-images/file?width=2500&height=1250&fit=cover&format=webp';
      expect(thumbnailAssetUrl(source, maxEdge)).toBe(source);
    }
    for (const source of [
      '/api/cms-images/file?width=0&height=1250&fit=cover&format=webp',
      '/api/cms-images/file?width=oops&height=1250&fit=cover&format=webp',
      'https://cdn.example.com/file.jpg?width=2500&height=1250',
      '/images/logo.svg',
      'https://example.com/api/cms-images/file?width=2500&height=1250&fit=cover&format=webp',
    ]) {
      expect(thumbnailAssetUrl(source, 640)).toBe(source);
    }
  });

  test('preserves all other canonical transform parameters', () => {
    expect(thumbnailAssetUrl('/api/cms-images/file?quality=82&width=1200&height=600&fit=cover&format=webp&foo=bar', 800))
      .toBe('/api/cms-images/file?quality=82&width=800&height=400&fit=cover&format=webp&foo=bar');
  });
});
