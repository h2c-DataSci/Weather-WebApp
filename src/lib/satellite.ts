/** Pure parsers for JMA Himawari frames, MSC image lists, and typhoon tracks. */

export type HimawariFrame = {
  basetime: string;
  validtime: string;
  time: Date;
};

export type SatFrame = {
  hhmm: string;
  label: string;
  time: Date | null;
};

export type TyphoonPoint = {
  lat: number;
  lng: number;
  time: string | null;
  category: string;
  pressureHpa: number | null;
  windMs: number | null;
  movement: string | null;
  probabilityKm: number | null;
  stormKm: number | null;
  forecast: boolean;
};

export type TyphoonCircle = {
  lat: number;
  lng: number;
  radiusM: number;
  tangents: [number, number][][];
};

export type TyphoonArc = {
  lat: number;
  lng: number;
  radiusM: number;
  start: number;
  end: number;
};

export type TyphoonTrack = {
  id: string;
  name: string;
  past: TyphoonPoint[];
  forecast: TyphoonPoint[];
  circles: TyphoonCircle[];
  stormArcs: TyphoonArc[];
  stormLines: [number, number][][];
};

const STAMP = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function parseHimawariStamp(stamp: string): Date {
  const match = STAMP.exec(stamp);
  if (!match) return new Date(NaN);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6])));
}

export function parseTargetTimes(payload: unknown): HimawariFrame[] {
  if (!Array.isArray(payload)) return [];
  const frames: HimawariFrame[] = [];
  for (const item of payload) {
    if (!item || typeof item !== "object") continue;
    const row = item as { basetime?: unknown; validtime?: unknown };
    if (typeof row.basetime !== "string" || typeof row.validtime !== "string") continue;
    if (!STAMP.test(row.basetime) || !STAMP.test(row.validtime)) continue;
    const time = parseHimawariStamp(row.validtime);
    if (Number.isNaN(time.getTime())) continue;
    frames.push({ basetime: row.basetime, validtime: row.validtime, time });
  }
  return frames;
}

export function latestFrames(frames: HimawariFrame[], count = 18): HimawariFrame[] {
  if (count < 1) return [];
  return frames.slice(-count);
}

export function isNewerThan(time: Date, nowMs: number, maxAgeMs: number) {
  return nowMs - time.getTime() <= maxAgeMs;
}

export function formatStampPht(time: Date): string {
  if (Number.isNaN(time.getTime())) return "Unknown time";
  const shifted = new Date(time.getTime() + 8 * 60 * 60 * 1000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hour = String(shifted.getUTCHours()).padStart(2, "0");
  const minute = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hour}:${minute} PHT, ${shifted.getUTCDate()} ${months[shifted.getUTCMonth()]}`;
}

export function parseUtcLabel(label: string): Date | null {
  const match = /(\d{1,2}):(\d{2})\s+UTC\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(label);
  if (!match) return null;
  const month = MONTHS.indexOf(match[4].slice(0, 3).toLowerCase());
  if (month < 0) return null;
  return new Date(Date.UTC(Number(match[5]), month, Number(match[3]), Number(match[1]), Number(match[2])));
}

export function parseSatImgOptions(html: string): SatFrame[] {
  const frames: SatFrame[] = [];
  const pattern = /<option\b[^>]*\bvalue=["']?(\d{4})["']?[^>]*>([\s\S]*?)<\/option>/gi;
  for (const match of html.matchAll(pattern)) {
    const label = (match[2] ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    frames.push({ hhmm: match[1] ?? "", label, time: parseUtcLabel(label) });
  }
  return frames;
}

export function withinHours(frames: SatFrame[], hours: number): SatFrame[] {
  const newest = frames.find((frame) => frame.time)?.time;
  if (!newest) return frames.slice(0, Math.max(1, hours * 6));
  const span = hours * 60 * 60 * 1000;
  return frames.filter((frame) => frame.time && newest.getTime() - frame.time.getTime() <= span);
}

export function satImageUrl(area: "se2" | "fd", product: string, hhmm: string): string {
  if (!/^\d{4}$/.test(hhmm) || !/^[a-z0-9]{2,4}$/.test(product)) return "";
  if (area === "fd") return `https://www.data.jma.go.jp/mscweb/data/himawari/img/fd_/fd__${product}_${hhmm}.jpg`;
  return `https://www.data.jma.go.jp/mscweb/data/himawari/img/se2/se2_${product}_${hhmm}.jpg`;
}

