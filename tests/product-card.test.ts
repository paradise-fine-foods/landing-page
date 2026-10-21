import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import icon from 'astro-icon';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';

import { resolveConfig } from '../node_modules/astro/dist/core/config/config.js';
import { createSettings } from '../node_modules/astro/dist/core/config/settings.js';
import { AstroLogger } from '../node_modules/astro/dist/core/logger/core.js';
import { runHookConfigSetup } from '../node_modules/astro/dist/integrations/hooks.js';
import astroPlugin from '../node_modules/astro/dist/vite-plugin-astro/index.js';
import { thumbnailAssetUrl } from '../src/lib/cms/directus/assets';
import { getProductCardMetadata } from '../src/lib/catalog/product-card';
import { getBlogPosts, getBrands, getCategories, getGlobalSettings, getProducts, getRecipes } from './fixtures/directus';
import { ui } from '../src/lib/i18n/ui';

const root = join(import.meta.dir, '..');
const source = (path: string) => readFileSync(join(root, path), 'utf8');
let vite: ViteDevServer;

beforeAll(async () => {
  const { astroConfig } = await resolveConfig({ root, configFile: false, integrations: [icon()] }, 'dev');
  let settings = await createSettings(astroConfig, 'silent', root);
  const logger = new AstroLogger({ level: 'silent', destination: { write: () => undefined } });
  settings = await runHookConfigSetup({ settings, command: 'dev', logger });
  vite = await createServer({
    root,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
    resolve: { alias: { '@': join(root, 'src') } },
    plugins: [...(settings.config.vite.plugins ?? []), astroPlugin({ settings, logger })],
  });
}, 20_000);

afterAll(async () => {
  await vite?.close();
});

const component = async (path: string) => (await vite.ssrLoadModule(path)).default;
const visibleText = (html: string) => html.replace(/<[^>]*>/g, ' ');

