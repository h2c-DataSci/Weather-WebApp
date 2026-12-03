export type TrackedSystem = {
  source: string;
  name: string;
  category: string;
  lat: number | null;
  lng: number | null;
  inPar: boolean;
  forecastEntersPar: boolean;
};

export type DailyForecast = {
  date: string;
  weatherCode: number;
  weatherText: string;
  tempMaxC: number;
  tempMinC: number;
  precipMm: number;
  windMaxKmh: number;
  waveMaxM: number | null;
};

export type SiteObservation = {
  id: string;
  short: string;
  name: string;
  role: string;
  lat: number;
  lng: number;
  marine: boolean;
  current: {
    time: string;
    temperatureC: number;
    humidityPct: number;
    weatherCode: number;
    weatherText: string;
    windKmh: number;
    windDirDeg: number;
    precipMm: number;
    waveHeightM: number | null;
    wavePeriodS: number | null;
    waveDirDeg: number | null;
  } | null;
  daily: DailyForecast[];
};

export type LiveBriefing = {
  sites: SiteObservation[];
  lastUpdated: string;
  timezone: "Asia/Manila";
  cycloneActive: boolean;
  summary: string;
  summarySource: "template" | "groq";
  systems: TrackedSystem[];
  sources: { name: string; url: string; ok: boolean; note: string }[];
  credits: string[];
};

const STALE_MS = 13 * 60 * 60 * 1000;

export function isStale(lastUpdated: string, nowMs = Date.now()) {
  const t = Date.parse(lastUpdated);
  if (!Number.isFinite(t)) return true;
  return nowMs - t > STALE_MS;
}

export function formatPht(iso: string) {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "Unknown time";
  const shifted = new Date(parsed + 8 * 60 * 60 * 1000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hour = shifted.getUTCHours();
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const minute = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${months[shifted.getUTCMonth()]} ${shifted.getUTCDate()}, ${hour12}:${minute} ${hour < 12 ? "AM" : "PM"} PHT`;
}