export function himawariTileTemplate(frame: HimawariFrame, band: string, product: string): string {
  return `https://www.jma.go.jp/bosai/himawari/data/satimg/${frame.basetime}/fd/${frame.validtime}/${band}/${product}/{z}/{x}/{y}.jpg`;
}

function asNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

function radiusKm(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && "radius" in value) return asNumber((value as { radius?: unknown }).radius);
  return null;
}

function pointFrom(node: Record<string, unknown>, forecast: boolean): TyphoonPoint | null {
  const lat = asNumber(node.latitude ?? node.lat);
  const lng = asNumber(node.longitude ?? node.lon ?? node.lng);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const direction = typeof node.direction === "string" ? node.direction : "";
  const speed = asNumber(node.speed ?? node.movementSpeed);
  const movement = [direction, speed == null ? "" : `${speed}`].filter(Boolean).join(" ") || null;
  return {
    lat,
    lng,
    time: typeof node.validtime === "string" ? node.validtime : typeof node.time === "string" ? node.time : null,
    category: String(node.class ?? node.category ?? node.grade ?? "TC"),
    pressureHpa: asNumber(node.pressure ?? node.centralPressure),
    windMs: asNumber(node.maxWind ?? node.windSpeed ?? node.maxwind ?? node.wind),
    movement,
    probabilityKm: radiusKm(node.probabilityRadius ?? node.probabilityCircle ?? node.r70),
    stormKm: radiusKm(node.stormWarningArea ?? node.stormArea ?? node.warningArea),
    forecast,
  };
}

function collectPoints(node: unknown, forecast: boolean, out: TyphoonPoint[]) {
  if (Array.isArray(node)) {
    for (const item of node) collectPoints(item, forecast, out);
    return;
  }
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const point = pointFrom(record, forecast);
  if (point) out.push(point);
  for (const [key, value] of Object.entries(record)) {
    collectPoints(value, forecast || /forecast/i.test(key), out);
  }
}

export function typhoonIds(payload: unknown): { id: string; name: string; category: string }[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { tropicalCyclones?: unknown }).tropicalCyclones)
      ? (payload as { tropicalCyclones: unknown[] }).tropicalCyclones
      : [];
  return list
    .map((item) => {
      if (typeof item === "string") return { id: item.trim(), name: item.trim(), category: "" };
      if (!item || typeof item !== "object") return { id: "", name: "", category: "" };
      const row = item as { tropicalCyclone?: unknown; id?: unknown; name?: unknown; typhoonNumber?: unknown; category?: unknown };
      const id = String(row.tropicalCyclone || row.id || "").trim();
      const name = String(row.name || row.typhoonNumber || id).trim();
      const category = typeof row.category === "string" ? row.category.trim() : "";
      return { id, name, category };
    })
    .filter((item) => item.id.length > 0);
}

function isJmaParts(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.some((item) => !!item && typeof item === "object" && "part" in item);
}

function labelOf(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value && typeof value === "object") {
    const row = value as { en?: unknown; jp?: unknown };
    if (typeof row.en === "string" && row.en.trim()) return row.en.trim();
    if (typeof row.jp === "string") return row.jp.trim();
  }
  return "";
}

function latLngPair(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lat = asNumber(value[0]);
  const lng = asNumber(value[1]);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lat, lng];
}

function latLngList(value: unknown): [number, number][] {
  if (!Array.isArray(value)) return [];
  const pairs: [number, number][] = [];
  for (const item of value) {
    const pair = latLngPair(item);
    if (pair) pairs.push(pair);
  }
  return pairs;
}