describe('ProductCard metadata', () => {
  test('renders localized application options instead of UUIDs in filters, cards, and details', async () => {
    const base = (await getProducts('en'))[0]!;
    const applicationId = '8c60be88-16e5-4a11-b984-c433bf1c9172';
    const applicationLabel = 'Viennoiserie technique';
    const product = {
      ...base,
      applications: [applicationId],
      applicationOptions: [{ id: applicationId, slug: 'viennoiserie', name: applicationLabel, description: '' }],
    };
    const container = await AstroContainer.create();
    const [filters, card, detail] = await Promise.all([
      container.renderToString(await component('/src/components/catalog/CatalogFilters.astro'), {
        props: {
          categories: product.categories,
          brands: [product.brand],
          applications: product.applicationOptions,
          copy: ui.en.catalog,
          initialCount: 1,
        },
      }),
      container.renderToString(await component('/src/components/catalog/ProductCard.astro'), {
        props: { product, locale: 'en' },
      }),
      container.renderToString(await component('/src/components/catalog/ProductDetail.astro'), {
        props: { product, copy: ui.en, enquiryPath: '/en/contact/customer/' },
      }),
    ]);

    expect(filters).toMatch(new RegExp(`<option(?=[^>]*value="${applicationId}")[^>]*>${applicationLabel}</option>`));
    for (const html of [filters, card, detail]) {
      expect(visibleText(html)).toContain(applicationLabel);
      expect(visibleText(html)).not.toContain(applicationId);
    }
  });

  test('combines only mapped category and application values', async () => {
    const product = (await getProducts('en'))[0]!;
    expect(getProductCardMetadata(product)).toEqual([
      product.categories[0]!.name,
      product.applicationOptions[0]!.name,
    ]);
  });

  test('omits empty and unmapped values without separators or undefined', async () => {
    const product = {
      ...(await getProducts('en'))[0]!,
      categories: [],
      applications: ['not-mapped'],
    };

    const metadata = getProductCardMetadata(product);
    expect(metadata).toEqual([]);
    expect(metadata.join(' · ')).not.toContain('undefined');
  });
  test('uses a square media stage inside a soft glass card', () => {
    const card = source('src/components/catalog/ProductCard.astro');

    expect(card).toContain('class="product-card__media"');
    expect(card).toContain('aspect-ratio: 1 / 1');
    expect(card).toContain('background: var(--color-process-white)');
    expect(card).toContain('background: var(--color-glass-surface)');
    expect(card).toContain('border: 1px solid var(--color-glass-border)');
    expect(card).not.toContain('product-card__organic-media');
    expect(card).not.toMatch(/product-card__media::before|color-paradise-orange/);
  });

  test('keeps its image link exposed with the product image name', () => {
    const card = source('src/components/catalog/ProductCard.astro');

    expect(card).toContain('class="product-card__media"');
    expect(card).toContain('alt={product.image.alt}');
    expect(card).not.toMatch(/<a class="product-card__media"[^>]*aria-hidden/);
  });

  test('renders bounded card thumbnails without changing intrinsic dimensions or image semantics', async () => {
    const [categories, products, posts, recipes, brands, settings] = await Promise.all([
      getCategories('en'), getProducts('en'), getBlogPosts('en'), getRecipes('en'),
      getBrands('en'), getGlobalSettings('en'),
    ]);
    const category = categories[0]!;
    const product = products[0]!;
    const post = posts[0]!;
    const recipe = recipes[0]!;
    const brand = brands[0]!;
    const partner = {
      ...settings.partners[0]!,
      src: '/api/cms-images/partner?width=1000&height=500&fit=cover&format=webp',
      width: 1000,
      height: 500,
      alt: 'Partner logo',
    };
    const container = await AstroContainer.create();
    const components = await Promise.all([
      component('/src/components/sections/CategoryDiscovery.astro'),
      component('/src/components/catalog/ProductCard.astro'),
      component('/src/components/blogs/BlogCard.astro'),
      component('/src/components/recipes/RecipeCard.astro'),
      component('/src/components/brands/BrandCard.astro'),
      component('/src/components/sections/PartnerStrip.astro'),
    ]);
    const html = await Promise.all([
      container.renderToString(components[0]!, { props: { eyebrow: 'Products', title: 'Categories', description: 'Browse', categories: [category], categoryCounts: { [category.id]: 1 }, productLabel: 'products', productsPath: '/en/products/' } }),
      container.renderToString(components[1]!, { props: { product, locale: 'en' } }),
      container.renderToString(components[2]!, { props: { post, locale: 'en' } }),
      container.renderToString(components[3]!, { props: { recipe, locale: 'en' } }),
      container.renderToString(components[4]!, { props: { brand, locale: 'en' } }),
      container.renderToString(components[5]!, { props: { eyebrow: 'Partners', title: 'Our partners', partners: [partner] } }),
    ]);
    const images = html.map((rendered) => rendered.match(/<img\b[^>]*>/)?.[0] ?? '');
    const inputs = [category.image, product.image, post.image, recipe.image, brand.image, partner];
    const limits = [640, 800, 800, 800, 800, 320];

    for (let index = 0; index < inputs.length; index += 1) {
      const image = inputs[index]!;
      expect(images[index]).toContain(`width="${image.width}"`);
      expect(images[index]).toContain(`height="${image.height}"`);
      expect(images[index]).toContain(`alt="${image.alt}"`);
      const expectedSrc = thumbnailAssetUrl(image.src, limits[index]!);
      expect(images[index]).toContain(`src="${expectedSrc.replaceAll('&', '&amp;')}"`);
    }
    expect(images[0]).toContain('loading="lazy"');
    expect(images[1]).toContain('loading="lazy"');
    expect(images[2]).toContain('decoding="async"');
    expect(images[3]).toContain('decoding="async"');
    expect(images[4]).toContain('loading="lazy"');
    expect(images[5]).toContain('decoding="async"');
  }, 20_000);
});
