// @ts-check
import cloudflare from '@astrojs/cloudflare';
import { defineConfig, passthroughImageService } from 'astro/config';
import icon from 'astro-icon';
import { defaultLocale, locales } from './src/lib/i18n/types.ts';
import { productionSiteUrl } from './src/lib/seo/site.ts';

const buildId = Date.now().toString(36);

// https://astro.build/config
export default defineConfig({
  site: productionSiteUrl,
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),

  i18n: {
    defaultLocale,
    locales: [...locales],
    routing: 'manual',
  },

  image: {
    responsiveStyles: true,
    layout: 'constrained',
    service: passthroughImageService(),
  },
  integrations: [icon()],
  vite: {
    build: {
      // Keep small page styles in the document so a fresh visit can paint without a CSS round trip.
      assetsInlineLimit: (filePath, content) => filePath.endsWith('.css') ? content.length <= 24 * 1024 : undefined,
    },
    define: {
      'import.meta.env.BUILD_ID': JSON.stringify(buildId),
    },
  },
});
