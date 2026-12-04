import assert from "node:assert/strict";
import test from "node:test";
import {
  buildBriefing,
  cycloneActiveFromSystems,
  isInsidePar,
  isStale,
  jmaIds,
  parseAbpw,
  parseGdacs,
  parseJtwcRss,
  shouldPublish,
  systemsFromPoints,
  collectNamedPoints,
  SITES,
} from "./briefing-lib.mjs";

const NO_WARNINGS = `<?xml version="1.0"?><rss><channel><item><title>No Active Tropical Warnings in the Northwest Pacific</title><description>There are no active tropical warnings at this time.</description></item></channel></rss>`;

const ABPW_NONE = `ABPW10 PGTW 300600
1. WESTERN NORTH PACIFIC AREA (180 TO MALAY PENINSULA):
   A. TROPICAL CYCLONE SUMMARY: NONE.
   B. TROPICAL DISTURBANCE SUMMARY: NONE.
2. SOUTH PACIFIC AREA:
   A. TROPICAL CYCLONE SUMMARY: NONE.
   B. TROPICAL DISTURBANCE SUMMARY: NONE.`;

test("PAR box includes Semirara and excludes a point east of 135E", () => {
  assert.equal(isInsidePar(12.06, 121.37), true);
  assert.equal(isInsidePar(5, 115), true);
  assert.equal(isInsidePar(25, 135), true);
  assert.equal(isInsidePar(12, 140), false);
  assert.equal(isInsidePar(4.9, 121), false);
});

test("empty JMA target list and quiet JTWC feeds are not active", () => {
  assert.deepEqual(jmaIds([]), []);
  assert.deepEqual(parseJtwcRss(NO_WARNINGS), []);
  assert.deepEqual(parseAbpw(ABPW_NONE), []);
  assert.equal(cycloneActiveFromSystems([]), false);
});

test("a cyclone inside PAR is active and one outside is not", () => {
  const inside = systemsFromPoints([{ source: "JMA", name: "TC1", category: "TY", lat: 12, lng: 122 }]);
  const outside = systemsFromPoints([{ source: "JMA", name: "TC2", category: "TS", lat: 18, lng: 150 }]);
  assert.equal(inside[0].inPar, true);
  assert.equal(cycloneActiveFromSystems(inside), true);
  assert.equal(outside[0].inPar, false);
  assert.equal(cycloneActiveFromSystems(outside), false);
});

test("a forecast point inside PAR activates even when the center is outside", () => {
  const points = collectNamedPoints(
    {
      tropicalCyclone: "TC9",
      analysis: { latitude: 18, longitude: 150, class: "TS" },
      forecast: [{ latitude: 14, longitude: 128, class: "TS" }],
    },
    "JMA",
    "TC9",
  );
  const systems = systemsFromPoints(points);
  assert.equal(systems[0].inPar, true);
  assert.equal(cycloneActiveFromSystems(systems), true);
});

test("GDACS empty collection is quiet and a PAR point is active", () => {
  assert.deepEqual(parseGdacs({ type: "FeatureCollection", features: [] }), []);
  const systems = parseGdacs({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "TEST", eventtype: "TC" },
        geometry: { type: "Point", coordinates: [121.4, 12.0] },
      },
    ],
  });
  assert.equal(systems[0].name, "TEST");
  assert.equal(systems[0].inPar, true);
});

test("stale after 13 hours", () => {
  const updated = "2026-11-30T00:00:00.000Z";
  assert.equal(isStale(updated, Date.parse("2026-11-30T12:59:00.000Z")), false);
  assert.equal(isStale(updated, Date.parse("2026-11-30T13:00:01.000Z")), true);
  assert.equal(isStale("not-a-date", Date.now()), true);
});

test("briefing JSON covers all four sites", () => {
  const sites = SITES.map((site) => ({
    ...site,
    current: {
      time: "2026-11-30T19:00",
      temperatureC: 28,
      humidityPct: 80,
      weatherCode: 3,
      weatherText: "Overcast",
      windKmh: 20,
      windDirDeg: 40,
      precipMm: 0,
      waveHeightM: site.marine ? 1.1 : null,
      wavePeriodS: site.marine ? 4 : null,
      waveDirDeg: site.marine ? 30 : null,
    },
    daily: [],
  }));
  const briefing = buildBriefing({
    now: new Date("2026-11-30T11:00:00.000Z"),
    sites,
    systems: [],
    sources: [{ name: "Open-Meteo", url: "https://open-meteo.com/", ok: true, note: "ok" }],
    summary: null,
    summarySource: "template",
  });
  assert.deepEqual(
    briefing.sites.map((site) => site.id),
    ["semirara", "calaca", "makati", "general-trias"],
  );
  assert.match(briefing.summary, /Semirara/);
  assert.match(briefing.summary, /Calaca/);
  assert.match(briefing.summary, /Makati/);
  assert.match(briefing.summary, /General Trias/);
  assert.equal(briefing.cycloneActive, false);
  assert.equal(briefing.lastUpdated, "2026-11-30T11:00:00.000Z");
});

test("7AM and 7PM PHT always publish; other slots publish only if a cyclone is active", () => {
  assert.equal(shouldPublish({ utcHour: 23, eventName: "schedule", inActions: true, cycloneActive: false }), true);
  assert.equal(shouldPublish({ utcHour: 11, eventName: "schedule", inActions: true, cycloneActive: false }), true);
  assert.equal(shouldPublish({ utcHour: 3, eventName: "schedule", inActions: true, cycloneActive: false }), false);
  assert.equal(shouldPublish({ utcHour: 15, eventName: "schedule", inActions: true, cycloneActive: true }), true);
  assert.equal(shouldPublish({ utcHour: 3, eventName: "workflow_dispatch", inActions: true, cycloneActive: false }), true);
  assert.equal(shouldPublish({ utcHour: 3, eventName: "", inActions: false, cycloneActive: false }), true);
  assert.equal(shouldPublish({ utcHour: 13, eventName: "schedule", inActions: true, cycloneActive: false, ageHours: 2 }), true);
  assert.equal(shouldPublish({ utcHour: 1, eventName: "schedule", inActions: true, cycloneActive: false, ageHours: 2 }), true);
  assert.equal(shouldPublish({ utcHour: 7, eventName: "schedule", inActions: true, cycloneActive: false, ageHours: 5 }), false);
  assert.equal(shouldPublish({ utcHour: 9, eventName: "schedule", inActions: true, cycloneActive: false, ageHours: 17 }), true);
});
