# Security

Weather figures for Semirara, Calaca, Makati, and General Trias come from `public/briefing.json`, written by `.github/workflows/briefing.yml`. They are an automatic snapshot, not a typed forecast and not a PAGASA bulletin.

## Reporting

Do not open a public GitHub issue for a vulnerability. There is no private disclosure mailbox in this repository. Use the contact form on [haroldhenrycabanilla.com](https://www.haroldhenrycabanilla.com).

## Controls

- No account, profile, or first-party analytics on the briefing.
- `cycloneActive` is computed from JMA, JTWC, and GDACS positions inside 5–25°N, 115–135°E. It is not edited by hand and not read from X.
- The browser only reads `briefing.json`. It does not call weather APIs and does not hold API keys.
- `GROQ_API_KEY`, if used, is a GitHub Actions secret. It must not be committed, put in Vite env, or added to Grok Build settings. The site runs with a template sentence when the secret is absent.
- Feeds are keyless HTTPS sources listed in the README. PAGASA's site and X are not scraped. `metoc.ndbc.noaa.gov` is not used.
- Response headers on Vercel: `nosniff`, a strict referrer policy, `SAMEORIGIN`, and camera, microphone, and geolocation denied. HSTS does not use `includeSubDomains`.
- Content-Security-Policy is not set. Esri tiles, the X timeline widget, and the app runtime would need exceptions wide enough to weaken it. That gap is accepted.
- `.env` and `.env.*` are gitignored. Do not commit keys that were pasted into source.

## Publish

The Action pushes a normal commit when the briefing changes. It does not force-push and it does not change repository settings. Enabling Pages or any production host is a separate decision.
