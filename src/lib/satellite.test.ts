import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  formatStampPht,
  isNewerThan,
  latestFrames,
  parseSatImgOptions,
  parseTargetTimes,
  parseTyphoonFiles,
  satImageUrl,
  typhoonIds,
  withinHours,
} from "./satellite.ts";

const SITES_BRIEF = readFileSync(new URL("../data/briefing.ts", import.meta.url), "utf8");
const SITES_LIB = readFileSync(new URL("../../scripts/briefing-lib.mjs", import.meta.url), "utf8");

test("four SMPC sites keep their coordinates and marine flags", () => {
  const expected = [
    ["semirara", "12.05972", "121.3667", "marine: true"],
    ["calaca", "13.9303", "120.7886", "marine: true"],
    ["makati", "14.5503", "121.0327", "marine: false"],
    ["general-trias", "14.387", "120.882", "marine: false"],
  ];
  for (const [id, lat, lng, marine] of expected) {
    assert.match(SITES_BRIEF, new RegExp(`id: "${id}"[\\s\\S]*?lat: ${lat},\\s*lng: ${lng},`));
    assert.match(SITES_LIB, new RegExp(`id: "${id}"[\\s\\S]*?lat: ${lat},\\s*lng: ${lng},[\\s\\S]*?${marine}`));
  }
});

test("five reference polygons keep their coordinates", () => {
  const polygons = [
    `export const PAR_COORDS: [number, number][] = [
  [5, 115],
  [15, 115],
  [21, 120],
  [25, 120],
  [25, 135],
  [5, 135],
  [5, 115],
];`,
    `export const TCAD_COORDS: [number, number][] = [
  [4, 114],
  [27, 114],
  [27, 145],
  [4, 145],
  [4, 114],
];`,
    `coords: [
      [14.9, 120.12],
      [15.3, 120.7],
      [15.15, 121.7],
      [14.7, 123.05],
      [13.7, 122.9],
      [13.05, 122.05],
      [12.28, 121.35],
      [12.32, 120.15],
      [13.5, 120.02],
      [14.9, 120.12],
    ]`,
    `coords: [
      [20.95, 121.55],
      [20.45, 122.35],
      [18.5, 122.55],
      [16.85, 122.45],
      [16.15, 121.55],
      [15.95, 120.85],
      [16.55, 120.15],
      [18.35, 120.05],
      [18.7, 120.85],
      [20.55, 121.05],
      [20.95, 121.55],
    ]`,
    `coords: [
      [12.5, 120.35],
      [12.5, 122.9],
      [12.75, 125.3],
      [10.9, 126.25],
      [7.6, 126.7],
      [5.45, 126.1],
      [5.5, 121.9],
      [7.3, 121.45],
      [9.9, 122.9],
      [11.25, 122.05],
      [11.75, 120.95],
      [12.22, 120.28],
      [12.5, 120.35],
    ]`,
  ];
  assert.equal(polygons.length, 5);
  for (const polygon of polygons) assert.ok(SITES_BRIEF.includes(polygon), polygon.slice(0, 40));
  assert.match(SITES_BRIEF, /name: "Shear Line"/);
  assert.match(SITES_BRIEF, /name: "Amihan"/);
  assert.match(SITES_BRIEF, /name: "Easterlies"/);
});

test("Himawari targetTimes keep stamp order and the latest frames", () => {
  const frames = parseTargetTimes([
    { basetime: "20261130120000", validtime: "20261130120000" },
    { basetime: "bad", validtime: "20261130121000" },
    { basetime: "20261130121000", validtime: "20261130121000" },
  ]);
  assert.equal(frames.length, 2);
  assert.equal(frames[1]?.time.toISOString(), "2026-11-30T12:10:00.000Z");
  assert.equal(formatStampPht(frames[1]!.time), "20:10 PHT, 30 Nov");
  assert.equal(latestFrames(frames, 1)[0]?.validtime, "20261130121000");
  assert.equal(isNewerThan(frames[1]!.time, Date.parse("2026-11-30T12:50:00Z"), 40 * 60 * 1000), true);
  assert.equal(isNewerThan(frames[1]!.time, Date.parse("2026-11-30T12:50:01Z"), 40 * 60 * 1000), false);
});

