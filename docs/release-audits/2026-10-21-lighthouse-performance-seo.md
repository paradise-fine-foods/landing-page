# Lighthouse performance and SEO — 2026-10-21

Lighthouse validates the pending first-visit optimization patch. The deployed homepage remains slower than the patched local build. Automated SEO checks pass on every sampled page. No application code or production deployment was changed during this follow-up.

## Method

Lighthouse 13.5.0, installed Chrome 155 in a fresh headless profile, Windows workstation. Default mobile simulated throttling and the desktop preset were used. Browser storage/cache reset remained enabled. The four performance runs were sequential to avoid competing audit workloads. The two additional SEO-only runs were parallel and did not overlap performance runs.

Live target: `https://paradisefinefoods.com.vn/`, which redirects to `/vi/`. Patched target: production build at `http://127.0.0.1:4324/`, implementation revision `c1c378d` (application changes through `a49ccfb`). Local preview uses public CMS content and existing persisted image cache; it is not the deployed CDN environment.

## Primary results

| Target | Mode | Performance | SEO | FCP | LCP | TBT | CLS | Speed Index |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Deployed root | Mobile | 50 | 100 | 2.6 s | 5.2 s | 70 ms | 0.34324 | 11.8 s |
| Deployed root | Desktop | 80 | 100 | 1.2 s | 2.7 s | 0 ms | 0.00072 | 1.7 s |
| Patched local root | Mobile | 87 | 100 | 2.2 s | 3.6 s | 0 ms | 0.00084 | 3.0 s |
| Patched local root | Desktop | 98 | 100 | 0.9 s | 1.0 s | 0 ms | 0.00073 | 0.9 s |

All reports completed with no runtime error and no error-mode audits. The live root reports warn about the expected redirect to `/vi/`; local reports have no run warnings. These are individual laboratory samples, not field Core Web Vitals or guaranteed post-deployment scores. Live and localhost differ in latency, cache state, compression, third-party injections, and delivery paths. Read the local comparison as validation of the patch's behavior, not an isolated causal estimate for its score gain. Lighthouse score variability is documented by [Chrome](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring).

## Findings and optimization decisions

1. **Mobile header shift is the clearest verified improvement.** Deployed mobile records a 0.34276 shift on `main#main-content`, plus a 0.00048 heading/font shift. The existing patch collapses navigation before enhancement; patched mobile total CLS is 0.00084. Keep this fix. Font swapping accounts for only a small residual shift in this sample.
2. **Root redirect remains live.** Mobile report estimates 1,113 ms savings from removing it under simulated conditions. The existing internal root rewrite removes the redirect locally. Deploy and remeasure before assigning a real-user savings value.
3. **Oversized images remain live.** Mobile report estimates 771 KiB total image-delivery savings and 200 ms simulated LCP savings, chiefly from product/category thumbnails. The patch already applies proportional thumbnail caps and caches public image responses at the edge. The local report still identifies 322 KiB potential image savings, with estimated LCP savings of 0 ms; further thumbnail tuning is lower priority and needs representative visual checks. Preserve the approved hero dimensions and exact matching preload.
4. **Cold document latency remains a separate bottleneck.** The live root mobile run observed 5,857 ms server response time. A diagnostic run directly against `/vi/` observed 5,241 ms between request send and response headers, with no Cookie header or associated cookies. It returned 200 with `Cache-Control: public, max-age=0`; the trace did not expose an edge hit/miss status. Cookie-related cache bypass was therefore not demonstrated. Request-level timing inside the Worker/CMS path is needed to distinguish rendering, origin calls, and cache misses before changing query or cache semantics.
5. **Do not tune code for localhost compression warnings.** Local preview serves uncompressed HTML/CSS in these reports; production's document audit confirms text compression. Its larger apparent render-blocking savings are not evidence that deployed compression is missing. Live render-blocking insight estimates 210 ms FCP savings and 0 ms LCP savings. No broad CSS restructuring is justified by this pass.
6. **Keep security/analytics decisions separate.** Lighthouse flags small third-party cache/legacy-script costs from Cloudflare. No security control or analytics setting was changed to raise a score.

