# Contributing

Thanks for helping improve Finefoods. This repository contains the Astro storefront and Cloudflare Worker runtime. Directus CMS configuration and production data are managed separately.

## Before you start

- For bugs, open an issue with reproduction steps, expected behavior, actual behavior, and affected route or locale.
- For larger changes, open an issue first so scope and acceptance criteria are clear.
- Read [SECURITY.md](SECURITY.md) before reporting a vulnerability. Do not disclose security issues in public issues or pull requests.

## Local development

Requirements:

- Node.js `>=22.12.0`
- Bun

```sh
bun install
bun dev
```

The development server runs at `http://localhost:4321` by default. The project also supports the background workflow documented in [AGENTS.md](AGENTS.md).

Do not commit `.env` files, Wrangler secrets, API tokens, or production data.

## Checks

Run relevant checks before opening a pull request:

```sh
bun run check
bun test
bun run build
```

If a change affects deployment behavior, follow [docs/release-verification.md](docs/release-verification.md) as well.

## Changes and pull requests

- Keep changes focused. Reuse existing components, helpers, styles, and tests before adding new abstractions.
- Preserve English and Vietnamese routes and copy behavior when changing user-facing content.
- Keep server-only secrets and CMS credentials out of client code and source control.
- Maintain accessibility, responsive behavior, semantic HTML, and reduced-motion support.
- Add or update tests for changed behavior.
- Explain what changed, how it was tested, and any deployment or CMS steps in the pull request.
- Include screenshots or recordings for meaningful visual changes at desktop and mobile widths.

Target pull requests at `main` unless maintainers direct otherwise. Keep commits and reviewable units small.

## Review expectations

Maintainers may request changes for correctness, security, accessibility, localization, performance, test coverage, or scope. Pull requests must pass applicable checks before merge.
