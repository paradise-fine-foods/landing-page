# First-visit performance

## Goal and constraints

Reduce time until homepage text and hero appear at https://paradisefinefoods.com.vn/. Preserve current appearance, bilingual navigation, server-rendered published CMS content, preview isolation, enquiry behavior, and publication/revalidation workflow. User approved this targeted scope on 2026-10-21. This document supersedes the unimplemented 2026-09-27 design for this work.

## Current evidence

Measured on 2026-10-21 from this workstation; HTTP timings are samples, not browser Core Web Vitals:

| Request | First byte | Evidence |
| --- | --- | --- |
| `/` following redirect | 0.802 s | 302, `Cache-Control: no-store`, then `/vi/` HTML |
| `/vi/` cached | 0.362 s | 200, Cloudflare HIT, age 346 s |
| `/vi/?preview=performance-audit` | 5.935, 1.249, 1.666 s | Anonymous cache bypass; all 200 |
| Current hero, 1440 x 941 WebP | 2.324, 1.782 s | 75,622 bytes, Railway/Directus origin; no CDN cache status |
| Category image, 2500 x 2500 WebP | 1.531 s | 274,824 bytes, rendered about 249 x 186 CSS px in in-app Browser |

In-app Browser verified current homepage and image URLs. Hero already has matching preload, eager loading, and high fetch priority. All eight exact homepage CMS repository requests were timed concurrently using the anonymous SDK: 582–752 ms, with no single dominant request. Homepage SSR waits for them all. Cold response variation cannot be assigned to a particular query from these measurements.

Mobile header source displays `.primary-nav` before JS adds `.site-header--enhanced`, then hides and absolutely positions it. This can move content during initialization. Earlier committed audit measured this shift; current browser bridge exposes DOM inspection but not Performance APIs, tracing, throttling, or JS-disable emulation. No new Lighthouse or CWV numbers are claimed.

## Alternatives and decision

1. **Targeted delivery fixes, selected:** remove homepage redirect, edge-cache public CMS images, bound thumbnail transfers, and stabilize mobile header. Keeps appearance and publishing.
2. **Images only:** less implementation work, but retains extra redirect and header initialization risk.
3. **Static homepage:** avoids cold CMS rendering but changes publishing/rebuild behavior; excluded by user preference.

## Routing and HTML cache

For GET and HEAD `/`, internally render `/vi/` using Astro middleware rewrite while preserving query parameters, method, and incoming headers. Browser URL stays `/`; `/vi/` and `/en/` remain functional. Keep localized canonical URLs. Preserve existing redirects for other nonlocalized page paths, unknown locale behavior, API routes, and static assets.

Apply existing HTML cache eligibility and response policy to root too. Preview, cookie, authorization, error, and non-HTML rules remain intact. Do not introduce a second content cache or change CMS query shape without new evidence.

## Public CMS image delivery

Central asset URL generation emits a same-origin image endpoint. Endpoint fetches only from configured Directus asset origin, never a caller-supplied URL. Retain a separate upstream URL builder to prevent proxy recursion.

Accept one bounded safe image identifier (`^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`, covering production UUIDs and existing fixture IDs) and only known transform parameters: positive integer width/height bounded at 4096, `fit=cover`, and `format=webp`. Recognize `preview`, `draft`, and `__preview` only as cache-bypass flags; never forward them upstream. Reject unknown, duplicate, malformed, or excessive parameters before origin fetch.

Only GET and HEAD are supported. Cache successful public image responses at Cloudflare edge for 30 days, except origin private, no-store, and no-cache policies; browser max-age is 1 day, without `immutable`. Cache keys include validated image ID and all normalized transform parameters. Preserve content type and useful validators; do not cache failures, non-image responses, Set-Cookie responses, or requests with Cookie/Authorization. Never forward caller credentials to Directus. Preview requests bypass image cache. HEAD sends no body. Cache read/write failures must not block otherwise valid origin images. Drop origin encoded Content-Length when Fetch decodes the body, preserving an accurate streamed representation. Propagate origin error status; network failures return a noncached 502. Existing full-zone CMS revalidation must invalidate stored images too. Cache cold misses still depend on Directus availability and latency.

Hero retains its current 1440 x 941 delivery variant and exact matching preload. Shared thumbnail URL helper derives proportional variants without upscaling and without changing HTML intrinsic dimensions or alt text. Category thumbnails use a maximum 640 px long edge; product, blog, recipe, and brand card thumbnails use a maximum 800 px long edge; partner logos use a maximum 320 px long edge. Detail/editorial images keep their current sizes; sources exceeding the endpoint cap scale proportionally to a 4096 px long edge while retaining intrinsic HTML dimensions. Existing CSS crop and contain behavior stays unchanged.

Relative image URLs must resolve to absolute URLs in Open Graph metadata. Correct Astro `site` and layout fallback to deployed `.com.vn` origin so canonical, alternate, sitemap, and social URLs agree.

## Mobile header

At existing mobile breakpoint, collapse and position primary navigation in CSS before enhancement runs. Show it only in the enhanced open state. Keep desktop navigation and accessible no-script navigation. Toggle initialization must not change header height or move main content; menu click and Escape/focus behavior remain functional.

## Verification and delivery

- Demonstrate failures before implementation for root rewrite/cache behavior, endpoint validation/status/cache/HEAD handling, variant dimensions, metadata origin, and pre-enhancement header layout.
- Use sequential GPT-6 Luna subagents at high reasoning for implementation, task reviews, and final review, as user requested. Preserve unrelated local changes.
- Run focused tests per task, complete existing test suite, Astro check, production build/route verifier, and diff whitespace check.
- Smoke-test built root, both locale homepages, one detail route, valid/invalid image requests, and mobile menu using local server plus in-app Browser where supported.
- Compare proxy image content/dimensions against upstream and verify hit/miss logic with injected cache tests. Local preview cannot prove deployed Cloudflare cache behavior.
- No production deployment in this scope. Report local verification separately from production results; repeat live timings after separately authorized deployment.

## Remaining limits

True first request at each edge location still fetches CMS/image origin. Existing HTML cache does not remove first-ever render cost. These targeted changes remove avoidable redirect work and improve shared image delivery but do not promise a specific LCP threshold. A request-level production trace is required before further CMS query optimization.
