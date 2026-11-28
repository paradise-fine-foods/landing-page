import { describe, expect, test } from 'bun:test';
import { handleCmsImage } from '../src/lib/runtime/cms-image';
import { getDefaultCache } from '../src/lib/runtime/cache';

class MemoryCache {
  readonly values = new Map<string, Response>();
  readonly puts: Array<{ url: string; response: Response }> = [];

  async match(request: Request) {
    return this.values.get(request.url)?.clone();
  }

  async put(request: Request, response: Response) {
    this.puts.push({ url: request.url, response: response.clone() });
    this.values.set(request.url, response.clone());
  }
}

const asFetcher = (
  fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
) => fetcher as unknown as typeof fetch;

const imageUrl = 'https://site.test/api/cms-images/file-product?width=640&height=480&fit=cover&format=webp';
const imageRequest = (query = 'width=640&height=480&fit=cover&format=webp', init?: RequestInit) =>
  new Request(`https://site.test/api/cms-images/file-product?${query}`, init);
const imageResponse = (headers: HeadersInit = {}) => new Response(new Uint8Array([1, 2]), {
  headers: { 'Content-Type': 'image/webp', 'Content-Length': '2', ETag: '"v1"', ...Object.fromEntries(new Headers(headers)) },
});

describe('validated cached CMS image delivery', () => {
  test('builds same-origin image URLs and preserves upstream URL construction', async () => {
    const { buildDirectusAssetUrl, buildDirectusUpstreamAssetUrl } = await import('../src/lib/cms/directus/assets');
    expect(buildDirectusAssetUrl('https://cms.test/', 'a/b', 640, 480)).toBe(
      '/api/cms-images/a%2Fb?width=640&height=480&fit=cover&format=webp',
    );
    expect(buildDirectusUpstreamAssetUrl('https://cms.test/', 'file-product', 640, 480)).toBe(
      'https://cms.test/assets/file-product?width=640&height=480&fit=cover&format=webp',
    );
    expect(buildDirectusAssetUrl('https://cms.test/', 'large-image', 6000, 5000)).toBe(
      '/api/cms-images/large-image?width=4096&height=3413&fit=cover&format=webp',
    );
  });

  test('bypasses caller credentials without forwarding them to the origin', async () => {
    const cache = new MemoryCache();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = asFetcher(async (input, init) => {
      calls.push({ url: String(input), init });
      return imageResponse({ 'Last-Modified': 'Wed, 21 Oct 2026 07:28:00 GMT' });
    });
    const response = await handleCmsImage(
      new Request(imageUrl, { headers: { 'X-Caller': 'secret', Cookie: 'session=secret' } }),
      'file-product', 'https://cms.test', fetcher, cache,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('Content-Length')).toBe('2');
    expect(response.headers.get('ETag')).toBe('"v1"');
    expect(response.headers.get('Last-Modified')).toBe('Wed, 21 Oct 2026 07:28:00 GMT');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(calls[0]?.url).toBe('https://cms.test/assets/file-product?width=640&height=480&fit=cover&format=webp');
    expect(calls[0]?.init?.redirect).toBe('manual');
    expect(calls[0]?.init?.headers).toBeUndefined();
    expect(cache.puts).toHaveLength(0);
  });

  test('uses canonical transform keys, serves cache hits, and separates dimensions', async () => {
    const cache = new MemoryCache();
    const calls: string[] = [];
    const fetcher = asFetcher(async (input) => {
      calls.push(String(input));
      return imageResponse();
    });
    const a = await handleCmsImage(imageRequest('format=webp&fit=cover&height=480&width=640'), 'file-product', 'https://cms.test', fetcher, cache);
    const b = await handleCmsImage(imageRequest(), 'file-product', 'https://cms.test', fetcher, cache);
    const c = await handleCmsImage(imageRequest('width=641&height=480&fit=cover&format=webp'), 'file-product', 'https://cms.test', fetcher, cache);
    expect(a.headers.get('Cache-Control')).toBe('public, max-age=86400');
    expect(await b.arrayBuffer()).toEqual(await new Response(new Uint8Array([1, 2])).arrayBuffer());
    expect(c.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(cache.puts).toHaveLength(2);
    expect(cache.puts[0]?.url).toBe('https://site.test/api/cms-images/file-product?width=640&height=480&fit=cover&format=webp');
    expect(cache.puts[0]?.response.headers.get('Cache-Control')).toBe('public, max-age=2592000');
    expect(cache.puts[0]?.response.headers.get('Set-Cookie')).toBeNull();
  });

  test('streams a public response when the Cache API is unavailable', async () => {
    expect(getDefaultCache()).toBeUndefined();
    const response = await handleCmsImage(
      imageRequest(),
      'file-product',
      'https://cms.test',
      asFetcher(async () => imageResponse()),
      undefined,
    );
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  });

  test('returns a cold public image while the Worker finishes storing it', async () => {
    let finishPut!: () => void;
    const pendingPut = new Promise<void>((resolve) => { finishPut = resolve; });
    const cache = new MemoryCache();
    const store = cache.put.bind(cache);
    cache.put = async (key, response) => {
      await pendingPut;
      await store(key, response);
    };
    const background: Promise<void>[] = [];
    const response = handleCmsImage(
      imageRequest(), 'file-product', 'https://cms.test', asFetcher(async () => imageResponse()), cache,
      (write: Promise<void>) => { background.push(write); },
    );

    try {
      const first = await Promise.race([response, Bun.sleep(50).then(() => 'cache write blocked image')]);
      expect(first).toBeInstanceOf(Response);
      if (first instanceof Response) expect(new Uint8Array(await first.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
      expect(background).toHaveLength(1);
      expect(cache.puts).toHaveLength(0);
    } finally {
      finishPut();
      await response;
      await Promise.all(background);
    }
    expect(cache.puts).toHaveLength(1);
  });

  test('serves a valid image when cache lookup rejects', async () => {
    const cache = new MemoryCache();
    cache.match = async () => { throw new Error('cache unavailable'); };
    let originCalls = 0;
    const response = await handleCmsImage(
      imageRequest(),
      'file-product',
      'https://cms.test',
      asFetcher(async () => { originCalls += 1; return imageResponse(); }),
      cache,
    );
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
    expect(originCalls).toBe(1);
  });

  test('serves a valid image when cache storage rejects', async () => {
    const cache = new MemoryCache();
    cache.put = async () => { throw new Error('cache quota exceeded'); };
    const response = await handleCmsImage(
      imageRequest(),
      'file-product',
      'https://cms.test',
      asFetcher(async () => imageResponse()),
      cache,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  });

  test('does not forward compressed Content-Length after the runtime decodes the body', async () => {
    const response = await handleCmsImage(
      imageRequest(),
      'file-product',
      'https://cms.test',
      asFetcher(async () => new Response(new Uint8Array([1, 2]), {
        headers: {
          'Content-Type': 'image/webp',
          'Content-Encoding': 'gzip',
          'Content-Length': '44',
        },
      })),
      undefined,
    );
    expect(response.headers.get('Content-Encoding')).toBeNull();
    expect(response.headers.get('Content-Length')).toBeNull();
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  });

  test('supports HEAD with and without a cached GET and never stores an empty HEAD fill', async () => {
    const cache = new MemoryCache();
    const methods: string[] = [];
    const fetcher = asFetcher(async (_input, init) => {
      methods.push(init?.method ?? 'GET');
      return new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'image/webp' } });
    });
    const head = await handleCmsImage(imageRequest(undefined, { method: 'HEAD' }), 'file-product', 'https://cms.test', fetcher, cache);
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect(methods).toEqual(['HEAD']);
    expect(cache.puts).toHaveLength(0);
    await handleCmsImage(imageRequest(), 'file-product', 'https://cms.test', fetcher, cache);
    const cachedHead = await handleCmsImage(imageRequest(undefined, { method: 'HEAD' }), 'file-product', 'https://cms.test', fetcher, cache);
    expect(await cachedHead.text()).toBe('');
    expect(methods).toEqual(['HEAD', 'GET']);

    const bypassHead = await handleCmsImage(
      imageRequest(undefined, { method: 'HEAD', headers: { Cookie: 'session=abc' } }),
      'file-product', 'https://cms.test', asFetcher(async () => new Response('credential body', { headers: { 'Content-Type': 'image/webp' } })), new MemoryCache(),
    );
    expect(await bypassHead.text()).toBe('');
    const errorHead = await handleCmsImage(
      imageRequest(undefined, { method: 'HEAD' }),
      'file-product', 'https://cms.test', asFetcher(async () => new Response('error body', { status: 404, headers: { 'Content-Type': 'text/html' } })), new MemoryCache(),
    );
    expect(errorHead.status).toBe(404);
    expect(await errorHead.text()).toBe('');
  });

  test('rejects malformed query, unsafe IDs, and unsupported methods before fetching', async () => {
    const fetcher = asFetcher(async () => { throw new Error('must not fetch'); });
    for (const [request, id, status] of [
      [imageRequest('width=x&height=480&fit=cover&format=webp'), 'file-product', 400],
      [imageRequest('width=640&height=480&height=480&fit=cover&format=webp'), 'file-product', 400],
      [imageRequest('width=640&width=640&height=480&fit=cover&format=webp'), 'file-product', 400],
      [imageRequest('width=4097&height=480&fit=cover&format=webp'), 'file-product', 400],
      [imageRequest('width=640&height=480&fit=cover&format=webp&preview=1&preview=2'), 'file-product', 400],
      [imageRequest(), undefined, 400],
      [imageRequest('width=640&height=480&fit=contain&format=webp'), 'file-product', 400],
      [imageRequest('width=640&height=480&fit=cover&format=webp&extra=1'), 'file-product', 400],
      [imageRequest(), 'file/product', 400],
      [imageRequest(undefined, { method: 'POST' }), 'file-product', 405],
    ] as const) {
      const response = await handleCmsImage(request, id, 'https://cms.test', fetcher, new MemoryCache());
      expect(response.status).toBe(status);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
  });

  test('preserves origin errors and marks network failures as no-store', async () => {
    const missing = await handleCmsImage(imageRequest(), 'file-product', 'https://cms.test', asFetcher(async () => new Response('<h1>missing</h1>', { status: 404, headers: { 'Content-Type': 'text/html' } })), new MemoryCache());
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toBe('no-store');
    expect(missing.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
    expect(missing.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const failed = await handleCmsImage(imageRequest(), 'file-product', 'https://cms.test', asFetcher(async () => { throw new Error('offline'); }), new MemoryCache());
    expect(failed.status).toBe(502);
    expect(failed.headers.get('Cache-Control')).toBe('no-store');
  });

  test('does not cache non-image, cookie-setting, private, or credentialed responses', async () => {
    const cache = new MemoryCache();
    for (const originResponse of [
      new Response('<script>bad()</script>', { headers: { 'Content-Type': 'text/html' } }),
      imageResponse({ 'Set-Cookie': 'session=bad' }),
      imageResponse({ 'Cache-Control': 'private, max-age=60' }),
      imageResponse({ 'Cache-Control': 'private="Set-Cookie", max-age=60' }),
    ]) {
      const response = await handleCmsImage(imageRequest(), 'file-product', 'https://cms.test', asFetcher(async () => originResponse), cache);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Set-Cookie')).toBeNull();
      expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    }
    const credentialHeaders: HeadersInit[] = [
      { Cookie: 'session=abc' },
      { Authorization: 'Bearer token' },
    ];
    for (const headers of credentialHeaders) {
      const response = await handleCmsImage(new Request(imageUrl, { headers }), 'file-product', 'https://cms.test', asFetcher(async () => imageResponse()), cache);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    const preview = await handleCmsImage(imageRequest('width=640&height=480&fit=cover&format=webp&preview=1'), 'file-product', 'https://cms.test', asFetcher(async () => imageResponse()), cache);
    expect(preview.headers.get('Cache-Control')).toBe('no-store');
    expect(cache.puts).toHaveLength(0);
  });

  test('preserves no-cache images but returns no-store without caching them', async () => {
    const cache = new MemoryCache();
    for (const cacheControl of ['no-cache, max-age=60', 'no-cache="Set-Cookie", max-age=60']) {
      const response = await handleCmsImage(
        imageRequest(),
        'file-product',
        'https://cms.test',
        asFetcher(async () => imageResponse({ 'Cache-Control': cacheControl })),
        cache,
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
    }
    expect(cache.puts).toHaveLength(0);
  });
});
