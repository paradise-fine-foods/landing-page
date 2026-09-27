# First Visit Performance Design

## Goal

Reduce time until content and hero imagery appear on first visit to `https://paradisefinefoods.com.vn/`, while keeping published Directus content available through server rendering.

## Evidence

- Site already uses Astro SSR on Cloudflare. Root `/` returns an uncached 302 to `/vi/` before HTML can load.
- Browser hard reload of `/vi/`: HTML response started at 1.2 s; hero request began immediately after HTML and lasted 1.9 s. Root navigation once took 5.1 s to first byte. Timings vary by run and location.
- Hero is already preloaded, eager, high priority, and only 75,622 bytes. Directus serves it from Railway with `Cache-Control: public, max-age=2592000`; no CDN cache status appeared on its response. Image origin latency, not image size or discovery, is the observed delay.
- HTML is edge cached for anonymous localized paths. Cold homepage render waits for eight parallel Directus requests. Other routes also query Directus before render. Source identifies potential cold miss cost but current measurements do not isolate individual queries.
- Lighthouse mobile audit with locally injected AdGuard requests blocked: performance 58/100, FCP 2.3 s, LCP 4.8 s, CLS 0.343. Audit estimates 2.25 s lost to root redirect and 771 KiB wasted by oversized below-fold images. Hero LCP spends 1.77 s loading from Directus. Mobile header CSS displays navigation until JavaScript adds `site-header--enhanced`, then hides it; Lighthouse attributes nearly all layout shift to movement of `main`.

## Design

1. Serve default Vietnamese homepage at `/` with Astro middleware internal rewrite to `/vi/`. Keep `/vi/` available and retain canonical URL. Preserve query parameters and existing behavior for other nonlocalized routes. Root request should return HTML with no browser redirect.
2. Serve public Directus images through a same-origin Astro endpoint. Accept only valid image identifiers and known transform parameters. Fetch from configured Directus origin; preserve content type and response status; cache successful image responses at Cloudflare edge with a bounded TTL. Generate relative image URLs centrally in `buildDirectusAssetUrl` so every page benefits; resolve them to absolute URLs in Open Graph metadata. Update Astro's `site` value to the deployed `.com.vn` domain and adjust tests that fetch images directly. Existing dimensions and alt text stay intact.
3. Request image variants close to rendered size for category, product card, and other below-fold thumbnail components. Keep original dimensions in HTML so layout remains stable; use width and height query parameters only for delivered file size. Keep hero preload on its own larger variant.
4. Collapse mobile primary navigation in CSS before JavaScript runs. Show it only when enhanced menu opens. Preserve `noscript` links. Main content should not move when header script initializes.
5. Keep SSR and existing HTML cache. Measure an uncached localized route plus Directus query timing before changing query shape or adding data caches. If CMS calls dominate, narrow the affected repository query without changing page content.

## Validation

- Failing tests first for root rewrite, asset URL/endpoint behavior, image dimensions, and header no-shift behavior; existing SSR, cache, and CMS tests remain green.
- Build and local smoke check for `/`, `/vi/`, one detail page, and image endpoint.
- Compare deployed navigation and hero request timings after deployment using browser performance entries and response headers. Deployment requires separate authorization.

## Limits

- Edge image cache has a cold miss at each location; first request there still reaches Directus.
- Uncached CMS query latency needs request-level measurement before a specific query optimization can be justified.
