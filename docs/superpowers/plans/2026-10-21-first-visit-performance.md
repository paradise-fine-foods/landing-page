# First-Visit Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Remove avoidable work before homepage text and hero appear, preserving appearance and CMS publishing.

**Architecture:** Keep Astro SSR and existing HTML cache. Internally rewrite root to Vietnamese, proxy public CMS images through a validated same-origin cached endpoint, and use proportional thumbnail variants. Stabilize mobile header before enhancement.

**Tech Stack:** Installed Astro 7, Cloudflare adapter 14, Directus SDK 23, Bun tests, TypeScript; no new dependencies.

## Global Constraints

- Preserve current appearance, bilingual navigation, server-rendered published CMS content, preview isolation, enquiry behavior, and publication/revalidation workflow.
- For GET and HEAD `/`, internally render `/vi/` using Astro middleware rewrite while preserving query parameters, method, and incoming headers.
- Browser URL stays `/`; `/vi/` and `/en/` remain functional. Keep localized canonical URLs.
- Do not introduce a second content cache or change CMS query shape without new evidence.
- Hero retains its current 1440 x 941 delivery variant and exact matching preload.
- Detail/editorial images keep their current sizes. Existing CSS crop and contain behavior stays unchanged.
- No production deployment in this scope.
- Use sequential GPT-6 Luna subagents at high reasoning for implementation, task reviews, and final review, as user requested. Preserve unrelated local changes.
- Authoritative spec: `docs/superpowers/specs/2026-10-21-first-visit-performance-design.md` (approved).
- Work in the attached managed worktree (detached HEAD at `66b5e5e`); controller integrates commits into `codex/first-visit-performance`. Never stage `src/lib/i18n/ui.ts`, `CONTRIBUTION.md`, or `SECURITY.md`; those predate this work. Do not create a worktree or move HEAD to another branch during tasks.

## File responsibilities

- `src/middleware.ts`: root rewrite plus existing redirect/cache orchestration.
- `src/components/global/Header.astro`: stable responsive navigation layout.
- `astro.config.mjs`, `src/layouts/SiteLayout.astro`: production site origin.
- `src/lib/cms/directus/assets.ts`: upstream/proxy URL and proportional variant construction; retain mapper contract.
- `src/lib/runtime/cms-image.ts`: validated public image fetch/cache handler with injectable dependencies for behavior tests.
- `src/pages/api/cms-images/[id].ts`: thin runtime env and handler adapter.
- Thumbnail components: select transfer variant without changing intrinsic dimensions, styling, or semantics.
- Existing tests/verifiers: update only expectations made obsolete by deliberate endpoint/origin changes.

### Task 1: Remove root redirect and stabilize page shell

**Files:** Modify `src/middleware.ts`, `src/components/global/Header.astro`, `astro.config.mjs`, `src/layouts/SiteLayout.astro`; test `tests/locale-redirect.test.ts`, `tests/runtime-cache.test.ts`, `tests/i18n.test.ts`, `tests/branding-assets.test.ts`, and new `tests/header-performance.test.ts`.

**Interfaces:** Existing `withRuntimeCache(request, render)` stays unchanged. No new shared interface.

- [x] Add failing middleware behavior tests for GET and HEAD root with queries: `next` receives `/vi/` destination, response is 200 with no Location; method and headers remain available; non-root redirects remain unchanged. Use actual `onRequest`, not a duplicated redirect algorithm. Add injected cache tests proving root eligibility, hits, and preview/cookie/auth bypass already behave correctly.

```ts
const request = new Request('https://paradisefinefoods.com.vn/?source=hero');
let destination: unknown;
const response = await onRequest({ request } as never, async (rewrite) => {
  destination = rewrite;
  return new Response('<html>home</html>', {headers: {'Content-Type':'text/html'}});
}) as Response;
expect(String(destination)).toBe('https://paradisefinefoods.com.vn/vi/?source=hero');
expect(response.status).toBe(200);
expect(response.headers.get('Location')).toBeNull();
```

- [x] Run `bun test tests/locale-redirect.test.ts tests/runtime-cache.test.ts tests/header-performance.test.ts`; record expected RED before implementation. Header regression should inspect compiled CSS with Astro's existing container/render utilities when practical, or tightly scope a source CSS contract to the existing mobile media rule; assert initial collapse independent of enhanced class and enhanced open visibility.
- [x] Handle root before `shouldRedirectToLocale`; use `next(URL)` inside existing cache wrapper:

```ts
const url = new URL(request.url);
if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/') {
  url.pathname = `/${defaultLocale}/`;
  return withRuntimeCache(request, () => next(url));
}
```

