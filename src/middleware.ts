import type { MiddlewareHandler } from 'astro';
import { withRuntimeCache } from '@/lib/runtime/cache';
import { defaultLocale } from '@/lib/i18n/types';
import {
  localizedRedirectLocation,
  shouldRedirectToLocale,
} from '@/lib/i18n/request-locale';

export const onRequest: MiddlewareHandler = async ({ request, locals }, next) => {
  const url = new URL(request.url);
  const { cfContext } = locals;
  const waitUntil = cfContext?.waitUntil.bind(cfContext);
  if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/') {
    url.pathname = `/${defaultLocale}/`;
    return withRuntimeCache(request, () => next(url), undefined, waitUntil);
  }

  if (shouldRedirectToLocale(request)) {
    const location = localizedRedirectLocation(url, defaultLocale);

    return new Response(null, {
      status: 302,
      headers: {
        'Location': location,
        'Cache-Control': 'no-store',
      },
    });
  }

  return withRuntimeCache(request, next, undefined, waitUntil);
};
