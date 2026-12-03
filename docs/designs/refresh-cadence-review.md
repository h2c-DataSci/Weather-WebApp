# Goldfish review — refresh cadence

Reviewer: stateless Goldfish (no earlier design conversation)
Verdict: revise, then accepted with the resolutions below
Date: 2026-11-30

## Resolutions

1. Tests use absolute UTC instants, including the previous-UTC-date evening and the 4-hour slots that coincide with 07:00 and 19:00. `nextRefreshAt` takes `now` and does not read the local timezone or `Date.now()`.
2. `BRIEFING.cycloneActive` is the only clock selector. True means an LPA or any tropical cyclone from depression through super typhoon.
3. The header shows the mode and the next Manila slot, with the calendar date when that slot is not today. The footer states no sign-in, no analytics, Esri tiles, and outbound links. The auth scaffold is a passthrough and is not described as an account system.
4. HSTS omits `includeSubDomains`. No CSP, recorded as an accepted gap. No private disclosure channel.
5. `.gitignore` is written before the first commit. No license file. No `.env.example`.
6. Google Fonts stylesheet removed. System font stacks only.
7. An exact slot arms the following slot so a reload cannot loop. No catch-up burst.

No production weather facts were changed.
