import type { APIRoute } from 'astro';
import { getRuntimeEnv } from '@/lib/runtime/env';
import { handleCmsImage } from '@/lib/runtime/cms-image';

export const ALL: APIRoute = async ({ request, params, locals }) => {
  const { cfContext } = locals;
  const { DIRECTUS_URL } = await getRuntimeEnv();
  return handleCmsImage(request, params.id, DIRECTUS_URL, undefined, undefined, cfContext?.waitUntil.bind(cfContext));
};
