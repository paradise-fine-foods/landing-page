# First-visit performance audit — 2026-10-21

The approved fixes are implemented locally on `codex/first-visit-performance`. Production has not been deployed. Appearance and server-rendered CMS publishing remain the intended behavior; no new content cache or CMS query rewrite was introduced.

## Findings from deployed site

These are workstation HTTP samples, not browser Core Web Vitals.

| Request | Observation |
| --- | --- |
| `/` | Uncached 302 to `/vi/`; following the redirect took 0.802 s to first byte with warm localized HTML. |
| `/vi/` | Cloudflare HIT; 0.362 s to first byte. |
| Anonymous preview bypass | 5.935, 1.249, and 1.666 s to first byte. Cold rendering remains variable. |
| Hero from Directus | Already preloaded, eager, high priority, and 1440 × 941 WebP. Only 75,622 bytes, but origin first byte took 2.324 and 1.782 s. |
| Category image | Existing 2500 × 2500 variant transferred 274,824 bytes. The 640 × 640 variant transferred 46,942 bytes: 82.9% less. Its first origin transform still took 3.382 s. |
| Eight homepage CMS requests | Concurrent anonymous SDK calls took 582–752 ms. No single query justified changing the query shape. |

Mobile CSS previously exposed primary navigation before JavaScript enhancement collapsed it. Source inspection identified an avoidable initialization layout change. Current browser tooling cannot measure its CLS contribution.

## Implemented changes

- GET and HEAD `/` render Vietnamese homepage internally, preserving query parameters and the existing HTML cache wrapper. Browser URL stays `/`; localized routes and canonical URLs remain available.
- CMS images use a validated same-origin endpoint backed by Cloudflare Cache API. Public images have a 30-day edge TTL and one-day browser TTL. Cookie, Authorization, preview, origin private/no-store/no-cache, Set-Cookie, failures, and non-image responses bypass storage. Cache failures fall back to the origin response.
- Endpoint restricts image IDs, dimensions, transform parameters, methods, and upstream destination. It forwards no caller credentials, strips HEAD bodies, accounts for decoded content length, and applies sandbox CSP plus `nosniff`.
- Category thumbnails use a 640 px maximum long edge; product/blog/recipe/brand cards use 800 px; partner logos use 320 px. Transform sizes remain proportional without upscaling. HTML intrinsic dimensions, alt text, loading attributes, and existing crop rules remain unchanged.
- Hero delivery stays 1440 × 941 with exactly matching preload. Detail/editorial sizes remain unchanged within the endpoint's proportional 4096 px cap.
- Mobile navigation starts collapsed in CSS before enhancement. Existing open-state rule and navigation script remain in place.
- Production site origin and layout fallback now use `https://paradisefinefoods.com.vn`.

## Verification

Final application implementation: `a49ccfb`; subsequent standalone smoke cleanup fix: `00e5cb8`.

| Check | Result |
| --- | --- |
| `bun test --timeout 30000` | 358 passed, 0 failed; 2,258 expectations across 43 files. |
| `bun run build` | Passed; verified 18 source route files and 19 emitted Worker routes. |
| `bun scripts/verify-first-visit.mjs` | Passed against a local fake CMS and built Worker: root GET/HEAD 200 without Location, both localized homepages, product detail, absolute `.com.vn` canonical, image byte identity, invalid image 400, and resource cleanup. |
| Missing-Node smoke setup probe | Failed at preflight as intended, before fixture resources were acquired; existing temporary fixtures unchanged. |
| `git diff --check` | Passed. |
| `bun run check` | 17 pre-existing errors, 0 warnings, 3 hints. No new diagnostics from changed application files. |

Existing type diagnostics are in CatalogFilters, EnquiryForm, runtime environment typing, and recipe imports. The committed baseline had the same 17 errors and 3 hints. The original checkout also has an unrelated `ui.ts` formatting edit that trips a quote-sensitive source test; that edit and the user's untracked documents were preserved. Full-suite results above are from the isolated committed source.

In-app Browser visited the built application with the public CMS. `/` remained the browser URL, Vietnamese heading and hero rendered, canonical pointed to `/vi/` on `.com.vn`, and the 1265 px viewport had no horizontal overflow. DOM inspection confirmed hero natural dimensions 1440 × 941, category variants with a 640 px maximum long edge, and product variants with an 800 px maximum long edge while HTML intrinsic dimensions stayed unchanged. A screenshot was inspected.

The final hero proxy returned 200 `image/webp`, 75,622 bytes, browser `max-age=86400`, sandbox CSP, and `nosniff`. SHA-256 matched the direct upstream sample exactly:

```text
C1C927F5294478746573F26A73DEE1BE0D574AFE2D646FCB95946AC8A38CB07D
```

A real local Wrangler compression probe also verified that an upstream 44-byte gzip representation became a 24-byte decoded response with an accurate proxy content length. Handler tests cover normalized cache hits, misses, bypasses, failures, and HEAD semantics.

Early smoke experiments left Windows Wrangler process trees holding generated SQLite files. Those task-owned trees were verified and terminated. The final smoke tracks its own process, stops its tree, and retries temporary-state removal asynchronously; cleanup failures fail the smoke. The controller verified zero task-owned runtime processes after final smoke and stopped the separate browser preview.

## Limits and deployment follow-up

No production deployment or post-deployment performance comparison occurred. Local cache hits do not establish deployed Cloudflare behavior. The first request at each edge location still depends on CMS and image-origin latency; a public-CMS local cold render remained about 5.4 s. These changes remove avoidable redirect work and reduce repeated image-origin work and thumbnail transfer size; they do not guarantee a particular LCP.

The in-app Browser bridge exposes no viewport resizing, JavaScript-disable emulation, Performance API, tracing, or throttling. Mobile menu click/Escape/focus behavior was not exercised at mobile width. Available header verification is a source-level CSS regression test and inspection of the unchanged interaction script. No current Lighthouse, LCP, INP, or CLS result is claimed.

After a separately authorized deployment, verify root 200/no redirect, repeat cold and warm HTML/image samples across the serving edge, confirm CMS publication purges the image cache, test mobile menu interaction, and collect browser Core Web Vitals before further query optimization.

## Review outcome

All three task reviews and the whole-branch review approved the implementation. The final review found no Critical or Important issues. Two Minor follow-ups remain: the locale unit test asserts method/headers on its original request rather than the rewritten render boundary, and 404/sitemap fallback literals still use `.com` when `Astro.site` is absent. This build configures `.com.vn`, so those fallbacks do not determine its generated metadata. Both observations are recorded rather than represented as completed checks.

## Lighthouse follow-up

A later same-day follow-up ran Lighthouse 13.5.0 against live and patched builds. See the [Lighthouse performance and SEO audit](2026-10-21-lighthouse-performance-seo.md) for measured lab results, SEO samples, saved reports, and comparison limits. This supersedes the earlier statement that no current Lighthouse run was available; the original implementation verification above remains a historical record.
