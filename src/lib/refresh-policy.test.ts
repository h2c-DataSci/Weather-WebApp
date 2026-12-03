import assert from "node:assert/strict";
import test from "node:test";
import { formatNextRefresh, nextRefreshAt, refreshMode } from "./refresh-policy.ts";

function at(iso: string) {
  return new Date(iso);
}

test("inactive 18:00 PHT goes to 19:00 the same day", () => {
  const now = at("2026-11-30T10:00:00Z");
  assert.equal(nextRefreshAt(now, false).toISOString(), "2026-11-30T11:00:00.000Z");
});

test("inactive exactly 19:00 PHT goes to 07:00 the next day", () => {
  const now = at("2026-11-30T11:00:00Z");
  assert.equal(nextRefreshAt(now, false).toISOString(), "2026-11-30T23:00:00.000Z");
});

test("inactive 19:30 PHT goes to 07:00 the next day", () => {
  const now = at("2026-11-30T11:30:00Z");
  assert.equal(nextRefreshAt(now, false).toISOString(), "2026-11-30T23:00:00.000Z");
});

test("active 02:00 PHT goes to 03:00", () => {
  const now = at("2026-11-29T18:00:00Z");
  assert.equal(nextRefreshAt(now, true).toISOString(), "2026-11-29T19:00:00.000Z");
});

test("active exactly 03:00 PHT goes to 07:00", () => {
  const now = at("2026-11-29T19:00:00Z");
  assert.equal(nextRefreshAt(now, true).toISOString(), "2026-11-29T23:00:00.000Z");
});

test("active 22:30 PHT goes to 23:00", () => {
  const now = at("2026-11-30T14:30:00Z");
  assert.equal(nextRefreshAt(now, true).toISOString(), "2026-11-30T15:00:00.000Z");
});

test("active 23:30 PHT goes to 03:00 the next day", () => {
  const now = at("2026-11-30T15:30:00Z");
  assert.equal(nextRefreshAt(now, true).toISOString(), "2026-11-30T19:00:00.000Z");
});

test("clearing the threat leaves the 4-hour clock", () => {
  assert.equal(nextRefreshAt(at("2026-11-30T02:00:00Z"), false).toISOString(), "2026-11-30T11:00:00.000Z");
  assert.equal(nextRefreshAt(at("2026-11-29T18:00:00Z"), false).toISOString(), "2026-11-29T23:00:00.000Z");
});

test("shared slots stay on the 4-hour grid while the threat is active", () => {
  assert.equal(nextRefreshAt(at("2026-11-29T23:00:00Z"), true).toISOString(), "2026-11-30T03:00:00.000Z");
  assert.equal(nextRefreshAt(at("2026-11-30T11:00:00Z"), true).toISOString(), "2026-11-30T15:00:00.000Z");
});

test("mode follows the boolean only", () => {
  assert.equal(refreshMode(false), "routine");
  assert.equal(refreshMode(true), "alert");
});

test("next-day label includes the Manila date", () => {
  const now = at("2026-11-30T11:30:00Z");
  const next = nextRefreshAt(now, false);
  assert.equal(formatNextRefresh(next, now), "7:00 AM PHT Dec 1");
});
