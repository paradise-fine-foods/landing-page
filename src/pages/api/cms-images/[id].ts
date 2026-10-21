import type { APIRoute } from 'astro';
import { getRuntimeEnv } from '@/lib/runtime/env';
import { handleCmsImage } from '@/lib/runtime/cms-image';

export const ALL: APIRoute = async ({ request, params }) =>
  handleCmsImage(request, params.id, (await getRuntimeEnv()).DIRECTUS_URL);