The direct `/vi/` diagnostic returned performance 56, SEO 100, LCP 3.97 s, and CLS 0.34324. Its saved assets include a nonfatal Lighthouse log message, `Interactive timestamp not found`; it has no runtime or error-mode audit failure. The primary comparison uses the four root runs above. Observed response timing and simulated LCP are different measurements and should not be added together.

## SEO verification

Lighthouse SEO score is 100 for live root in both modes, patched root in both modes, live English homepage `/en/`, and the sampled Vietnamese product detail `/vi/products/kem-sua-tuoi-whipping-cream-elle-vire-excellence-1l/`. No failed scored SEO audits were returned.

Direct live HTML and sitemap inspection found a concrete origin mismatch that the scored audits did not reject: canonical is `https://paradisefinefoods.com/vi/`, hreflang targets use `.com`, Open Graph URL uses `.com`, and sitemap locations use `.com`, while the requested deployed site is `.com.vn`. The approved patch already changes Astro site and layout origin to `.com.vn`; the earlier built-root smoke verified the corrected `.com.vn/vi/` canonical. Deploy this existing correction and verify canonical, reciprocal alternates, and sitemap together. A passing canonical audit does not validate which business domain should be canonical.

Source inspection verified the local configured `.com.vn` origin selection, localized canonical/alternate generation, sitemap locale alternates, and noindex on error pages. The previous fallback-only `.com` literals remain a minor consistency follow-up when `Astro.site` is absent; the local configured build supplies it. The live origin mismatch above is distinct from those fallback-only literals.

No new SEO markup or CMS copy was added simply to increase the score. Lighthouse performs limited automated checks; 100 does not establish ranking, content quality, indexing coverage, or valid structured data. In particular, [Chrome notes](https://developer.chrome.com/docs/lighthouse/seo/meta-description) that the description audit checks presence rather than quality. Search Console and content/structured-data review remain separate from this audit.

## Reports and reproduction

HTML and JSON evidence is retained in the original checkout's ignored `.superpowers/sdd/lighthouse-2026-10-21/` directory. Saved network/trace artifacts remain in the attached managed worktree's corresponding directory. No cookie values are included in this written report.

- [Deployed mobile HTML](E:/works/Freelancing/finefoods/.superpowers/sdd/lighthouse-2026-10-21/live-mobile.report.html)
- [Deployed desktop HTML](E:/works/Freelancing/finefoods/.superpowers/sdd/lighthouse-2026-10-21/live-desktop.report.html)
- [Patched mobile HTML](E:/works/Freelancing/finefoods/.superpowers/sdd/lighthouse-2026-10-21/local-mobile.report.html)
- [Patched desktop HTML](E:/works/Freelancing/finefoods/.superpowers/sdd/lighthouse-2026-10-21/local-desktop.report.html)
- [English homepage SEO](E:/works/Freelancing/finefoods/.superpowers/sdd/lighthouse-2026-10-21/live-en-seo.report.html)
- [Product detail SEO](E:/works/Freelancing/finefoods/.superpowers/sdd/lighthouse-2026-10-21/live-product-seo.report.html)

PowerShell reproduction:

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npx --yes lighthouse@13.5.0 'https://paradisefinefoods.com.vn/' '--only-categories=performance,seo' --output=json --output=html --output-path=live-mobile --chrome-flags='--headless=new --no-first-run --no-default-browser-check'
# Add --preset=desktop for the desktop run.
```

Headless audit instances and the task-owned local preview were stopped. Final process inspection found no task-owned runtime survivors. The next deployment decision remains separate; after deployment, repeat the same root and localized audits under matched conditions, then investigate remaining server latency with Worker/CMS timings. The patch's existing test/build evidence is in the [first-visit implementation audit](2026-10-21-first-visit-performance.md); no source changes in this follow-up require another application test run.
