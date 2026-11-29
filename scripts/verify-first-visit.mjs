import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { createFakeDirectusServer } from './fake-directus-server.mjs';
import { verifyHtmlResponse, verifyReciprocalSeo } from './release-gates.mjs';

const site = 'https://paradisefinefoods.com.vn';
const readStructuredData = (html, type) => [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
  .map(([, json]) => JSON.parse(json)).find((node) => node['@type'] === type);

const projectRoot = resolve(import.meta.dirname, '..');
const distDir = join(projectRoot, 'dist');
const config = join(distDir, 'server', 'wrangler.json');
const fixtureAdminSecret = 'worker-smoke-fixture-only';
const node = Bun.which('node');
if (!node) throw new Error('Node.js is required to run the Wrangler fixture smoke.');
if (!existsSync(config)) throw new Error(`Built Worker config was not found at ${config}.`);
if (!existsSync(join(projectRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js'))) {
  throw new Error('The installed Wrangler CLI is required to run the fixture smoke.');
}

let directus;
let persistDir;
let worker;
let stdoutReader;
let stderrReader;
let output;
let workerLog = [];
try {
  const port = await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Could not allocate a local port.'));
        return;
      }
      const allocatedPort = address.port;
      server.close((error) => error ? reject(error) : resolvePort(allocatedPort));
    });
  });
  directus = await createFakeDirectusServer({ adminSecret: fixtureAdminSecret });
  const baseUrl = `http://127.0.0.1:${port}`;
  persistDir = mkdtempSync(join(tmpdir(), `finefoods-task3-${randomUUID()}-`));
  worker = Bun.spawn([
    node,
    join(projectRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
    'dev',
    '--config',
    config,
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--var',
    `DIRECTUS_URL:${directus.url}/`,
    '--persist-to',
    persistDir,
  ], {
    cwd: projectRoot,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const collect = async (reader) => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      workerLog.push(new TextDecoder().decode(value));
    }
  };
  stdoutReader = worker.stdout.getReader();
  stderrReader = worker.stderr.getReader();
  output = Promise.all([collect(stdoutReader), collect(stderrReader)]);
  const fetchLocal = (path, init = {}) => fetch(`${baseUrl}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(10_000),
  });

  console.log('Built Worker fixture smoke: starting Wrangler against the local fake Directus server.');
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (worker.exitCode !== null) break;
    try {
      const response = await fetchLocal('/en/', { signal: AbortSignal.timeout(2_000) });
      if (response.status === 200) {
        ready = true;
        await response.body?.cancel();
        break;
      }
    } catch {
      // Wrangler may still be starting.
    }
    await Bun.sleep(250);
  }
  if (!ready) throw new Error(`Built Worker did not become ready.\n${workerLog.join('')}`);

  const robots = await fetchLocal('/robots.txt');
  if (robots.status !== 200 || !(await robots.text()).split(/\r?\n/).includes(`Sitemap: ${site}/sitemap.xml`)) {
    throw new Error('GET /robots.txt must advertise the absolute production sitemap URL.');
  }

  const root = await fetchLocal('/');
  const rootHtml = await root.text();
  if (root.status !== 200 || root.headers.has('location') || !rootHtml.includes('Nội dung CMS lúc chạy')) {
    throw new Error(`GET / did not render the Vietnamese home page in place (status ${root.status}).`);
  }
  const [rootHead] = rootHtml.split('</head>', 1);
  const rootStyles = [...rootHead.matchAll(/<style\b[^>]*>(.*?)<\/style>/gs)].map(([, css]) => css).join('\n');
  if (/<link\b[^>]*\brel="stylesheet"/.test(rootHead) || !rootStyles.includes('.living-hero')) {
    throw new Error('GET / must deliver its hero and page styles in the initial HTML without blocking stylesheet requests.');
  }
  for (const subset of ['latin', 'vietnamese']) {
    const fontUrl = rootStyles.match(new RegExp(`/[^()"'\\s]*nunito-${subset}-wght-normal[^()"'\\s]*\\.woff2`))?.[0];
    const font = fontUrl && await fetchLocal(fontUrl);
    if (!font || font.status !== 200 || !font.headers.get('content-type')?.includes('font/woff2')) {
      throw new Error(`GET / must reference a served Nunito variable font for the ${subset} subset.`);
    }
    await font.body?.cancel();
  }
  const heroTerms = rootHtml.match(/<div class="living-hero__fact"[^>]*>\s*<dt\b[^>]*>.*?<\/dt>\s*<dd\b[^>]*>/gs);
  if (heroTerms?.length !== 4 || !/<a\b[^>]*class="language-switcher"[^>]*aria-label="[^"]*\bEN\b[^"]*\bEnglish\b[^"]*"/.test(rootHtml)) {
    throw new Error('GET / must expose four semantic hero facts and a named language switch.');
  }
  const head = await fetchLocal('/', { method: 'HEAD' });
  if (head.status !== 200 || head.headers.has('location') || (await head.arrayBuffer()).byteLength !== 0) {
    throw new Error(`HEAD / did not render the Vietnamese home page in place (status ${head.status}).`);
  }
  for (const path of ['/vi/', '/en/', '/en/products/task9-product/']) {
    const response = await fetchLocal(path);
    if (response.status !== 200 || response.headers.has('location')) {
      throw new Error(`${path} returned ${response.status} or redirected.`);
    }
    const html = await response.text();
    if (path === '/en/' || path === '/vi/') {
      const title = path === '/en/' ? 'Professional dairy ingredients' : 'Nguyên liệu sữa chuyên nghiệp';
      if (!html.includes(`<title>${title} | `)) throw new Error(`${path} lacks a localized homepage title.`);
      const organization = readStructuredData(html, 'Organization');
      if (organization?.['@id'] !== `${site}/#organization` || !organization.name || !organization.logo?.startsWith(site)) {
        throw new Error(`${path} lacks the canonical organization and logo in its initial HTML.`);
      }
    }
    if (path === '/en/products/task9-product/') {
      const breadcrumb = readStructuredData(html, 'BreadcrumbList');
      if (!html.includes('Task 9 Product') || breadcrumb?.itemListElement?.[1]?.item !== `${site}/en/products/` || breadcrumb.itemListElement?.[2]?.name !== 'Task 9 Product') {
        throw new Error('The fixture product detail route did not render its localized breadcrumb and product.');
      }
    }
  }
  if (!/rel="canonical" href="https:\/\/paradisefinefoods\.com\.vn\/vi\/"/.test(rootHtml)) {
    throw new Error('GET / did not emit the absolute .com.vn Vietnamese canonical URL.');
  }

  const dimensions = new URLSearchParams({ width: '640', height: '480', fit: 'cover', format: 'webp' });
  const image = await fetchLocal(`/api/cms-images/92000000-0000-4000-8000-000000000001?${dimensions}`);
  const upstream = await fetch(new URL(`/assets/92000000-0000-4000-8000-000000000001?${dimensions}`, directus.url));
  const [imageBytes, upstreamBytes] = await Promise.all([image.arrayBuffer(), upstream.arrayBuffer()]);
  if (image.status !== 200 || !image.headers.get('content-type')?.startsWith('image/png')) {
    throw new Error(`Valid proxy image returned ${image.status} with ${image.headers.get('content-type')}.`);
  }
  if (Buffer.compare(Buffer.from(imageBytes), Buffer.from(upstreamBytes)) !== 0) {
    throw new Error('Valid proxy image bytes differ from the fixture Directus response.');
  }
  const invalidImage = await fetchLocal(`/api/cms-images/invalid%21?${dimensions}`);
  if (invalidImage.status !== 400) throw new Error(`Invalid proxy request returned ${invalidImage.status}, expected 400.`);
  console.log('Built Worker fixture smoke: GET / and HEAD / are 200 without Location; /vi/, /en/, and detail render; canonical is .com.vn; valid proxy bytes match fixture and invalid proxy is 400.');

  const setFixtureState = async (path, body) => {
    const response = await fetch(new URL(path, directus.url), {
      method: 'POST',
      headers: { 'X-Release-Secret': fixtureAdminSecret, 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(5_000),
    });
    if (response.status !== 204) throw new Error(`Fixture change ${path} returned ${response.status}.`);
  };
  const assertHtml = async (path, expected) => {
    const response = await fetchLocal(path);
    const failures = await verifyHtmlResponse(response, expected);
    if (failures.length) throw new Error(`${path} ${failures.join(', ')}.`);
    return response.text();
  };
  await assertHtml('/en/products/worker-smoke-missing/', { expectedStatus: 404, noindex: true });
  for (const locale of ['en', 'vi']) {
    const path = `/${locale}/recipes/`;
    const html = await assertHtml(path, { expectedStatus: 200, lang: locale, canonical: site + path });
    const otherLocale = locale === 'en' ? 'vi' : 'en';
    const [head] = html.split('</head>', 1);
    if (!head.includes('<meta name="robots" content="noindex,follow"') || head.includes(`hreflang="${otherLocale}"`)) {
      throw new Error(`${path} must return 200 with noindex and no cross-locale annotation while empty.`);
    }
  }
  const sitemap = await fetchLocal('/sitemap.xml');
  if (sitemap.status !== 200 || /<loc>[^<]+\/recipes\/<\/loc>/.test(await sitemap.text())) {
    throw new Error('The runtime sitemap must omit empty recipe indexes.');
  }
  await setFixtureState('/__test/mutate');
  const recipeIndex = '/en/recipes/';
  const recipeDetail = `${recipeIndex}task9-one-language-recipe/`;
  const recipeTitle = 'Task 9 One Language Recipe';
  const [englishRecipes, vietnameseRecipes, recipeHtml, updatedSitemap] = await Promise.all([
    assertHtml(`${recipeIndex}?preview=worker-smoke-publication`, { lang: 'en', primaryText: recipeTitle, canonical: site + recipeIndex }),
    assertHtml('/vi/recipes/?preview=worker-smoke-publication', { lang: 'vi', canonical: `${site}/vi/recipes/` }),
    assertHtml(recipeDetail, { lang: 'en', primaryText: recipeTitle, canonical: site + recipeDetail }),
    fetchLocal('/sitemap.xml?preview=worker-smoke-publication').then((response) => response.text()),
  ]);
  if (englishRecipes.includes('name="robots" content="noindex') || !vietnameseRecipes.includes('name="robots" content="noindex,follow"')) {
    throw new Error('An English-only recipe must make only the English index indexable.');
  }
  for (const html of [englishRecipes, recipeHtml]) {
    if (html.split('</head>', 1)[0].includes('hreflang="vi"')) {
      throw new Error('An English-only recipe must not emit a Vietnamese alternate in its head.');
    }
  }
  if (!/<a\b[^>]*class="language-switcher"[^>]*href="\/vi\/recipes\/"/.test(recipeHtml)
    || readStructuredData(recipeHtml, 'Recipe')?.name !== recipeTitle
    || !updatedSitemap.includes(`<loc>${site}${recipeIndex}</loc>`)
    || !updatedSitemap.includes(`<loc>${site}${recipeDetail}</loc>`)
    || updatedSitemap.includes(`<loc>${site}/vi/recipes/</loc>`)) {
    throw new Error('English-only recipe publication must render localized metadata, preserve the language switch, and update the sitemap.');
  }
  for (const pair of [
    { en: ['/en/products/task9-product-after-build/', 'Task 9 Product After Build'], vi: ['/vi/products/san-pham-task9-sau-build/', 'Sản Phẩm Task 9 Sau Build'] },
    { en: ['/en/blogs/task9-blog-after-build/', 'Task 9 Blog After Build'], vi: ['/vi/blogs/bai-viet-task9-sau-build/', 'Bài Viết Task 9 Sau Build'] },
  ]) {
    const canonicals = { en: site + pair.en[0], vi: site + pair.vi[0] };
    const [english, vietnamese] = await Promise.all(['en', 'vi'].map((lang) =>
      assertHtml(pair[lang][0], { lang, primaryText: pair[lang][1], canonical: canonicals[lang] })));
    const seoFailures = verifyReciprocalSeo(english, vietnamese, canonicals);
    if (seoFailures.length) throw new Error(seoFailures.join(', '));
  }
  await setFixtureState('/__test/outage', JSON.stringify({ enabled: true }));
  await assertHtml('/en/?preview=worker-smoke-outage', { expectedStatus: 503, noindex: true });
  console.log('Built Worker fixture smoke: unknown detail is 404, runtime publication works in both locales, and a CMS outage returns a no-store, noindex 503.');
} finally {
  const cleanupErrors = [];
  const cleanup = async (label, action) => {
    try {
      await action();
    } catch (error) {
      cleanupErrors.push(new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }));
    }
  };

  if (worker) {
    await cleanup('Could not stop Wrangler', async () => {
      if (process.platform === 'win32') {
        // Stop Wrangler and its owned runtime tree before deleting SQLite state it may hold open.
        let stoppedTree;
        try {
          stoppedTree = Bun.spawnSync(['taskkill', '/PID', String(worker.pid), '/T', '/F'], { stdout: 'ignore', stderr: 'ignore' });
        } catch {
          // Fall back to stopping the tracked child if taskkill cannot be started.
        }
        if ((!stoppedTree || stoppedTree.exitCode !== 0) && worker.exitCode === null) worker.kill();
      } else if (worker.exitCode === null) {
        worker.kill();
      }
      await worker.exited;
    });
  }

  if (stdoutReader) await cleanup('Could not cancel Wrangler stdout reader', () => stdoutReader.cancel());
  if (stderrReader) await cleanup('Could not cancel Wrangler stderr reader', () => stderrReader.cancel());
  if (output) await cleanup('Could not finish collecting Wrangler output', () => output);
  if (directus) await cleanup('Could not close fake Directus', () => directus.close());

  if (persistDir) await cleanup('Could not remove temporary Worker state', async () => {
    const tempRoot = resolve(tmpdir());
    const target = resolve(persistDir);
    if (!target.startsWith(`${tempRoot}${sep}`) || !basename(target).startsWith('finefoods-task3-')) {
      throw new Error(`Refusing to remove unexpected temporary Worker state path: ${target}`);
    }
    let removed = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        await rm(target, { recursive: true, force: true });
        removed = true;
        break;
      } catch (error) {
        if (!['EBUSY', 'EPERM'].includes(error?.code) || attempt === 39) {
          throw new Error(`Could not remove temporary Worker state at ${target}; Wrangler cleanup did not release every owned handle.`, { cause: error });
        }
        await Bun.sleep(250);
      }
    }
    if (!removed) throw new Error(`Could not remove temporary Worker state at ${target}.`);
  });

  if (cleanupErrors.length > 0) {
    for (const error of cleanupErrors) console.error(`Built Worker fixture smoke cleanup error: ${error.message}`);
    throw new AggregateError(cleanupErrors, 'Built Worker fixture smoke cleanup failed.');
  }
  if (worker || directus || persistDir) console.log('Built Worker fixture smoke: Wrangler tree and fake Directus stopped; temporary state removed.');
}