- [x] Change mobile `.site-header--enhanced .primary-nav` base rule to `.primary-nav`, leaving the enhanced `[data-open='true']` override. Keep no-script nav and all existing event behavior. Change Astro site and SiteLayout fallback to `https://paradisefinefoods.com.vn`.
- [x] Add/update tests for canonical/alternate/social origin with actual `buildMeta` and source origin configuration, adapting old `.com` assertions only when tied to production origin (generic input-origin tests stay generic). Run focused tests, `bun test` once, `bun run check`; report evidence and commit only Task 1 files.

### Task 2: Serve CMS images through validated cached endpoint

**Files:** Modify `src/lib/cms/directus/assets.ts`; create `src/lib/runtime/cms-image.ts`, `src/pages/api/cms-images/[id].ts`, `tests/cms-image.test.ts`; adapt `tests/cms.test.ts`, `tests/ssr-routes.test.ts`, `tests/server-islands.test.ts`, `tests/verify-built-route-manifest.ts`, and any concrete existing image-origin assertion invalidated by central URL change.

**Interfaces:** Export `buildDirectusUpstreamAssetUrl(directusUrl: string, fileId: string, width: number, height: number): string`. Preserve `buildDirectusAssetUrl(directusUrl, fileId, width, height): string`, now returning `/api/cms-images/<encodedId>?width=...&height=...&fit=cover&format=webp`. Existing `mapImageAsset` retains intrinsic width/height/alt. Export `handleCmsImage(request: Request, id: string | undefined, directusUrl: string, fetcher: typeof fetch = fetch, cache: RuntimeCache | undefined = getDefaultCache()): Promise<Response>` from runtime helper. Task 3 will add `thumbnailAssetUrl(src: string, maxEdge: number): string` in assets.ts.

- [x] Add failing executable handler tests using a Map-backed injected RuntimeCache and recording origin fetcher. Cover valid origin URL, normalized query/cache keys, hit avoids origin, distinct dimensions miss, GET fill and HEAD no body, only supported methods, origin 404/status preservation, network 502, malformed/missing/duplicate/unknown dimensions, unsafe IDs, non-image content, Set-Cookie, and cookie/auth/preview bypass. Verify no caller credential forwarding and no failed/non-public responses stored. Update central asset mapping expectations to proxy URLs.

```ts
const url = 'https://site.test/api/cms-images/file-product?width=640&height=480&fit=cover&format=webp';
const origin = async (input: RequestInfo | URL) => {
  expect(String(input)).toBe('https://cms.test/assets/file-product?width=640&height=480&fit=cover&format=webp');
  return new Response(new Uint8Array([1,2]), {headers:{'Content-Type':'image/webp'}});
};
const response = await handleCmsImage(new Request(url), 'file-product', 'https://cms.test', origin as typeof fetch, undefined);
expect(response.status).toBe(200);
expect(response.headers.get('Content-Type')).toBe('image/webp');
```