test("MSC option list parses newest-first times and ignores area names", () => {
  const html = `<select>
    <option value="fd_">Full Disk</option>
    <option value=1300>13:10 UTC 30 November 2026</option>
    <option value="1250">13:00 UTC 30 November 2026</option>
    <option value="1340">13:50 UTC 29 November 2026</option>
  </select>`;
  const frames = parseSatImgOptions(html);
  assert.deepEqual(frames.map((frame) => frame.hhmm), ["1300", "1250", "1340"]);
  assert.equal(frames[0]?.time?.toISOString(), "2026-11-30T13:10:00.000Z");
  assert.deepEqual(withinHours(frames, 3).map((frame) => frame.hhmm), ["1300", "1250"]);
  assert.equal(satImageUrl("se2", "snd", "1300"), "https://www.data.jma.go.jp/mscweb/data/himawari/img/se2/se2_snd_1300.jpg");
  assert.equal(satImageUrl("fd", "b13", "1300"), "https://www.data.jma.go.jp/mscweb/data/himawari/img/fd_/fd__b13_1300.jpg");
  assert.equal(satImageUrl("se2", "snd", "clock"), "");
});

test("empty typhoon index and a positioned storm", () => {
  assert.deepEqual(typhoonIds([]), []);
  assert.deepEqual(typhoonIds({}), []);
  const storm = parseTyphoonFiles(
    "TC0000",
    "TEST",
    {
      name: "TEST",
      analysis: [{ validtime: "2026-11-01T00:00:00Z", latitude: 14.2, longitude: 128.4, class: "TS", pressure: 990, maxWind: 23, direction: "NW", speed: 15 }],
    },
    {
      forecast: [{ validtime: "2026-11-01T12:00:00Z", latitude: 16.1, longitude: 126.2, class: "STS", probabilityRadius: 110, stormWarningArea: 300 }],
    },
  );
  assert.equal(storm.name, "TEST");
  assert.equal(storm.past.length, 1);
  assert.equal(storm.past[0]?.category, "TS");
  assert.equal(storm.past[0]?.pressureHpa, 990);
  assert.equal(storm.forecast[0]?.probabilityKm, 110);
  assert.equal(storm.forecast[0]?.stormKm, 300);
  assert.equal(storm.forecast[0]?.forecast, true);
  assert.deepEqual(storm.circles, []);
});

test("official JMA typhoon parts keep the published track, circle, and storm area", () => {
  const ids = typhoonIds([{ tropicalCyclone: "TC2615", typhoonNumber: "2613", category: "TY" }]);
  assert.equal(ids[0]?.category, "TY");
  const storm = parseTyphoonFiles(
    "TC2615",
    "2613",
    [
      { part: "title", typhoonNumber: "2613", name: { en: "Dolphin" }, category: { en: "TY" } },
      {
        part: { en: "Analysis" },
        advancedHours: 0,
        category: { en: "TY" },
        pressure: "950",
        maximumWind: { sustained: { "m/s": "40" } },
        course: "West",
        speed: { "km/h": "20" },
        position: { deg: [26.2, 133.4] },
        validtime: { UTC: "2026-08-06T02:00:00Z" },
      },
    ],
    [
      {
        part: { en: "Analysis" },
        advancedHours: 0,
        center: [26.2, 133.4],
        track: { preTyphoon: [[13, 179.6], [13, 179.6]], typhoon: [[26.2, 133.4]] },
      },
      {
        part: { en: "Forecast for 12 hours ahead" },
        advancedHours: 12,
        center: [24.9, 144.2],
        probabilityCircle: { radius: 46300, tangent: [[[24.49, 144.29], [25, 147.2]]] },
        stormWarningArea: { arc: [[[26.2, 133.4], 185200, [0, 360]]], line: [[[22.72, 144.81], [23.39, 147.65]]] },
      },
    ],
    "TY",
  );
  assert.equal(storm.name, "Dolphin");
  assert.equal(storm.past.length, 2);
  assert.equal(storm.past[1]?.pressureHpa, 950);
  assert.equal(storm.past[1]?.windMs, 40);
  assert.equal(storm.past[1]?.movement, "West 20 km/h");
  assert.equal(formatStampPht(new Date(storm.past[1]!.time!)), "10:00 PHT, 6 Aug");
  assert.equal(storm.forecast[0]?.probabilityKm, 46.3);
  assert.equal(storm.circles[0]?.radiusM, 46300);
  assert.equal(storm.circles[0]?.tangents.length, 1);
  assert.equal(storm.stormArcs[0]?.radiusM, 185200);
  assert.equal(storm.stormLines.length, 1);
});
