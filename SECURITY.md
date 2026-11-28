# Security Policy

## Scope

This policy covers the Finefoods Astro storefront, Cloudflare Worker runtime, deployment configuration, and repository contents.

Directus CMS infrastructure may have separate deployment controls, but suspected issues affecting this project should still be reported privately through the process below.

## Supported versions

Only the latest deployed version from `main` is supported for security fixes. Older commits and unreleased local builds may not receive fixes.

## Reporting a vulnerability

Report suspected vulnerabilities privately through [GitHub Security Advisories](https://github.com/paradise-fine-foods/landing-page/security/advisories/new).

Do not open a public issue, pull request, or discussion for an unpatched vulnerability.

Include:

- A concise description and impact
- Affected route, component, dependency, or deployment surface
- Reproduction steps or a minimal proof of concept
- Relevant logs, screenshots, or request details with secrets removed
- A suggested fix, if known

Do not include passwords, API keys, bearer tokens, personal data, or production records. Do not attempt destructive testing, denial-of-service, data extraction, or access to other users' data.

If GitHub Security Advisories is unavailable, contact the repository maintainers through the private contact channel associated with the repository and clearly mark the message `Security report`.

## Response

Maintainers will acknowledge a report within 5 business days when a private contact channel is available. They will validate impact, coordinate remediation, and decide whether public disclosure is appropriate after a fix or mitigation is available.

There is no bug bounty program at this time.

## Secret exposure

If a secret is committed or exposed:

1. Revoke or rotate it immediately.
2. Notify maintainers privately with the affected secret type and commit or deployment reference. Do not resend the secret value.
3. Remove it from the repository and deployment configuration as appropriate.

Removing a secret from Git history does not replace rotation.
