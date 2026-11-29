# Fine Foods SEO and accessibility audit

November 28, 2026 · Public production site and local Worker fixture from checkout `196445d`.

## Implementation verdict

**The site falls short of its WCAG 2.2 AA target.** Fix keyboard focus in the mobile menu and input contrast first. The bilingual catalog passed the live crawl checks across all 46 sitemap pages. A separate source reproduction found that detail pages can publish an incorrect `hreflang` as soon as a record goes live in just one language.

Impeccable’s detector returned zero findings across `src`. Shared page layouts, tokens, and localized routes are coherent. Manual checks found issues in shared components that affect multiple routes. This audit found **2 P1, 5 P2, and 2 P3 findings**.

| Impeccable dimension | Score | Evidence |
| --- | --- | --- |
| Accessibility | 2/4 | Keyboard focus can disappear behind navigation. Empty form fields have low-contrast boundaries. |
| Performance | 2/4 | Earlier mobile lab LCP was 4.9 s live and 3.5 s on the local Worker. Timings were carried forward from the [site quality audit](2026-11-28-site-quality-audit.md). |
| Responsive design | 3/4 | Zero horizontal overflow in the sampled layouts. The mobile menu button misses the project’s 44 px target width. |
| Theming | 3/4 | Shared light-theme tokens are consistent. The decorative border token is too light for a field boundary. |
| Implementation integrity | 3/4 | Shared templates emit stable metadata. The language switch and search metadata use the same fallback despite different destination requirements. |
| **Total** | **13/20** | **Acceptable, significant work needed** |

## Accessibility findings

### P1 · Opening the mobile menu sends focus behind it

