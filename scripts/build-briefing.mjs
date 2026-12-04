import { readFile, writeFile } from "node:fs/promises";

import {
  SITES,
  buildBriefing,
  collectNamedPoints,
  jmaIds,
  parseAbpw,
  parseGdacs,
  parseJtwcRss,
  shouldPublish,
  systemsFromPoints,
  templateSummary,
  weatherText,
} from "./briefing-lib.mjs";

const OUT = new URL("../public/briefing.json", import.meta.url);
const UA = "h2c-smpc-briefing/1.0 (operational snapshot; no key)";

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { accept: "*/*", "user-agent": UA },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

async function fetchJson(url) {
  let lastError = new Error(`No response for ${url}`);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return JSON.parse(await fetchText(url));
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function loadPrevious() {
  try {
    return JSON.parse(await readFile(OUT, "utf8"));
  } catch {
    return null;
  }
}

function sourceRow(name, url, ok, note) {
  return { name, url, ok, note };
}

function mapCurrent(payload, prior) {
  const current = payload.current;
  return {
    time: current.time,
    temperatureC: current.temperature_2m,
    humidityPct: current.relative_humidity_2m,
    weatherCode: current.weather_code,
    weatherText: weatherText(current.weather_code),
    windKmh: current.wind_speed_10m,
    windDirDeg: current.wind_direction_10m,
    precipMm: current.precipitation,
    waveHeightM: prior?.current?.waveHeightM ?? null,
    wavePeriodS: prior?.current?.wavePeriodS ?? null,
    waveDirDeg: prior?.current?.waveDirDeg ?? null,
  };
}

function mapDaily(payload) {
  const daily = payload.daily;
  return daily.time.map((date, index) => ({
    date,
    weatherCode: daily.weather_code[index],
    weatherText: weatherText(daily.weather_code[index]),
    tempMaxC: daily.temperature_2m_max[index],
    tempMinC: daily.temperature_2m_min[index],
    precipMm: daily.precipitation_sum[index],
    windMaxKmh: daily.wind_speed_10m_max[index],
    waveMaxM: null,
  }));
}

function applyMarine(payload, current, daily) {
  if (current) {
    current.waveHeightM = payload.current?.wave_height ?? null;
    current.wavePeriodS = payload.current?.wave_period ?? null;
    current.waveDirDeg = payload.current?.wave_direction ?? null;
  }
  const byDate = new Map((payload.daily?.time ?? []).map((date, index) => [date, payload.daily.wave_height_max[index]]));
  for (const day of daily) day.waveMaxM = byDate.get(day.date) ?? null;
}

async function observeSites(previous) {
  const priorSites = Array.isArray(previous?.sites) ? previous.sites : [];
  const rows = await Promise.all(
    SITES.map(async (site) => {
      const prior = priorSites.find((item) => item.id === site.id) ?? null;
      const forecastUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${site.lat}&longitude=${site.lng}` +
        "&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max" +
        "&timezone=Asia%2FManila&forecast_days=5";
      try {
        const payload = await fetchJson(forecastUrl);
        const current = mapCurrent(payload, prior);
        const daily = mapDaily(payload);
        let marineOk = !site.marine;
        let marineNote = site.marine ? "" : "inland";
        if (site.marine) {
          const marineUrl =
            `https://marine-api.open-meteo.com/v1/marine?latitude=${site.lat}&longitude=${site.lng}` +
            "&current=wave_height,wave_direction,wave_period&daily=wave_height_max&timezone=Asia%2FManila&forecast_days=5";
          try {
            applyMarine(await fetchJson(marineUrl), current, daily);
            marineOk = true;
          } catch (error) {
            marineOk = false;
            marineNote = String(error.message || error);
          }
        }
        return {
          ok: true,
          marineOk,
          marineNote,
          site: { ...site, current, daily },
        };
      } catch (error) {
        return {
          ok: false,
          marineOk: false,
          marineNote: String(error.message || error),
          site: prior ?? { ...site, current: null, daily: [] },
        };
      }
    }),
  );
  const failed = rows.filter((row) => !row.ok).map((row) => row.site.short);
  const marineFailed = rows.filter((row) => row.site.marine && !row.marineOk).map((row) => row.site.short);
  return {
    sites: rows.map((row) => row.site),
    sources: [
      sourceRow(
        "Open-Meteo",
        "https://open-meteo.com/",
        failed.length === 0,
        failed.length === 0 ? "Semirara, Calaca, Makati, and General Trias" : `Failed: ${failed.join(", ")}. ${rows.filter((row) => !row.ok).map((row) => row.marineNote).join(" | ")}`,
      ),
      sourceRow(
        "Open-Meteo Marine",
        "https://open-meteo.com/",
        marineFailed.length === 0,
        marineFailed.length === 0 ? "Waves at Semirara and Calaca" : `Wave feed failed: ${marineFailed.join(", ")}`,
      ),
    ],
  };
}

