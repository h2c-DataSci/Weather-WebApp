import { useEffect, useRef, useState } from "react";
import type { LayerGroup, Map as LeafletMap, Marker, TileLayer } from "leaflet";
import "leaflet/dist/leaflet.css";
import { MAP_HOME, PAR_COORDS, SITES, TCAD_COORDS, WEATHER_ZONES, type BasemapId, type LayerKey } from "@/data/briefing";
import type { TrackedSystem } from "@/data/live-briefing";
import { formatStampPht, himawariTileTemplate, type HimawariFrame, type TyphoonTrack } from "@/lib/satellite";

type LeafletNs = typeof import("leaflet");

type MapApi = {
  map: LeafletMap;
  basemaps: Record<BasemapId, TileLayer>;
  overlays: Record<LayerKey, LayerGroup>;
  cyclones: LayerGroup;
  tracks: LayerGroup;
  cloudLayers: TileLayer[];
  markers: Record<string, Marker>;
  basemap: BasemapId;
};

export type CloudControl = {
  visible: boolean;
  opacity: number;
  frames: HimawariFrame[];
  index: number;
  band: string;
  product: string;
  playing: boolean;
  speed: number;
  onVisible: (value: boolean) => void;
  onOpacity: (value: number) => void;
  onIndex: (value: number) => void;
  onProduct: (band: string, product: string) => void;
  onPlaying: (value: boolean) => void;
  onSpeed: (value: number) => void;
};

const CLOUD_CHOICES = [
  { label: "Infrared", band: "B13", product: "TBB" },
  { label: "Sandwich", band: "SND", product: "ETC" },
  { label: "Vapour", band: "B08", product: "TBB" },
  { label: "True color", band: "REP", product: "ETC" },
  { label: "Visible", band: "B03", product: "ALBD" },
];

const CLEAR_TILE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

type CommandMapProps = {
  basemap: BasemapId;
  layers: Record<LayerKey, boolean>;
  active: boolean;
  systems: TrackedSystem[];
  cycloneActive: boolean;
  selectedId: string;
  onSelectSite: (id: string) => void;
  clouds: CloudControl;
  typhoons: TyphoonTrack[];
  tracksOn: boolean;
};

async function loadLeaflet(): Promise<LeafletNs> {
  const mod = await import("leaflet");
  return (mod.default ?? mod) as LeafletNs;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&" + "amp;")
    .replaceAll("<", "&" + "lt;")
    .replaceAll(">", "&" + "gt;")
    .replaceAll('"', "&" + "quot;")
    .replaceAll("'", "&" + "#39;");
}

function destination(lat: number, lng: number, bearingDeg: number, km: number): [number, number] {
  const earth = 6371;
  const bearing = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lng1 = (lng * Math.PI) / 180;
  const distance = km / earth;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(distance) + Math.cos(lat1) * Math.sin(distance) * Math.cos(bearing));
  const lng2 = lng1 + Math.atan2(Math.sin(bearing) * Math.sin(distance) * Math.cos(lat1), Math.cos(distance) - Math.sin(lat1) * Math.sin(lat2));
  return [(lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI];
}

function arcRing(lat: number, lng: number, radiusM: number, start: number, end: number): [number, number][] {
  let sweep = end - start;
  if (sweep <= 0) sweep += 360;
  const steps = Math.max(8, Math.round(sweep / 8));
  const ring: [number, number][] = [[lat, lng]];
  for (let step = 0; step <= steps; step += 1) {
    ring.push(destination(lat, lng, start + (sweep * step) / steps, radiusM / 1000));
  }
  ring.push([lat, lng]);
  return ring;
}

function conePolygon(points: TyphoonTrack["forecast"]): [number, number][] | null {
  const usable = points.filter((point) => point.probabilityKm != null);
  if (usable.length < 2) return null;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let index = 0; index < usable.length; index += 1) {
    const point = usable[index]!;
    const prev = usable[Math.max(0, index - 1)]!;
    const next = usable[Math.min(usable.length - 1, index + 1)]!;
    const bearing = (Math.atan2(next.lng - prev.lng, next.lat - prev.lat) * 180) / Math.PI;
    left.push(destination(point.lat, point.lng, bearing - 90, point.probabilityKm ?? 0));
    right.push(destination(point.lat, point.lng, bearing + 90, point.probabilityKm ?? 0));
  }
  return [...left, ...right.reverse()];
}

function markerHtml(color: string, name: string, selected: boolean) {
  return `<div class="site-pin${selected ? " is-selected" : ""}" style="color:${color}">
      <span class="site-marker-pulse" style="background:${color}"></span>
      <span class="site-marker-core" style="background:${color}"></span>
      <span class="site-pin-name">${name}</span>
    </div>`;
}