At 390 px, focus **Open menu**, press Enter, then press Tab. On production `/en/products/`, `/vi/contact/`, and `/vi/recipes/`, focus went to a breadcrumb fully covered by the open menu. The local Worker reproduced this on those routes and also covered the first homepage CTA. Shift+Tab went to the language switch and then the final navigation link. The menu’s links precede its toggle in the DOM, and opening it leaves focus on the toggle. The overlay makes the next focused page control invisible. WCAG 2.2 criteria 2.4.3 and 2.4.11 apply. [Header source](../../src/components/global/Header.astro#L34) · [Focus Order](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) · [Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum)

**Fix with `$impeccable harden`.** Make forward Tab reach the first disclosed link after opening. Close the dropdown when focus leaves it so page controls stay visible, and keep Escape returning focus to the toggle.

### P1 · Empty input boundaries blend into the page

Chrome measured the field border `#d8ded4` against the page background `#f7f4ee` at **1.25:1**, with the white field fill against the page at **1.10:1**. The empty name and message fields on `/vi/contact/` rely on that treatment to show where to type. The catalog search uses the same colors. WCAG 2.2 criterion 1.4.11 requires 3:1 for a boundary needed to identify a control. [Enquiry field CSS](../../src/components/forms/EnquiryForm.astro#L223) · [Catalog field CSS](../../src/components/catalog/CatalogFilters.astro#L127) · [Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)

**Fix with `$impeccable colorize`.** Add an input boundary color that reaches at least 3:1 against adjacent surfaces. Apply it to empty fields and check normal, focus, and invalid states.

### P2 · Mobile menu button is narrower than the project’s touch target

Chrome measured the button at **19.2 × 44 CSS px** at 390 px. The narrow hit area makes the main navigation harder to open for people with limited dexterity. The project calls for 44 px touch targets. WCAG 2.2 AA permits a spacing exception for undersized controls. [Menu CSS](../../src/components/global/Header.astro#L144) · [Project mobile requirements](../../DESIGN.md#L1194) · [Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

**Fix with `$impeccable adapt`.** Give the toggle a 44 × 44 px hit area while keeping the icon centered. Recheck it at 320 px with the language switch beside it.

### P2 · Language-switch text differs from its accessible name on mobile

At 390 px the visible labels are `EN` and `VI`, while the accessible names are `English` and `Tiếng Việt`. Someone using voice control may try saying the label they can see. The link has an accessible name and the correct target `lang`. WCAG 2.2 criterion 2.5.3 explains why visible labels should appear in the name. [Language switch source](../../src/components/global/LanguageSwitcher.astro#L17) · [Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)

**Fix with `$impeccable clarify`.** Show the language name at all widths or include the visible abbreviation in the accessible name. Test both directions with voice input.

## SEO findings

### P2 · Detail pages with a missing translation advertise the other language’s listing

The product, brand, blog, and recipe helpers return the other locale’s index when a counterpart is absent. The shared head emits that index as an alternate for the detail URL. A one-language fixture reproduced the bad pair for all four helpers. The sitemap already emits only available variants. All currently listed production pages had reciprocal alternates. [Metadata builder](../../src/lib/seo/meta.ts#L34) · [Product example](../../src/lib/catalog/routes.ts#L9) · [Sitemap grouping](../../src/pages/sitemap.xml.ts#L40) · [Google’s localized page guidance](https://developers.google.com/search/docs/specialty/international/localized-versions)

**Fix with `$impeccable harden`.** Give search metadata the actual published counterpart, when present. Keep the locale index available as a destination for the visible switch. Test both one-language and bilingual records against the sitemap.

### P2 · Empty recipe indexes are included in the sitemap

`/en/recipes/` and `/vi/recipes/` returned 200 and showed only their introduction and a coming-soon message. Both are indexable and listed in the sitemap. Visitors arriving from search cannot find a recipe. [Recipe empty state](../../src/pages/[locale]/recipes/index.astro#L29) · [Fixed sitemap routes](../../src/pages/sitemap.xml.ts#L24) · [Google’s sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

**Fix with `$impeccable harden`.** Publish useful recipes in both languages. If publication is delayed, serve the empty locale index to users with `noindex` and omit it from the sitemap until it has published entries.

### P2 · Required structured data is absent

The crawl found zero JSON-LD scripts across 46 pages. The rendered layout and route source have no structured data implementation. The project calls for Organization and Breadcrumb data, with product and editorial markup where eligible. This reduces eligibility for relevant enhanced search presentations. [Project SEO requirements](../../DESIGN.md#L1566) · [Shared layout](../../src/layouts/SiteLayout.astro#L44) · [Google’s structured data guidance](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data)

**Fix with `$impeccable optimize`.** Start with verified Organization details, BreadcrumbList on pages with breadcrumbs, and Article on eligible blog posts. Evaluate Product and Recipe markup against available CMS fields and Google’s feature requirements.

### P3 · Both homepage titles use the brand name alone

The English and Vietnamese homepages share the title `Paradise Fine Foods`, even though both have localized headings and descriptions. Search users get less context about what the company offers. The shared brand names on the bilingual brand-detail pages are expected. [Homepage title](../../src/pages/[locale]/index.astro#L56) · [Google’s title link guidance](https://developers.google.com/search/docs/appearance/title-link)

**Fix with `$impeccable clarify`.** Add a concise, localized descriptor for the professional dairy ingredient offering to each homepage title.

### P3 · Live robots.txt omits the sitemap URL

Production `/robots.txt` returned 200 and showed Cloudflare-managed crawler directives. It contained no `Sitemap:` line even though `/sitemap.xml` returned 200. Search Console submission status was outside the available evidence. [Live robots.txt](https://paradisefinefoods.com.vn/robots.txt) · [Google’s sitemap discovery options](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

**Fix with `$impeccable optimize`.** Verify the sitemap is submitted in Search Console. Add the absolute sitemap URL to the served robots policy if the Cloudflare configuration supports it.

## Verification and limits

- **Live crawl.** All 46 sitemap URLs returned 200 with one H1, a title, description, canonical, social image reference, document language, and image alt attributes. All 46 had reciprocal English and Vietnamese annotations in HTML and XML. `/` returned 200 and canonicalized to `/vi/`. The sampled category query canonicalized to the catalog index. An invented product URL returned a 404 with `noindex`. [Live sitemap](https://paradisefinefoods.com.vn/sitemap.xml)
- **Browser checks.** Chromium rendered 19 route and viewport combinations per environment at 320, 390, and 1,440 px, with no horizontal overflow or failed loaded images. axe-core 4.13.0 ran on 16 combinations per environment and reported zero automated violations. It flagged hero text over imagery for manual contrast review. The decorative arrow reported by axe is hidden from assistive technology. The keyboard and field findings above came from interaction and computed-style checks. [Article card arrow](../../src/components/blogs/BlogCard.astro#L37)
- **Coverage.** Screen reader and voice-control interaction, full image-dependent text contrast, Search Console indexing, and fresh performance timings remain unverified. Production had no published recipe detail page to sample. Accessibility scores are from the audited sample and do not establish site-wide conformance.
- **Legacy paths.** `/vi/san-pham/`, `/vi/thuong-hieu/`, and `/vi/lien-he/` returned 404 as specified. `/products/` returned 302 to `/vi/products/`. The old `.com` host failed to resolve from the audit environment, so cross-domain redirect coverage remains unverified. Use the migration inventory to confirm which URLs merit permanent redirects. [Retired routes](../../DESIGN.md#L1304) · [Migration requirements](../../DESIGN.md#L1566) · [Google’s site migration guidance](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes)

Run `$impeccable harden` and `$impeccable colorize` for the P1 fixes first. After the follow-up work, run `$impeccable polish` and repeat the crawl and keyboard checks with `$impeccable audit`.
