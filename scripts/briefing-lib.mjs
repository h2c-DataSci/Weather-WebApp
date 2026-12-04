/** Four SMPC places. Coordinates match src/data/briefing.ts. */
export const SITES = [
  {
    id: "semirara",
    short: "Semirara",
    name: "Semirara Island, Antique",
    role: "Coal mine & port",
    lat: 12.05972,
    lng: 121.3667,
    marine: true,
  },
  {
    id: "calaca",
    short: "Calaca",
    name: "Calaca, Batangas",
    role: "Power plant",
    lat: 13.9303,
    lng: 120.7886,
    marine: true,
  },
  {
    id: "makati",
    short: "Makati",
    name: "Makati City",
    role: "Corporate HQ, Makati City",
    lat: 14.5503,
    lng: 121.0327,
    marine: false,
  },
  {
    id: "general-trias",
    short: "General Trias",
    name: "General Trias, Cavite",
    role: "CALABARZON",
    lat: 14.387,
    lng: 120.882,
    marine: false,
  },
];

export const PAR = { latMin: 5, latMax: 25, lngMin: 115, lngMax: 135 };
export const STALE_MS = 13 * 60 * 60 * 1000;

const WMO = [
  [0, "Clear"],
  [1, "Mainly clear"],
  [2, "Partly cloudy"],
  [3, "Overcast"],
  [45, "Fog"],
  [48, "Rime fog"],
  [51, "Light drizzle"],
  [53, "Drizzle"],
  [55, "Heavy drizzle"],
  [61, "Light rain"],
  [63, "Rain"],
  [65, "Heavy rain"],
  [71, "Light snow"],
  [80, "Rain showers"],
  [81, "Heavy showers"],
  [82, "Violent showers"],
  [95, "Thunderstorm"],
  [96, "Thunderstorm with hail"],
  [99, "Heavy thunderstorm with hail"],
];

export function weatherText(code) {
  const n = Number(code);
  let label = "Unknown conditions";
  for (const [value, name] of WMO) {
    if (n >= value) label = name;
  }
  return label;
}

export function isInsidePar(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= PAR.latMin &&
    lat <= PAR.latMax &&
    lng >= PAR.lngMin &&
    lng <= PAR.lngMax
  );
}

export function isStale(lastUpdated, nowMs) {
  const t = Date.parse(lastUpdated);
  if (!Number.isFinite(t)) return true;
  return nowMs - t > STALE_MS;
}

function asNum(value) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function jmaIds(payload) {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.tropicalCyclones)
      ? payload.tropicalCyclones
      : [];
  return list
    .map((item) => (typeof item === "string" ? item : item?.tropicalCyclone || item?.id || ""))
    .map((id) => String(id).trim())
    .filter(Boolean);
}

function pushPoint(out, point) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return;
  const key = `${point.source}|${point.name}|${point.lat.toFixed(2)}|${point.lng.toFixed(2)}`;
  if (out.some((item) => item.key === key)) return;
  out.push({ ...point, key });
}

/** Named latitude/longitude fields, plus center pairs. GeoJSON coordinates are [lng, lat]. */
export function collectNamedPoints(node, source, inheritedName, out = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectNamedPoints(item, source, inheritedName, out);
    return out;
  }
  if (!node || typeof node !== "object") return out;
  const name = String(node.tropicalCyclone || node.name || node.typhoonNumber || inheritedName || `${source} system`);
  const category = String(node.class || node.category || node.intensityClass || node.grade || "TC");
  const lat = asNum(node.latitude ?? node.lat);
  const lng = asNum(node.longitude ?? node.lon ?? node.lng);
  if (lat != null && lng != null) pushPoint(out, { source, name, category, lat, lng });
  if (Array.isArray(node.center) && node.center.length >= 2) {
    const a = asNum(node.center[0]);
    const b = asNum(node.center[1]);
    if (a != null && b != null) {
      const lat2 = Math.abs(a) <= 90 && Math.abs(b) > 90 ? a : Math.abs(b) <= 90 ? b : a;
      const lng2 = lat2 === a ? b : a;
      pushPoint(out, { source, name, category, lat: lat2, lng: lng2 });
    }
  }
  if (Array.isArray(node.coordinates)) flattenGeoCoordinates(node.coordinates, source, name, category, out);
  for (const value of Object.values(node)) {
    if (value && typeof value === "object") collectNamedPoints(value, source, name, out);
  }
  return out;
}

function flattenGeoCoordinates(coords, source, name, category, out) {
  if (!Array.isArray(coords) || coords.length === 0) return;
  if (typeof coords[0] === "number") {
    const lng = asNum(coords[0]);
    const lat = asNum(coords[1]);
    if (lat != null && lng != null) pushPoint(out, { source, name, category, lat, lng });
    return;
  }
  for (const item of coords) flattenGeoCoordinates(item, source, name, category, out);
}

export function systemsFromPoints(points) {
  const groups = new Map();
  for (const point of points) {
    const id = `${point.source}|${point.name}`;
    const group = groups.get(id) ?? {
      source: point.source,
      name: point.name,
      category: point.category,
      lat: point.lat,
      lng: point.lng,
      inPar: false,
      forecastEntersPar: false,
    };
    const inside = isInsidePar(point.lat, point.lng);
    if (inside) {
      group.inPar = true;
      group.forecastEntersPar = true;
      group.lat = point.lat;
      group.lng = point.lng;
      group.category = point.category || group.category;
    }
    groups.set(id, group);
  }
  return [...groups.values()].map(({ ...system }) => system);
}