function plateIcon(L: LeafletNs, text: string) {
  return L.divIcon({
    className: "map-plate",
    html: `<span>${text}</span>`,
    iconSize: [1, 1],
    iconAnchor: [0, 0],
  });
}

export function CommandMap({
  basemap,
  layers,
  active,
  systems,
  cycloneActive,
  selectedId,
  onSelectSite,
  clouds,
  typhoons,
  tracksOn,
}: CommandMapProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<MapApi | null>(null);
  const leafletRef = useRef<LeafletNs | null>(null);
  const onSelectRef = useRef(onSelectSite);
  onSelectRef.current = onSelectSite;
  const skipFly = useRef(true);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let map: LeafletMap | null = null;

    (async () => {
      try {
        const L = await loadLeaflet();
        leafletRef.current = L;
        if (cancelled || !hostRef.current) return;
        map = L.map(hostRef.current, {
          center: [MAP_HOME.lat, MAP_HOME.lng],
          zoom: MAP_HOME.zoom,
          minZoom: 4,
          maxZoom: 15,
          zoomControl: true,
        });
        const cloudsPane = map.createPane("clouds");
        cloudsPane.style.zIndex = "250";
        cloudsPane.style.pointerEvents = "none";
        const tracksPane = map.createPane("tracks");
        tracksPane.style.zIndex = "450";
        const attr = "Tiles &copy; Esri";
        const basemaps: Record<BasemapId, TileLayer> = {
          dark: L.tileLayer(
            "https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
            { attribution: `${attr} — World Dark Gray Base`, maxZoom: 16 },
          ),
          satellite: L.tileLayer(
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            { attribution: `${attr} — World Imagery`, maxZoom: 16 },
          ),
          ocean: L.tileLayer(
            "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}",
            { attribution: `${attr} — World Ocean Base`, maxZoom: 13 },
          ),
        };
        basemaps.dark.addTo(map);
        const line = {
          lineCap: "round" as const,
          lineJoin: "round" as const,
        };
        const par = L.layerGroup([
          L.polyline(PAR_COORDS, { color: "#04110c", weight: 7, opacity: 0.9, interactive: false, ...line }),
          L.polyline(PAR_COORDS, {
            color: "#6ee7b7",
            weight: 2.5,
            opacity: 1,
            ...line,
          }).bindTooltip("PAGASA Philippine Area of Responsibility. Official stepped boundary, not a smooth coastline.", {
            sticky: true,
          }),
          L.marker([23.4, 127.5], { icon: plateIcon(L, "PAR"), interactive: false, keyboard: false }),
        ]).addTo(map);
        const tcad = L.layerGroup([
          L.polyline(TCAD_COORDS, { color: "#04110c", weight: 5, opacity: 0.75, interactive: false, ...line }),
          L.polyline(TCAD_COORDS, {
            color: "#34d399",
            weight: 1.25,
            opacity: 0.95,
            dashArray: "2 8",
            ...line,
          }).bindTooltip("Tropical Cyclone Advisory Domain (TCAD).", { sticky: true }),
          L.marker([25.6, 129.5], { icon: plateIcon(L, "TCAD"), interactive: false, keyboard: false }),
        ]);
        const zones = L.layerGroup(
          WEATHER_ZONES.flatMap((zone) => [
            L.polygon(zone.coords, {
              color: zone.color,
              weight: 1.75,
              dashArray: zone.dash,
              fillColor: zone.color,
              fillOpacity: zone.fillOpacity,
              ...line,
            }).bindPopup(`<div class="text-xs"><strong style="color:${zone.color}">${zone.name}</strong><br/>${zone.detail}</div>`),
            L.marker(zone.labelAt, { icon: plateIcon(L, zone.name), interactive: false, keyboard: false }),
          ]),
        ).addTo(map);
        const sites = L.layerGroup().addTo(map);
        const markers: Record<string, Marker> = {};
        for (const site of SITES) {
          const short = site.name.split(",")[0] ?? site.name;
          const icon = L.divIcon({
            className: "site-divicon",
            iconSize: [28, 28],
            iconAnchor: [14, 14],
            html: markerHtml(site.hex, short, false),
          });
          const marker = L.marker([site.lat, site.lng], { icon, keyboard: true, title: site.name, zIndexOffset: 400 })
            .addTo(sites)
            .bindPopup(`<div class="min-w-40 text-xs"><div class="text-sm font-bold">${site.name}</div><div class="text-slate-400">${site.role}</div></div>`);
          marker.on("click", () => onSelectRef.current(site.id));
          markers[site.id] = marker;
        }
        const cyclones = L.layerGroup().addTo(map);
        const tracks = L.layerGroup().addTo(map);
        apiRef.current = {
          map,
          basemaps,
          overlays: { par, tcad, systems: zones, sites },
          cyclones,
          tracks,
          cloudLayers: [],
          markers,
          basemap: "dark",
        };
        if (!cancelled) setStatus("ready");
        window.setTimeout(() => map?.invalidateSize(), 60);
      } catch (err) {
        console.error(err);
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      map?.remove();
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || status !== "ready") return;
    (Object.keys(api.overlays) as LayerKey[]).forEach((key) => {
      const group = api.overlays[key];
      const on = layers[key];
      if (on && !api.map.hasLayer(group)) group.addTo(api.map);
      if (!on && api.map.hasLayer(group)) api.map.removeLayer(group);
    });
  }, [layers, status]);

  useEffect(() => {
    const api = apiRef.current;
    const L = leafletRef.current;
    if (!api || !L || status !== "ready") return;
    api.cyclones.clearLayers();
    for (const system of systems) {
      if (system.lat == null || system.lng == null) continue;
      const color = system.inPar ? "#f59e0b" : "#6ee7b7";
      const icon = L.divIcon({
        className: "site-divicon",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: markerHtml(color, system.name, false),
      });
      L.marker([system.lat, system.lng], { icon, title: system.name })
        .addTo(api.cyclones)
        .bindPopup(
          `<div class="text-xs"><strong>${system.name}</strong><br/>${system.source} · ${system.category}<br/>${
            system.inPar ? "Inside the PAR watch box" : "Outside the PAR watch box"
          }</div>`,
        );
    }
  }, [systems, status]);

  useEffect(() => {
    const api = apiRef.current;
    const L = leafletRef.current;
    if (!api || !L || status !== "ready") return;
    for (const layer of api.cloudLayers) api.map.removeLayer(layer);
    api.cloudLayers = [];
    if (!clouds.visible || clouds.frames.length === 0) return;
    api.cloudLayers = clouds.frames.map((frame) =>
      L.tileLayer(himawariTileTemplate(frame, clouds.band, clouds.product), {
        pane: "clouds",
        opacity: 0,
        maxNativeZoom: 5,
        maxZoom: 15,
        minZoom: 3,
        className: "himawari-tile",
        errorTileUrl: CLEAR_TILE,
      }).addTo(api.map),
    );
    return () => {
      for (const layer of api.cloudLayers) layer.remove();
      api.cloudLayers = [];
    };
  }, [clouds.visible, clouds.frames, clouds.band, clouds.product, status]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || status !== "ready") return;
    api.cloudLayers.forEach((layer, index) => {
      layer.setOpacity(clouds.visible && index === clouds.index ? clouds.opacity : 0);
    });
  }, [clouds.index, clouds.opacity, clouds.visible, clouds.frames, clouds.band, clouds.product, status]);

  useEffect(() => {
    const api = apiRef.current;
    const L = leafletRef.current;
    if (!api || !L || status !== "ready") return;
    api.tracks.clearLayers();
    if (!tracksOn) return;
    for (const storm of typhoons) {
      const past = storm.past.map((point) => [point.lat, point.lng] as [number, number]);
      const future = storm.forecast.map((point) => [point.lat, point.lng] as [number, number]);
      if (past.length > 1) {
        L.polyline(past, { pane: "tracks", color: "#f8fafc", weight: 2.5 }).addTo(api.tracks);
      }
      if (future.length > 0) {
        const joined = past.length ? [past[past.length - 1]!, ...future] : future;
        L.polyline(joined, { pane: "tracks", color: "#f59e0b", weight: 2, dashArray: "6 5" }).addTo(api.tracks);
      }
      if (storm.circles.length > 0 || storm.stormArcs.length > 0) {
        for (const circle of storm.circles) {
          L.circle([circle.lat, circle.lng], {
            pane: "tracks",
            radius: circle.radiusM,
            color: "#fbbf24",
            weight: 1,
            fillOpacity: 0.05,
          }).addTo(api.tracks);
          for (const tangent of circle.tangents) {
            L.polyline(tangent, { pane: "tracks", color: "#fbbf24", weight: 1.25 }).addTo(api.tracks);
          }
        }
        for (const arc of storm.stormArcs) {
          const span = arc.end >= arc.start ? arc.end - arc.start : arc.end + 360 - arc.start;
          const full = span >= 359;
          if (full) {
            L.circle([arc.lat, arc.lng], {
              pane: "tracks",
              radius: arc.radiusM,
              color: "#fb7185",
              weight: 1,
              dashArray: "4 4",
              fillOpacity: 0.04,
            }).addTo(api.tracks);
          } else {
            L.polygon(arcRing(arc.lat, arc.lng, arc.radiusM, arc.start, arc.end), {
              pane: "tracks",
              color: "#fb7185",
              weight: 1,
              fillColor: "#fb7185",
              fillOpacity: 0.08,
            }).addTo(api.tracks);
          }
        }
        for (const line of storm.stormLines) {
          L.polyline(line, { pane: "tracks", color: "#fb7185", weight: 1.25 }).addTo(api.tracks);
        }
      } else if (future.length > 0) {
        const cone = conePolygon(storm.forecast);
        if (cone) {
          L.polygon(cone, { pane: "tracks", color: "#f59e0b", weight: 1, fillColor: "#f59e0b", fillOpacity: 0.16 }).addTo(api.tracks);
        }
        for (const point of storm.forecast) {
          if (point.probabilityKm != null) {
            L.circle([point.lat, point.lng], {
              pane: "tracks",
              radius: point.probabilityKm * 1000,
              color: "#fbbf24",
              weight: 1,
              fillOpacity: 0.05,
            }).addTo(api.tracks);
          }
          if (point.stormKm != null) {
            L.circle([point.lat, point.lng], {
              pane: "tracks",
              radius: point.stormKm * 1000,
              color: "#fb7185",
              weight: 1,
              dashArray: "4 4",
              fillOpacity: 0,
            }).addTo(api.tracks);
          }
        }
      }
      const current = storm.past[storm.past.length - 1] ?? storm.forecast[0];
      if (!current) continue;
      const when = current.time ? formatStampPht(new Date(current.time)) : "Time not in the file";
      L.marker([current.lat, current.lng], {
        pane: "tracks",
        icon: L.divIcon({
          className: "typhoon-divicon",
          iconSize: [34, 34],
          iconAnchor: [17, 17],
          html: `<div class="typhoon-pin${current.category.toUpperCase() === "TY" ? " is-ty" : ""}"><span>${current.category}</span></div>`,
        }),
        title: storm.name,
        zIndexOffset: 200,
      })
        .addTo(api.tracks)
        .bindPopup(
          `<div class="min-w-44 text-xs"><div class="text-sm font-bold">${escapeHtml(storm.name)}</div><div>${escapeHtml(current.category)}</div><div>Pressure ${current.pressureHpa ?? "—"} hPa</div><div>Max wind ${current.windMs ?? "—"} m/s</div><div>Movement ${escapeHtml(current.movement ?? "—")}</div><div>${escapeHtml(when)}</div></div>`,
        );
    }
  }, [typhoons, tracksOn, status]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || status !== "ready") return;
    const site = SITES.find((item) => item.id === selectedId);
    if (!site) return;
    const L = leafletRef.current;
    if (L) {
      for (const item of SITES) {
        const short = item.name.split(",")[0] ?? item.name;
        api.markers[item.id]?.setIcon(
          L.divIcon({
            className: "site-divicon",
            iconSize: [28, 28],
            iconAnchor: [14, 14],
            html: markerHtml(item.hex, short, item.id === site.id),
          }),
        );
      }
    }
    if (skipFly.current) {
      skipFly.current = false;
      return;
    }
    api.map.flyTo([site.lat, site.lng], Math.min(site.zoom, 8), { duration: 0.8 });
  }, [selectedId, status]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || status !== "ready" || basemap === api.basemap) return;
    api.map.removeLayer(api.basemaps[api.basemap]);
    api.basemaps[basemap].addTo(api.map);
    api.basemaps[basemap].bringToBack();
    api.basemap = basemap;
  }, [basemap, status]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || !active || status !== "ready") return;
    const timer = window.setTimeout(() => api.map.invalidateSize(), 80);
    return () => window.clearTimeout(timer);
  }, [active, status]);

  return (
    <div className="relative w-full">
      <div className="relative w-full">
      <div ref={hostRef} className="map-stage z-0 w-full" />
      {status !== "ready" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/80 text-caption text-slate-400">
          {status === "error" ? "Map tiles failed to initialize." : "Plotting PAR, TCAD, weather zones, and sites…"}
        </div>
      )}
      <div className="map-legend pointer-events-none absolute bottom-3 left-3 z-[650] max-h-[70%] space-y-1 overflow-auto rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-caption text-slate-300 shadow-lg backdrop-blur-md">
        <div className="text-micro font-semibold tracking-wider text-slate-200 uppercase">Reference lines</div>
        <div className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-3 border-t-2 border-emerald-300" />
          <span>PAGASA PAR</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-emerald-700" />
          <span>TCAD</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-sm bg-amber-400/80" />
          <span>Shear line</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-sm bg-emerald-200/80" />
          <span>Amihan</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-sm border border-dashed border-emerald-400" />
          <span>Easterlies</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-full bg-emerald-400" />
          <span>SMPC sites</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-full bg-amber-400" />
          <span>{cycloneActive ? "System inside PAR" : "No system inside PAR"}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="typhoon-pin legend-ty"><span>TY</span></span>
          <span>JMA typhoon</span>
        </div>
        {clouds.visible && clouds.band === "B13" ? (
          <div>
            <div>Clouds (Himawari B13)</div>
            <div className="ir-ramp mt-1" />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Warmer</span>
              <span>Colder tops</span>
            </div>
          </div>
        ) : null}
      </div>
      <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-start justify-between gap-2">
        <div className="pointer-events-auto max-w-[16rem] space-y-1">
          {clouds.frames[clouds.index] ? (
            <p className="rounded-full border border-emerald-400/30 bg-slate-950/80 px-2.5 py-1 text-[11px] text-emerald-100">
              Himawari-9 • {formatStampPht(clouds.frames[clouds.index]!.time)}
              {clouds.frames.at(-1) && !isFresh(clouds.frames.at(-1)!.time) ? (
                <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 text-amber-200">Stale</span>
              ) : null}
            </p>
          ) : null}
          {typhoons.length === 0 ? (
            <p className="rounded-full border border-slate-700 bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-300">
              No active tropical cyclones (JMA){" "}
              <a className="text-emerald-200 underline" href="https://www.jma.go.jp/bosai/map.html#4/13.205/131.66/&elem=root&typhoon=all&contents=typhoon&lang=en" target="_blank" rel="noopener noreferrer">
                JMA map
              </a>
            </p>
          ) : (
            <a className="inline-block rounded-full border border-amber-400/40 bg-slate-950/80 px-2.5 py-1 text-[11px] text-amber-100" href="https://www.jma.go.jp/bosai/map.html#4/13.205/131.66/&elem=root&typhoon=all&contents=typhoon&lang=en" target="_blank" rel="noopener noreferrer">
              JMA typhoon map
            </a>
          )}
        </div>
      </div>
      </div>
      <div className="cloud-dock pointer-events-auto relative z-10 m-2 space-y-2 rounded-2xl border border-emerald-400/25 bg-slate-950/80 p-2.5 text-caption text-slate-200 shadow-lg backdrop-blur-md sm:absolute sm:right-3 sm:bottom-3 sm:m-0 sm:max-w-[17rem]">
        <div className="flex flex-wrap gap-1">
          <button type="button" className="min-h-8 rounded-lg border border-emerald-400/40 px-2" aria-pressed={clouds.visible} onClick={() => clouds.onVisible(!clouds.visible)}>
            Clouds {clouds.visible ? "on" : "off"}
          </button>
          <button type="button" className="min-h-8 rounded-lg border border-slate-700 px-2" aria-pressed={clouds.playing} onClick={() => clouds.onPlaying(!clouds.playing)}>
            {clouds.playing ? "Pause" : "Play"}
          </button>
          <button type="button" className="min-h-8 rounded-lg border border-slate-700 px-2" onClick={() => clouds.onSpeed(clouds.speed === 1 ? 2 : clouds.speed === 2 ? 4 : 1)}>
            {clouds.speed}×
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {CLOUD_CHOICES.map((choice) => (
            <button
              key={choice.label}
              type="button"
              aria-pressed={clouds.band === choice.band && clouds.product === choice.product}
              className="min-h-8 rounded-lg border border-slate-700 px-2"
              onClick={() => clouds.onProduct(choice.band, choice.product)}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2">
          Opacity
          <input
            className="min-h-8 flex-1"
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={clouds.opacity}
            onChange={(event) => clouds.onOpacity(Number(event.target.value))}
          />
        </label>
        <label className="flex items-center gap-2">
          Frame
          <input
            className="min-h-8 flex-1"
            type="range"
            min={0}
            max={Math.max(clouds.frames.length - 1, 0)}
            step={1}
            value={Math.min(clouds.index, Math.max(clouds.frames.length - 1, 0))}
            onChange={(event) => clouds.onIndex(Number(event.target.value))}
          />
        </label>
      </div>
    </div>
  );
}

function isFresh(time: Date) {
  return Date.now() - time.getTime() <= 40 * 60 * 1000;
}
