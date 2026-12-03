/** Map pins. Live weather is public/briefing.json. Keep coordinates aligned with scripts/briefing-lib.mjs. */

export type BasemapId = "dark" | "satellite" | "ocean";

export type MapSite = {
  id: string;
  name: string;
  role: string;
  lat: number;
  lng: number;
  zoom: number;
  hex: string;
};

export const SITES: MapSite[] = [
  {
    id: "semirara",
    name: "Semirara Island, Antique",
    role: "SMPC Open-Pit Coal Mine & Port (PHSMR)",
    lat: 12.05972,
    lng: 121.3667,
    zoom: 10,
    hex: "#10b981",
  },
  {
    id: "calaca",
    name: "Calaca, Batangas",
    role: "SMPC Power Complex (SEM-Calaca & SLPGC · 900 MW)",
    lat: 13.9303,
    lng: 120.7886,
    zoom: 10,
    hex: "#10b981",
  },
  {
    id: "makati",
    name: "Makati City (SMPC Corporate HQ)",
    role: "DMCI Building · 2281 Chino Roces Ave. Ext., NCR",
    lat: 14.5503,
    lng: 121.0327,
    zoom: 11,
    hex: "#10b981",
  },
  {
    id: "general-trias",
    name: "General Trias, Cavite",
    role: "CALABARZON",
    lat: 14.387,
    lng: 120.882,
    zoom: 10,
    hex: "#10b981",
  },
];

export const MAP_HOME = { lat: 13.2, lng: 121.4, zoom: 6 };

/** Official PAGASA Philippine Area of Responsibility, [lat, lng]. */
export const PAR_COORDS: [number, number][] = [
  [5, 115],
  [15, 115],
  [21, 120],
  [25, 120],
  [25, 135],
  [5, 135],
  [5, 115],
];

/** Tropical Cyclone Advisory Domain. */
export const TCAD_COORDS: [number, number][] = [
  [4, 114],
  [27, 114],
  [27, 145],
  [4, 145],
  [4, 114],
];

export const WEATHER_ZONES = [
  {
    id: "shear",
    name: "Shear Line",
    detail: "Reference band for Southern Luzon, CALABARZON and Mindoro. Not a surveyed boundary.",
    labelAt: [13.7, 121.6] as [number, number],
    coords: [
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
    ] as [number, number][],
    color: "#f59e0b",
    fillOpacity: 0.14,
    dash: undefined as string | undefined,
  },
  {
    id: "amihan",
    name: "Amihan",
    detail: "Reference band for Northern and Central Luzon, including Batanes, Cagayan and Isabela. Not a surveyed boundary.",
    labelAt: [18.2, 121.35] as [number, number],
    coords: [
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
    ] as [number, number][],
    color: "#a7f3d0",
    fillOpacity: 0.12,
    dash: undefined as string | undefined,
  },
  {
    id: "easterlies",
    name: "Easterlies",
    detail: "Reference band for the Visayas, including Semirara, and Mindanao. Not a surveyed boundary.",
    labelAt: [9.2, 123.4] as [number, number],
    coords: [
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
    ] as [number, number][],
    color: "#34d399",
    fillOpacity: 0.08,
    dash: "5 4",
  },
];

export type LayerKey = "par" | "tcad" | "systems" | "sites";

export const LAYER_LABEL: Record<LayerKey, string> = {
  par: "PAR",
  tcad: "TCAD",
  systems: "Weather zones",
  sites: "Sites",
};

export const LAYER_ACTIVE: Record<LayerKey, string> = {
  par: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
  tcad: "border-emerald-700/60 bg-emerald-950/70 text-emerald-200",
  systems: "border-amber-500/45 bg-amber-500/20 text-amber-200",
  sites: "border-emerald-500/45 bg-emerald-500/20 text-emerald-200",
};

