# PH Weather & SMPC Risk Command

Automatic weather board for four places:

- Semirara Island, Antique — coal mine & port, including waves
- Calaca, Batangas — power plant, including waves
- Makati City — corporate HQ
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

## Hosting

The site is a static build published to GitHub Pages by `.github/workflows/pages.yml` (`npm run build:pages`, served under `/Weather-WebApp/`). Sign-in is off and there is no server. The Pages workflow runs on every push to `main` and after each successful "Update SMPC briefing" run, so a new `public/briefing.json` goes live automatically.

The scheduled job needs Actions to be allowed to commit to `main`. `GROQ_API_KEY` is an optional Actions secret; the board runs without it.

All rights reserved. No license is granted for reuse until one is added.
