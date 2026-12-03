# Design — refresh cadence, privacy, and GitHub publish

Status: accepted after Goldfish review
Date: 2026-11-30
Depends on: [concepts_brief.md](./concepts_brief.md)
Review: [refresh-cadence-review.md](./refresh-cadence-review.md)

## Context

The board in `src/components/weather-dashboard.tsx` renders a checked-in snapshot from `src/data/briefing.ts`. `BRIEFING.cycloneBanner` is currently "NO ACTIVE LPA / TYPHOON". There is no scheduler. The app is not a git repository yet. Map tiles load from Esri. A Google Fonts stylesheet is linked from `src/routes/__root.tsx`.

## Goals

1. When no LPA and no tropical cyclone or typhoon is active, the next bulletin update is 07:00 or 19:00 Asia/Manila, whichever comes next.
2. While an LPA, tropical storm, or typhoon is active, updates are every 4 hours on the Manila clock: 03:00, 07:00, 11:00, 15:00, 19:00, 23:00.
3. Clearing the threat returns the board to 07:00 and 19:00. No extra pull is inserted just because the flag changed.
4. The open board reloads at the next slot so a newly published snapshot appears without a manual refresh.
5. Publishing the repo does not commit secrets, dependencies, or private operational scratch files. Visitors are told what leaves the browser.

## Non-goals

- Live weather generation or unattended scraping.
- Changing Shear Line, tide, or site facts in the 30 Nov 2026 snapshot.
- Removing the existing auth scaffold. The briefing route stays public.
- A custom analytics or cookie banner. There is no first-party tracker to disclose.

## Policy

Timezone is Philippine Standard Time, UTC+8, no daylight saving. Compute it with a fixed offset. Do not add a timezone library.

```ts
export type RefreshMode = "routine" | "alert";

export function refreshMode(cycloneActive: boolean): RefreshMode;

export function nextRefreshAt(now: Date, cycloneActive: boolean): Date;
```

`nextRefreshAt` returns the soonest slot strictly after `now`. A timestamp exactly on a slot is already due, so the next one is the following slot.

`cycloneActive` is an explicit boolean on `BRIEFING`, not a parse of banner text. It is `false` for this snapshot. Set it `true` for an LPA or any tropical cyclone from depression through super typhoon. False only when none of those exist. That single flag selects the clock.

The bulletin body still changes only by editing the snapshot and publishing. The running page reloads at `nextReloadAt`. That is the update mechanism in this design. Fail closed: never replace numbers from an unverified response.

## Interface

Header copy, under the existing cyclone chip:

- Routine: "Updates 7:00 AM and 7:00 PM PHT · next {time}"
- Alert: "LPA or cyclone · updates every 4 hours · next {time}"

A client effect schedules one reload at that instant. Cap the timer at 2^31-1 ms and reschedule if the delay was capped. Do not poll.

Footer privacy note, one short paragraph:

- No sign-in and no profile for this briefing.
- No first-party analytics.
- Esri receives the map-tile request.
- Source and author links leave the site.

Remove the Google Fonts stylesheet so a page view does not call Google. Use the system sans and mono stacks already declared as fallbacks.

## Security controls

Response headers, in `vercel.json` without removing `installCommand`:

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: SAMEORIGIN`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains`

Do not add a Content-Security-Policy in this change. Leaflet tiles and the Vite runtime need a policy that would be either too loose to matter or likely to break the map. Record that limit in `SECURITY.md`.

Repository ignore list: `node_modules`, `.env`, `.env.*`, `.vercel`, `.grok`, `screenshots`, `artifacts`, `attachments`, `*.log`. Do not commit a license that was not chosen. README states all rights reserved until a license is added.

`SECURITY.md` tells reporters not to open a public issue for a vulnerability, and states that bulletin figures are a snapshot, not a forecast feed.

## Tests

`src/lib/refresh-policy.test.ts` on `node --test`, added to the `test` script:

- Monday 30 Nov 2026 18:00 PHT, inactive → 19:00 the same day.
- 19:00:00 exactly, inactive → 07:00 the next day.
- 19:30, inactive → 07:00 the next day.
- 02:00, active → 03:00 the same day.
- 03:00 exactly, active → 07:00 the same day.
- 22:30, active → 23:00 the same day.
- 23:30, active → 03:00 the next day.
- Flag false after an alert does not keep the 4-hour clock.

## Files

- `src/lib/refresh-policy.ts` — pure functions
- `src/lib/refresh-policy.test.ts`
- `src/data/briefing.ts` — `cycloneActive` and `issuedAt`
- `src/components/weather-dashboard.tsx` — chip and reload
- `src/routes/__root.tsx` — drop Google Fonts
- `src/styles.css` — system font stacks
- `vercel.json` — headers
- `.gitignore`, `README.md`, `SECURITY.md`

## Failure modes

- Clock skew: the board can reload a few minutes early or late. Acceptable. Do not sync NTP from the page.
- Tab in the background: browsers throttle timers. The next visible focus is not specially handled; the scheduled reload is enough.
- `cycloneActive` left true after the storm: the board stays on the 4-hour clock until a person clears the flag. That is the control, not a bug.
