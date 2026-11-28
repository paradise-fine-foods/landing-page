# Fine Foods site quality audit

November 28, 2026. The audit covers the production site at `paradisefinefoods.com.vn` and the local Cloudflare Worker built from the first-visit patch plus the audit fixes. The mobile homepage is the main remaining performance gap. The release candidate cleared the sampled accessibility findings, functional checks, and dependency scan. Production deployment and post-deployment verification are pending.

## Production results

All 46 sitemap URLs and the root returned 200. A deliberately missing product returned a noindex 404. The crawl verified internal page links, `.com.vn` canonicals, reciprocal English and Vietnamese alternates, document language, and image alt attributes and dimensions. GET requests to the enquiry and cache revalidation endpoints returned 405 with `Allow: POST` and `Cache-Control: no-store`.

Lighthouse 13.5.0 ran in fresh Chrome sessions. Scores and timings are individual lab samples. The local Worker and deployed site have different delivery paths, so the two sets of timings should be read independently.

| Target | Performance | Accessibility | Best practices | SEO | First paint | LCP | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Production homepage, mobile | 74 | 89 | 81 | 100 | 3.5 s | 4.9 s | 0.001 |
| Production homepage, desktop | 94 | 92 | 81 | 100 | 0.8 s | 1.2 s | 0.001 |
| Production catalog, mobile | 92 | 97 | 81 | 100 | 2.4 s | 2.4 s | 0.050 |
| Production contact, mobile | 95 | 97 | 81 | 100 | 1.9 s | 2.0 s | 0.002 |
| Patched Worker homepage, mobile | 89 | 100 | 100 | 100 | 1.4 s | 3.5 s | <0.001 |
| Patched Worker catalog, mobile | 100 | 100 | 100 | 100 | 1.0 s | 1.0 s | <0.001 |
| Patched Worker contact, mobile | 100 | 100 | 100 | 100 | 1.4 s | 1.5 s | 0.004 |

### Production health score

| Dimension | Score | Evidence |
| --- | ---: | --- |
| Accessibility | 3/4 | Mobile language switch lacked a name. Homepage facts had invalid description-list nesting. Keyboard navigation and visible contact controls worked. |
| Performance | 2/4 | Mobile homepage exceeded the project’s 2.5 s LCP target. Four stylesheets blocked its initial paint. |
| Responsive design | 3/4 | Browser matrix found no horizontal overflow at tested widths, including targeted 320 px checks. Touch operation was sampled on critical controls. |
| Theming | 3/4 | Shared tokens and the defined light theme were coherent across sampled pages. |
| Implementation integrity | 3/4 | Main bilingual journeys worked. Enquiry input, cache failure handling, and dependency findings needed fixes. |
| Total | 14/20 | Good |

The design system remained recognizable across home, catalog, articles, and enquiries. The Impeccable detector reported no findings on the audited source and changed UI files. The accessibility findings came from Chrome and axe.

## Findings fixed in the release candidate

| Priority | Finding and resolution |
| --- | --- |
| P1 | The mobile language switch hid its only accessible name, and hero facts used invalid description-list nesting. Added an accessible name and 44 px minimum touch area. Each hero term and definition now belongs to a valid group. |
| P1 | Malformed enquiry input could surface as an outage. Validated types, locale, mode, and consent before processing. Google Sheets receives literal values so phone formatting and input text are preserved. General enquiries now show interest as optional, matching validation. [Google Sheets value input options](https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption) |
| P1 | The original dependency scan returned 75 advisories in the locked dependency graph, including a critical Astro advisory. Updated Astro, Cloudflare tooling, the CMS sanitizer, icon tooling, and affected transitive packages within compatible major versions. The final scan found zero advisories across 449 packages. Astro’s critical advisory concerns the Sharp image pipeline. The site configures passthrough images. [Astro advisory](https://github.com/withastro/astro/security/advisories/GHSA-26w7-cxv4-gfx2) |
| P2 | HTML cache failures could interrupt site responses. HTML and image cache operations now fall back to the origin response on cache errors. Explicit private, no-store, and no-cache HTML responses keep their declared policy. |
| P2 | Empty or partial storage fields displayed dangling punctuation. Hero, product cards, and detail pages now show the available values or a dash. |
| P2 | The check had 17 existing type errors, and a translation assertion depended on quote formatting. Corrected the DOM checks and optional binding types, made the translation assertion check actual values, and migrated component tests to Astro’s public `getViteConfig` API. |

## Verification

- Build passed on Node.js 22.23.4 and verified 18 source route files and 19 emitted Worker routes. The Astro upgrade raises the project’s minimum Node version to 22.23.4. The successful build still reports an optional `src/icons` directory warning from Astro Icon. The rendered Lucide icons come from the installed collection.
- `bun test --timeout 30000` passed 374 tests across 43 files. `bun run check` passed with zero errors, warnings, and hints. `bun audit` found zero advisories in the locked packages.
- The built Worker smoke verified inline styles, Latin and Vietnamese font delivery, semantic hero facts, the named language switch, root GET and HEAD, both localized homes, image byte identity, and invalid image rejection. It also checked bilingual product and article publication after build, a noindex 404, and a no-store, noindex 503 when the local CMS was unavailable.
- Chromium checked 13 representative pages at 390, 768, and 1,440 px, with additional checks at 320 px. All 49 patched browser checks passed, with zero page-script errors or failed rendered images. Mobile axe found zero violations on the 13 sampled pages. Manual-flow automation covered keyboard menu focus, locale switching, the reduced-motion carousel, catalog category links and reset, and the JavaScript-disabled navigation and form notice.
- All three enquiry modes passed validation, error recovery, and success-focus checks in Chrome. Browser delivery was mocked. Unit tests verified the Sheets request with an injected upstream.

## Open production checks

- **P1** Verify the first visit after deployment. Live mobile homepage LCP was 4.9 s. The patched local sample was 3.5 s, so the 2.5 s target remains open. The candidate eliminated the four blocking stylesheet requests seen in the production homepage sample.
- **P2** Production Lighthouse traced its deprecated-API findings to Cloudflare’s injected challenge script. The local Worker sample scored 100 for best practices. Production Cloudflare configuration and its checks remain in scope for release verification.
- **P2** The production homepage includes a partner asset labelled “Logo đối tác bán lẻ mẫu”, meaning sample retail partner logo. Confirm the approved production asset and text with the content owner.
- Live Sheets writes, Directus publication hooks, and Cloudflare cache purges require production integration verification. The public audit used read-only requests. The browser matrix covers Chromium and there was no published recipe detail in the sitemap.
