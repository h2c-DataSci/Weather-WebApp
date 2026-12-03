# PH Weather & SMPC Risk Command

Automatic weather board for four places:

- Semirara Island, Antique — mine and port, including waves
- Calaca, Batangas — power complex, including waves
- Makati City — SMPC corporate headquarters
- General Trias, Cavite

The page reads [public/briefing.json](public/briefing.json). A GitHub Action writes that file. Nobody types the bulletin, and `cycloneActive` is not a manual switch.

## What the job does

`scripts/build-briefing.mjs` calls free, keyless feeds:

- Open-Meteo forecast for all four sites, and marine waves for Semirara and Calaca
- JMA tropical cyclone index, then each cyclone's specification and forecast
- JTWC RSS and the ABPW text advisory (`metoc.navy.mil` only)
- GDACS tropical-cyclone GeoJSON

`cycloneActive` is true only when a JMA, JTWC, or GDACS system is inside the watch box **5–25°N, 115–135°E**, or a forecast point is inside that box. An empty JMA list, a JTWC "no active warnings" item, and an empty GDACS collection mean no system. One failed feed does not block the others. If every cyclone feed fails, the previous flag is kept.

Schedule, in UTC, which includes 7:00 AM and 7:00 PM Philippine time:

- **11:00 and 23:00 UTC** always fetch and publish
- **03:00, 07:00, 15:00, 19:00 UTC** publish only when `cycloneActive` is true
- A manual run always publishes

The file is committed only when it changed. `lastUpdated` is refreshed on every publish. If that timestamp is older than 13 hours, the page shows a stale-data warning.

An open page still reloads at the next 7:00 AM / 7:00 PM slot, or every 4 hours while `cycloneActive` is true, so a kiosk picks up the new JSON. That reload is not what creates the bulletin.

If the Actions secret `GROQ_API_KEY` is set, Groq may rewrite the short operations note from those same facts. If the key is missing or Groq fails, a template sentence is used. The key is never written into the site, Vite env, or git.

PAGASA has no free bulletin API. The page embeds the public [@dost_pagasa](https://x.com/dost_pagasa) timeline and always shows **View PAGASA on X**. Tweets are not scraped and are not used to set `cycloneActive`.

## Run locally

```bash
npm install
node scripts/build-briefing.mjs
npm run dev
```

```bash
npm test
npm run typecheck
```

## What Harold must do

Do these on GitHub. This environment does not create the repo, enable Actions, enable Pages, or publish.

1. The repository is **private** (SMPC operational data).
2. Push the `main` branch, including `.github/workflows/briefing.yml` and `public/briefing.json`.
3. Settings → Actions → General → allow Actions to run, and allow GitHub Actions to create commits on `main` (no branch protection that blocks the Actions bot).
4. Optional: Settings → Secrets and variables → Actions → New secret `GROQ_API_KEY`. The board runs without it.
5. Run the workflow once with **Actions → Update Semirara briefing → Run workflow** and approve that first run.
6. Hosting is separate. Do not turn on GitHub Pages until you want it public. This app is a Vite build, not a plain HTML file, so Pages alone will not serve it unless you add a static deploy you have approved.

All rights reserved. No license is granted for reuse until one is added.