export function cycloneActiveFromSystems(systems) {
  return systems.some((system) => system.inPar || system.forecastEntersPar);
}

const COORD_RE = /(\d{1,2}(?:\.\d+)?)\s*([NS])\s*[,/]?\s*(\d{1,3}(?:\.\d+)?)\s*([EW])/gi;

export function coordinatesInText(text) {
  const points = [];
  for (const match of String(text).matchAll(COORD_RE)) {
    let lat = Number(match[1]);
    let lng = Number(match[3]);
    if (match[2].toUpperCase() === "S") lat = -lat;
    if (match[4].toUpperCase() === "W") lng = -lng;
    points.push({ lat, lng });
  }
  return points;
}

export function parseAbpw(text) {
  const west = String(text).split(/2\.\s+SOUTH PACIFIC/i)[0] ?? "";
  const cycloneNone = /TROPICAL CYCLONE SUMMARY:\s*NONE/i.test(west);
  const disturbanceNone = /TROPICAL DISTURBANCE SUMMARY:\s*NONE/i.test(west);
  if (cycloneNone && disturbanceNone) return [];
  const points = coordinatesInText(west).map((point) => ({
    source: "JTWC",
    name: "JTWC western North Pacific system",
    category: /TYPHOON/i.test(west) ? "TY" : /TROPICAL STORM/i.test(west) ? "TS" : /DEPRESSION|LPA/i.test(west) ? "TD" : "Disturbance",
    ...point,
  }));
  return systemsFromPoints(points);
}

export function parseJtwcRss(xml) {
  const items = [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((match) => match[1] ?? "");
  const quiet = items.length > 0 && items.every((item) => /no active tropical warnings/i.test(item));
  if (quiet) return [];
  const points = [];
  for (const item of items) {
    if (/no active tropical warnings/i.test(item)) continue;
    for (const point of coordinatesInText(item)) {
      points.push({
        source: "JTWC",
        name: "JTWC warning",
        category: "TC",
        ...point,
      });
    }
  }
  return systemsFromPoints(points);
}

export function parseGdacs(payload) {
  const features = Array.isArray(payload?.features) ? payload.features : [];
  const points = [];
  for (const feature of features) {
    const props = feature?.properties ?? {};
    const name = String(props.name || props.eventname || props.htmldescription || "GDACS tropical cyclone");
    const category = String(props.eventtype || props.severity || "TC");
    flattenGeoCoordinates(feature?.geometry?.coordinates, "GDACS", name, category, points);
  }
  return systemsFromPoints(points);
}

/**
 * GitHub can start scheduled runs hours late or skip them, so a publish slot
 * is a window, not one exact hour: 7 PM slot = 11–14 UTC, 7 AM slot = 23–02 UTC.
 * A briefing older than 12 hours (a missed slot) is always refreshed.
 */
export function shouldPublish({ utcHour, eventName, inActions, cycloneActive, ageHours }) {
  if (!inActions || eventName === "workflow_dispatch") return true;
  if ((utcHour >= 11 && utcHour <= 14) || utcHour === 23 || utcHour <= 2) return true;
  if (typeof ageHours === "number" && ageHours >= 12) return true;
  return cycloneActive === true;
}

export function templateSummary({ sites, cycloneActive, systems }) {
  const named = (systems ?? [])
    .filter((system) => system.inPar || system.forecastEntersPar)
    .map((system) => system.name)
    .join(", ");
  const cyclone = cycloneActive
    ? `A tracked system is inside the PAR watch box or forecast to enter it${named ? `: ${named}` : ""}.`
    : "No JMA, JTWC, or GDACS system is inside the PAR watch box or forecast to enter it.";
  const places = (sites ?? [])
    .map((site) => {
      const current = site.current;
      if (!current) return `${site.short} observations were not available`;
      const waves =
        site.marine && current.waveHeightM != null ? `, waves ${current.waveHeightM.toFixed(1)} m` : "";
      return `${site.short} is ${current.weatherText.toLowerCase()} at ${current.temperatureC.toFixed(0)}°C, wind ${Math.round(current.windKmh)} km/h${waves}`;
    })
    .join(". ");
  return `${places}. ${cyclone}`;
}

export function buildBriefing({ now, sites, systems, sources, summary, summarySource }) {
  const unique = [];
  for (const system of systems) {
    const id = `${system.source}|${system.name}`;
    const prior = unique.find((item) => `${item.source}|${item.name}` === id);
    if (!prior) unique.push({ ...system });
    else {
      prior.inPar = prior.inPar || system.inPar;
      prior.forecastEntersPar = prior.forecastEntersPar || system.forecastEntersPar || prior.inPar;
      if (system.inPar) {
        prior.lat = system.lat;
        prior.lng = system.lng;
      }
    }
  }
  const cycloneActive = cycloneActiveFromSystems(unique);
  return {
    sites,
    lastUpdated: now.toISOString(),
    timezone: "Asia/Manila",
    cycloneActive,
    summary: summary || templateSummary({ sites, cycloneActive, systems: unique }),
    summarySource: summarySource || "template",
    systems: unique,
    sources,
    credits: [
      "Open-Meteo",
      "Japan Meteorological Agency",
      "Joint Typhoon Warning Center",
      "Global Disaster Alert and Coordination System, GDACS",
      "PAGASA via the public @dost_pagasa timeline (not an automated data source)",
    ],
  };
}
