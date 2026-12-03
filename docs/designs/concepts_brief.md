# Concepts brief — briefing cadence and publish controls

Status: approved for draft
Date: 2026-11-30

## Problem

The PH Weather and SMPC Risk Command board is a verified snapshot. Operators need a fixed rhythm: publish and reload at 07:00 and 19:00 Philippine time when no low-pressure area or tropical cyclone is active, and every 4 hours while one is active. When the threat clears, the board returns to the twice-daily rhythm. The repository must be safe to publish on GitHub.

## Decision

Clock time in Asia/Manila decides the next update. The active-threat flag on the verified bulletin decides which clock is used. The browser does not invent weather and does not write the bulletin.

## Rejected

- Scraping PAGASA or JTWC inside this change. A bad parse could overwrite a verified bulletin. A later design can add an allowlisted ingest that fails closed.
- Updating "4 hours after detection" instead of the clock. Shift changes are easier when slots are 03:00, 07:00, 11:00, 15:00, 19:00, and 23:00.
- A sign-in wall. The board is a public briefing.