async function jma() {
  const indexUrl = "https://www.jma.go.jp/bosai/typhoon/data/targetTc.json";
  try {
    const payload = await fetchJson(indexUrl);
    const ids = jmaIds(payload);
    const points = [];
    const failures = [];
    for (const id of ids) {
      const encoded = encodeURIComponent(id);
      for (const file of ["specifications.json", "forecast.json"]) {
        const url = `https://www.jma.go.jp/bosai/typhoon/data/${encoded}/${file}`;
        try {
          collectNamedPoints(await fetchJson(url), "JMA", id, points);
        } catch (error) {
          failures.push(`${id} ${file}: ${error.message || error}`);
        }
      }
    }
    return {
      ok: true,
      systems: systemsFromPoints(points),
      source: sourceRow(
        "JMA",
        indexUrl,
        failures.length === 0,
        ids.length === 0 ? "No active JMA tropical cyclones" : failures.join("; ") || `${ids.length} cyclone file(s)`,
      ),
    };
  } catch (error) {
    return { ok: false, systems: [], source: sourceRow("JMA", indexUrl, false, String(error.message || error)) };
  }
}

async function jtwcRss() {
  const url = "https://www.metoc.navy.mil/jtwc/rss/jtwc.rss";
  try {
    const xml = await fetchText(url);
    return { ok: true, systems: parseJtwcRss(xml), source: sourceRow("JTWC RSS", url, true, "Northwest Pacific warning feed") };
  } catch (error) {
    return { ok: false, systems: [], source: sourceRow("JTWC RSS", url, false, String(error.message || error)) };
  }
}

async function abpw() {
  const url = "https://www.metoc.navy.mil/jtwc/products/abpwweb.txt";
  try {
    const text = await fetchText(url);
    return {
      ok: true,
      systems: parseAbpw(text),
      source: sourceRow("JTWC ABPW", url, true, "Significant tropical weather advisory"),
    };
  } catch (error) {
    return { ok: false, systems: [], source: sourceRow("JTWC ABPW", url, false, String(error.message || error)) };
  }
}

async function gdacs() {
  const url = "https://www.gdacs.org/xml/gdacsTC.geojson";
  try {
    const payload = await fetchJson(url);
    return {
      ok: true,
      systems: parseGdacs(payload),
      source: sourceRow("GDACS", "https://www.gdacs.org/", true, "Global Disaster Alert and Coordination System, GDACS"),
    };
  } catch (error) {
    return { ok: false, systems: [], source: sourceRow("GDACS", "https://www.gdacs.org/", false, String(error.message || error)) };
  }
}

async function groqSummary(facts) {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return null;
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "Write 2 to 4 calm sentences for SMPC sites at Semirara, Calaca, Makati, and General Trias. Use only the JSON facts. Do not invent warnings, names, or numbers.",
          },
          { role: "user", content: JSON.stringify(facts) },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const text = payload.choices?.[0]?.message?.content?.trim();
    return text || null;
  } catch {
    return null;
  }
}

const previous = await loadPrevious();
const [places, jmaResult, rssResult, abpwResult, gdacsResult] = await Promise.all([
  observeSites(previous),
  jma(),
  jtwcRss(),
  abpw(),
  gdacs(),
]);

const cycloneFeeds = [jmaResult, rssResult, abpwResult, gdacsResult];
const cycloneFeedsFailed = cycloneFeeds.every((feed) => !feed.ok);
const systems = cycloneFeedsFailed ? previous?.systems ?? [] : cycloneFeeds.flatMap((feed) => feed.systems);
const draft = buildBriefing({
  now: new Date(),
  sites: places.sites,
  systems,
  sources: [...places.sources, ...cycloneFeeds.map((feed) => feed.source)],
  summary: null,
  summarySource: "template",
});
if (cycloneFeedsFailed && previous) draft.cycloneActive = previous.cycloneActive === true;

const facts = {
  sites: draft.sites.map((site) => ({
    id: site.id,
    name: site.name,
    current: site.current,
    daily: site.daily,
  })),
  cycloneActive: draft.cycloneActive,
  systems: draft.systems,
};
const groq = await groqSummary(facts);
draft.summary = groq || templateSummary(draft);
draft.summarySource = groq ? "groq" : "template";

const publish = shouldPublish({
  utcHour: new Date().getUTCHours(),
  eventName: process.env.GITHUB_EVENT_NAME || "",
  inActions: process.env.GITHUB_ACTIONS === "true",
  cycloneActive: draft.cycloneActive === true || (cycloneFeedsFailed && previous?.cycloneActive === true),
  ageHours: previous?.lastUpdated ? (Date.now() - Date.parse(previous.lastUpdated)) / 3_600_000 : Infinity,
});

if (!publish) {
  console.log("Quiet 4-hour slot and no cyclone in PAR. Briefing file left unchanged.");
  process.exit(0);
}

await writeFile(OUT, `${JSON.stringify(draft, null, 2)}\n`);
console.log(`Wrote ${OUT.pathname} cycloneActive=${draft.cycloneActive} summary=${draft.summarySource}`);