function timeOf(node: Record<string, unknown>): string | null {
  const valid = node.validtime;
  if (typeof valid === "string") return valid;
  if (valid && typeof valid === "object") {
    const row = valid as { UTC?: unknown; JST?: unknown };
    if (typeof row.UTC === "string") return row.UTC;
    if (typeof row.JST === "string") return row.JST;
  }
  return typeof node.time === "string" ? node.time : null;
}

function windOf(node: Record<string, unknown>): number | null {
  const wind = node.maximumWind;
  if (wind && typeof wind === "object") {
    const sustained = (wind as { sustained?: unknown }).sustained;
    if (sustained && typeof sustained === "object") {
      const row = sustained as Record<string, unknown>;
      const speed = asNumber(row["m/s"] ?? row.ms);
      if (speed != null) return speed;
    }
  }
  return asNumber(node.maxWind ?? node.windSpeed ?? node.wind);
}

function movementOf(node: Record<string, unknown>): string | null {
  const course = labelOf(node.course) || (typeof node.direction === "string" ? node.direction : "");
  const speed = node.speed;
  let speedText = "";
  if (typeof speed === "number" || typeof speed === "string") speedText = String(speed);
  else if (speed && typeof speed === "object") {
    const row = speed as Record<string, unknown>;
    if (row["km/h"] != null) speedText = `${row["km/h"]} km/h`;
    else if (row.kt != null) speedText = `${row.kt} kt`;
  }
  const text = [course, speedText].filter(Boolean).join(" ");
  return text || null;
}

function centerOf(node: Record<string, unknown>): [number, number] | null {
  const position = node.position;
  const degrees = position && typeof position === "object" ? (position as { deg?: unknown }).deg : null;
  return latLngPair(node.center) ?? latLngPair(degrees);
}

function linePairs(value: unknown): [number, number][][] {
  if (!Array.isArray(value)) return [];
  const lines: [number, number][][] = [];
  for (const item of value) {
    const pairs = latLngList(item);
    if (pairs.length >= 2) lines.push(pairs);
  }
  return lines;
}

function arcsOf(area: unknown): TyphoonArc[] {
  if (!area || typeof area !== "object" || !Array.isArray((area as { arc?: unknown }).arc)) return [];
  const arcs: TyphoonArc[] = [];
  for (const arc of (area as { arc: unknown[] }).arc) {
    if (!Array.isArray(arc) || arc.length < 3) continue;
    const center = latLngPair(arc[0]);
    const radiusM = asNumber(arc[1]);
    const angles = Array.isArray(arc[2]) ? arc[2] : [];
    const start = asNumber(angles[0]);
    const end = asNumber(angles[1]);
    if (!center || radiusM == null || start == null || end == null) continue;
    arcs.push({ lat: center[0], lng: center[1], radiusM, start, end });
  }
  return arcs;
}

function partHours(node: Record<string, unknown>): number {
  return asNumber(node.advancedHours) ?? -1;
}

