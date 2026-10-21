import { buildDirectusUpstreamAssetUrl } from '@/lib/cms/directus/assets';
import { getDefaultCache, type RuntimeCache } from '@/lib/runtime/cache';

const requiredParameters = ['width', 'height', 'fit', 'format'] as const;
const previewParameters = ['preview', 'draft', '__preview'] as const;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const publicCacheControl = 'public, max-age=2592000';
const browserCacheControl = 'public, max-age=86400';

function noStore(response: Response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function noStoreStatus(status: number, headers?: HeadersInit) {
  return noStore(new Response(null, { status, headers }));
}

function safeHeaders(response: Response) {
  const headers = new Headers();
  const representationHeaders = ['Content-Type', 'ETag', 'Last-Modified'];
  if (!response.headers.has('Content-Encoding')) representationHeaders.push('Content-Length');
  for (const name of representationHeaders) {
    const value = response.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
  headers.set('X-Content-Type-Options', 'nosniff');
  return headers;
}

function hasRestrictiveCacheDirective(cacheControl: string) {
  return cacheControl.split(',').some((directive) =>
    /^\s*(?:private|no-store|no-cache)(?:\s*=|$)/i.test(directive));
}

function parseRequest(request: Request, id: string | undefined) {
  if (!id || !idPattern.test(id)) return undefined;

  const url = new URL(request.url);
  for (const name of requiredParameters) {
    if (url.searchParams.getAll(name).length !== 1) return undefined;
  }
  for (const name of previewParameters) {
    if (url.searchParams.getAll(name).length > 1) return undefined;
  }
  const allowed = new Set([...requiredParameters, ...previewParameters]);
  for (const name of url.searchParams.keys()) {
    if (!allowed.has(name as typeof requiredParameters[number] | typeof previewParameters[number])) {
      return undefined;
    }
  }

  const width = Number(url.searchParams.get('width'));
  const height = Number(url.searchParams.get('height'));
  if (!/^\d+$/.test(url.searchParams.get('width') ?? '')) return undefined;
  if (!/^\d+$/.test(url.searchParams.get('height') ?? '')) return undefined;
  if (!Number.isInteger(width) || width < 1 || width > 4096) return undefined;
  if (!Number.isInteger(height) || height < 1 || height > 4096) return undefined;
  if (url.searchParams.get('fit') !== 'cover' || url.searchParams.get('format') !== 'webp') {
    return undefined;
  }

  const keyUrl = new URL(url.origin);
  keyUrl.pathname = `/api/cms-images/${encodeURIComponent(id)}`;
  keyUrl.searchParams.set('width', String(width));
  keyUrl.searchParams.set('height', String(height));
  keyUrl.searchParams.set('fit', 'cover');
  keyUrl.searchParams.set('format', 'webp');
  return {
    width,
    height,
    key: new Request(keyUrl),
    bypassCache: request.headers.has('Cookie')
      || request.headers.has('Authorization')
      || previewParameters.some((name) => url.searchParams.has(name)),
  };
}

export async function handleCmsImage(
  request: Request,
  id: string | undefined,
  directusUrl: string,
  fetcher: typeof fetch = fetch,
  cache: RuntimeCache | undefined = getDefaultCache(),
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return noStoreStatus(405, { Allow: 'GET, HEAD' });
  }

  const parsed = parseRequest(request, id);
  if (!parsed) return noStoreStatus(400);

  if (!parsed.bypassCache) {
    let cached: Response | undefined;
    try {
      cached = await cache?.match(parsed.key);
    } catch {
      // Cache failures should not prevent a valid image fetch.
    }
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('Cache-Control', browserCacheControl);
      return new Response(request.method === 'HEAD' ? null : cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers,
      });
    }
  }

  let upstream: Response;
  try {
    upstream = await fetcher(
      buildDirectusUpstreamAssetUrl(directusUrl, id!, parsed.width, parsed.height),
      { method: request.method, redirect: 'manual' },
    );
  } catch {
    return noStoreStatus(502);
  }

  const contentType = upstream.headers.get('Content-Type') ?? '';
  const image = upstream.status === 200 && contentType.toLowerCase().startsWith('image/');
  const headers = safeHeaders(upstream);
  const response = new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });

  const cachePolicy = upstream.headers.get('Cache-Control')?.toLowerCase() ?? '';
  const publicResponse = image
    && !upstream.headers.has('Set-Cookie')
    && !hasRestrictiveCacheDirective(cachePolicy)
    && !parsed.bypassCache;
  if (!publicResponse) return noStore(response);

  if (request.method === 'GET' && cache) {
    const storedHeaders = new Headers(response.headers);
    storedHeaders.set('Cache-Control', publicCacheControl);
    const stored = new Response(response.clone().body, {
      status: response.status,
      statusText: response.statusText,
      headers: storedHeaders,
    });
    try {
      await cache.put(parsed.key, stored);
    } catch {
      // Cache storage is best effort; preserve the valid origin response.
    }
  }

  const browserHeaders = new Headers(response.headers);
  browserHeaders.set('Cache-Control', browserCacheControl);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: browserHeaders,
  });
}