- [x] Run `bun test tests/cms-image.test.ts tests/cms.test.ts`, record RED.
- [x] Retain existing URL construction as upstream helper; central builder returns same-origin path with same parameter order. Validate configured Directus URL as existing mapper did. Never rewrite arbitrary non-CMS URLs. Runtime helper validates `^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`; accepts exactly one width, height, fit, format plus optional unique `preview`, `draft`, `__preview`; requires integer dimensions in 1..4096, fit cover, format webp. Reject invalid input 400/no-store before fetch. Unsupported methods return 405/no-store/Allow GET, HEAD.
- [x] Normalize cache key to endpoint origin/path and canonical four transform parameters. Bypass cache for request Cookie/Authorization or preview flags. Fetch configured upstream through upstream builder with no forwarded incoming headers and `redirect: 'manual'` so redirects cannot turn proxy into arbitrary origin fetch. For HEAD, request upstream HEAD; HEAD may use cached GET but must not populate GET cache with empty body. Preserve safe response status, Content-Type, Content-Length when accurate, ETag, Last-Modified; never forward Set-Cookie. Set `Content-Security-Policy: default-src 'none'; sandbox` and `X-Content-Type-Options: nosniff` on image responses so same-origin SVG content cannot execute scripts. Cache only 200 image/* without origin Set-Cookie and without private/no-store policy. Store successful public GET with `Cache-Control: public, max-age=2592000`; browser response `public, max-age=86400`, no immutable. Bypass/error/non-image/Set-Cookie responses get no-store. Network failure returns 502/no-store. Avoid buffering image bodies unnecessarily; clone only for cache put. Existing full-zone purge covers endpoint cache; add regression assertion that revalidate still purges everything.
- [x] Thin endpoint adapter:

```ts
import type { APIRoute } from 'astro';
import { getRuntimeEnv } from '@/lib/runtime/env';
import { handleCmsImage } from '@/lib/runtime/cms-image';
export const ALL: APIRoute = async ({ request, params }) =>
  handleCmsImage(request, params.id, (await getRuntimeEnv()).DIRECTUS_URL);
```

- [x] Ensure middleware already excludes `/api/`; image endpoint must never enter locale/HTML cache paths. Review actual runtime route manifest verifier and adapt to new route. Open Graph already absolutizes relative images; prove via test rather than adding redundant code. Update only active runtime smoke image checks, preserving actual origin connectivity checks where required.
- [x] Run focused tests, `bun test` once, `bun run check`; self-review stream cloning, cache header isolation, and status handling; commit only Task 2 changes. Record exact cache/public response behavior and URL signatures for controller.

### Task 3: Bound thumbnail payloads and verify integration

**Files:** Modify `src/lib/cms/directus/assets.ts`, `src/components/sections/CategoryDiscovery.astro`, `src/components/catalog/ProductCard.astro`, `src/components/blogs/BlogCard.astro`, `src/components/recipes/RecipeCard.astro`, `src/components/brands/BrandCard.astro`, `src/components/sections/PartnerStrip.astro`; add `tests/image-variants.test.ts`; update `scripts/fake-directus-server.mjs` only as required by the existing homepage recipes query; adapt relevant component render contracts. Create `scripts/verify-first-visit.mjs` as a scoped built-Worker smoke script using `scripts/fake-directus-server.mjs` and Astro preview; keep manifest assertions in their existing verifier.

**Interfaces:** Add exported `thumbnailAssetUrl(src: string, maxEdge: number): string`. Consume Task 2 `/api/cms-images/<id>` URLs; leave unrelated URLs unchanged. Keep source image object and HTML intrinsic dimensions unchanged.

- [x] Add failing tests for proportional dimensions, portrait/landscape/square, minimum dimension 1, no upscaling, invalid input fallback to original URL, unrelated URLs unchanged. Example mapping:

```ts
const src='/api/cms-images/file-product?width=2500&height=1250&fit=cover&format=webp';
expect(thumbnailAssetUrl(src,640)).toBe('/api/cms-images/file-product?width=640&height=320&fit=cover&format=webp');
expect(thumbnailAssetUrl('/api/cms-images/file-product?width=100&height=200&fit=cover&format=webp',640)).toContain('width=100&height=200');
```

- [x] Run `bun test tests/image-variants.test.ts`, record RED.
- [x] Implement bounded proportional transform without upscaling:

```ts
const scale = Math.min(1, maxEdge / Math.max(width, height));
url.searchParams.set('width', String(Math.max(1, Math.round(width * scale))));
url.searchParams.set('height', String(Math.max(1, Math.round(height * scale))));
return `${url.pathname}${url.search}`;
```

Validate positive integer maxEdge and source dimensions before this calculation; helper only accepts own endpoint paths. Preserve all other canonical transform parameters.
- [x] In category img source call `thumbnailAssetUrl(category.image.src, 640)`; product/blog/recipe/brand card sources use 800; partner logos use 320. Keep HTML width/height/alt/loading attributes as-is. Do not change hero, hero preload, editorial, or detail image calls. Add rendered component tests proving source transform changes while intrinsic dimensions and semantics stay intact.
- [x] Run focused image/component tests, then `bun test`, `bun run check`, `bun run build`, `git diff --check`. The smoke script must exercise GET `/` returning Vietnamese HTML without redirect, localized home and one detail route, valid proxy image bytes/content type and invalid proxy 400, and absolute `.com.vn` metadata. Reuse fake Directus exports and release-gates assertions where applicable; test proxy against fixture origin, never public credentials. Use fixture-only temporary environment/configuration overrides, restore or remove temporary files and clean up child processes in finally, and report blocked distinctly from passed.
- [x] Report exact RED/GREEN output, integration commands/results, any pre-existing diagnostics; self-review and commit. Controller performs in-app Browser smoke and broad final review after task review.

## Controller completion

- [x] Generate task review package per recorded task base/head; obtain spec and quality verdicts, resolve findings through subagents, append progress ledger.
- [x] Use in-app Browser for supported local root rendering, observed image delivery, and screenshot. Completed at 1265 px. Browser bridge provides no viewport resizing, so mobile menu click/Escape was not exercised; Performance APIs and JS-disabled mode are also unavailable. These limits are recorded in the release audit.
- [x] Broad final Luna high review against `ea947218d426364cee4b307295e76128c63c6df6`..HEAD with spec/plan and report paths; fix Critical/Important findings through one fix agent and re-review.
- [x] Summarize tested local changes and measured production baseline. Explicitly state deployment has not occurred.