function parseOfficialTyphoon(id: string, name: string, category: string, specification: unknown, forecast: unknown): TyphoonTrack {
  const specParts = isJmaParts(specification) ? specification : [];
  const forecastParts = isJmaParts(forecast) ? forecast : [];
  const title = specParts.find((part) => part.part === "title") ?? forecastParts.find((part) => part.part === "title");
  const english = title ? labelOf(title.name) : "";
  const number = title && (typeof title.typhoonNumber === "string" || typeof title.typhoonNumber === "number") ? String(title.typhoonNumber) : "";
  const specByHour = new Map(specParts.filter((part) => partHours(part) >= 0).map((part) => [partHours(part), part]));
  const analysis = specByHour.get(0);
  const trackPart = forecastParts.find((part) => part.track && typeof part.track === "object") ?? forecastParts.find((part) => partHours(part) === 0);
  const track = trackPart?.track && typeof trackPart.track === "object" ? (trackPart.track as { preTyphoon?: unknown; typhoon?: unknown }) : null;
  const rawTrack = track ? [...latLngList(track.preTyphoon), ...latLngList(track.typhoon)] : [];
  const deduped = rawTrack.filter((pair, index) => index === 0 || pair[0] !== rawTrack[index - 1]?.[0] || pair[1] !== rawTrack[index - 1]?.[1]);
  const analysisCenter = (analysis ? centerOf(analysis) : null) ?? (trackPart ? centerOf(trackPart) : null);
  const pastPairs = deduped.length > 0 ? deduped : analysisCenter ? [analysisCenter] : [];
  const analysisCategory = (analysis ? labelOf(analysis.category) : "") || category || "TC";
  const past: TyphoonPoint[] = pastPairs.map((pair, index) => {
    const current = index === pastPairs.length - 1;
    return {
      lat: pair[0],
      lng: pair[1],
      time: current && analysis ? timeOf(analysis) : null,
      category: analysisCategory,
      pressureHpa: current && analysis ? asNumber(analysis.pressure) : null,
      windMs: current && analysis ? windOf(analysis) : null,
      movement: current && analysis ? movementOf(analysis) : null,
      probabilityKm: null,
      stormKm: null,
      forecast: false,
    };
  });
  const futureParts = forecastParts
    .filter((part) => partHours(part) > 0 && centerOf(part))
    .sort((a, b) => partHours(a) - partHours(b));
  const future: TyphoonPoint[] = [];
  const circles: TyphoonCircle[] = [];
  for (const part of futureParts) {
    const center = centerOf(part);
    if (!center) continue;
    const spec = specByHour.get(partHours(part));
    const circle = part.probabilityCircle && typeof part.probabilityCircle === "object" ? (part.probabilityCircle as Record<string, unknown>) : null;
    const radiusM = circle ? asNumber(circle.radius) : null;
    const specRadius = spec?.probabilityCircleRadius && typeof spec.probabilityCircleRadius === "object" ? asNumber((spec.probabilityCircleRadius as { km?: unknown }).km) : null;
    const probabilityKm = radiusM != null ? radiusM / 1000 : specRadius;
    if (radiusM != null) {
      circles.push({ lat: center[0], lng: center[1], radiusM, tangents: [...linePairs(circle?.tangent), ...linePairs(circle?.tangent_3h)] });
    } else if (specRadius != null) {
      circles.push({ lat: center[0], lng: center[1], radiusM: specRadius * 1000, tangents: [] });
    }
    future.push({
      lat: center[0],
      lng: center[1],
      time: timeOf(part) ?? (spec ? timeOf(spec) : null),
      category: (spec ? labelOf(spec.category) : "") || analysisCategory,
      pressureHpa: spec ? asNumber(spec.pressure) : asNumber(part.pressure),
      windMs: spec ? windOf(spec) : windOf(part),
      movement: spec ? movementOf(spec) : movementOf(part),
      probabilityKm,
      stormKm: null,
      forecast: true,
    });
  }
  const stormSource = [...forecastParts].reverse().find((part) => arcsOf(part.stormWarningArea).length > 0 || linePairs((part.stormWarningArea as { line?: unknown } | undefined)?.line).length > 0);
  return {
    id,
    name: english || number || name || id,
    past,
    forecast: future,
    circles,
    stormArcs: stormSource ? arcsOf(stormSource.stormWarningArea) : [],
    stormLines: stormSource ? linePairs((stormSource.stormWarningArea as { line?: unknown }).line) : [],
  };
}

export function parseTyphoonFiles(id: string, name: string, specification: unknown, forecast: unknown, category = ""): TyphoonTrack {
  if (isJmaParts(specification) || isJmaParts(forecast)) return parseOfficialTyphoon(id, name, category, specification, forecast);
  const past: TyphoonPoint[] = [];
  const future: TyphoonPoint[] = [];
  collectPoints(specification, false, past);
  collectPoints(forecast, true, future);
  const specName =
    specification && typeof specification === "object" && "name" in specification && typeof (specification as { name?: unknown }).name === "string"
      ? String((specification as { name?: unknown }).name || "")
      : "";
  return { id, name: specName || name || id, past, forecast: future, circles: [], stormArcs: [], stormLines: [] };
}
