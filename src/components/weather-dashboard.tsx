import { useEffect, useRef, useState } from "react";
import { CloudRain, ExternalLink, Map, Satellite, Waves, Wind } from "lucide-react";
import { clsx } from "clsx";
import { CommandMap } from "@/components/command-map";
import { PanahonCard } from "@/components/panahon-card";
import { SatellitePanel } from "@/components/satellite-panel";
import { LAYER_ACTIVE, LAYER_LABEL, SITES, type BasemapId, type LayerKey } from "@/data/briefing";
import { formatPht, isStale, type LiveBriefing } from "@/data/live-briefing";
import { formatNextRefresh, nextRefreshAt } from "@/lib/refresh-policy";
import {
  latestFrames,
  parseSatImgOptions,
  parseTargetTimes,
  parseTyphoonFiles,
  typhoonIds,
  withinHours,
  type HimawariFrame,
  type SatFrame,
  type TyphoonTrack,
} from "@/lib/satellite";

type TabId = "overview" | "forecast" | "satellite" | "sources";

const TABS: { id: TabId; label: string; icon: typeof Map }[] = [
  { id: "overview", label: "Sites", icon: Map },
  { id: "forecast", label: "Forecast & seas", icon: Waves },
  { id: "satellite", label: "Satellite", icon: Satellite },
  { id: "sources", label: "Sources", icon: Wind },
];

const BASEMAPS: { id: BasemapId; label: string }[] = [
  { id: "dark", label: "Dark" },
  { id: "satellite", label: "Satellite" },
  { id: "ocean", label: "Ocean" },
];

declare global {
  interface Window {
    twttr?: { widgets?: { load: (target?: HTMLElement) => void } };
  }
}

function RefreshSchedule({ cycloneActive }: { cycloneActive: boolean }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const from = new Date();
    setNow(from);
    let timer = 0;
    const arm = (at: Date) => {
      const next = nextRefreshAt(at, cycloneActive);
      const delay = next.getTime() - Date.now();
      const cap = 2_147_000_000;
      if (delay > cap) {
        timer = window.setTimeout(() => arm(new Date()), cap);
        return;
      }
      timer = window.setTimeout(() => window.location.reload(), Math.max(delay, 0));
    };
    arm(from);
    return () => window.clearTimeout(timer);
  }, [cycloneActive]);

  const nextLabel = now ? formatNextRefresh(nextRefreshAt(now, cycloneActive), now) : null;
  return (
    <p className="text-caption text-emerald-100/90">
      {cycloneActive ? "LPA or cyclone in PAR · feed checks every 4 hours" : "Feed checks 7:00 AM and 7:00 PM PHT"}
      {nextLabel ? ` · this page reloads ${nextLabel}` : ""}
    </p>
  );
}

function PagasaTimeline() {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML =
      '<a class="twitter-timeline" href="https://x.com/dost_pagasa" data-tweet-limit="5" data-theme="dark" data-chrome="nofooter transparent">Posts by @dost_pagasa</a>';
    const paint = () => window.twttr?.widgets?.load(host);
    const existing = document.querySelector('script[src="https://platform.x.com/widgets.js"]');
    if (existing) {
      paint();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://platform.x.com/widgets.js";
    script.async = true;
    script.onload = () => paint();
    document.body.appendChild(script);
  }, []);

  return (
    <div className="space-y-3">
      <div ref={hostRef} className="min-h-16 overflow-hidden rounded-xl" />
      <a
        href="https://x.com/dost_pagasa"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-emerald-100 hover:text-emerald-50"
      >
        View PAGASA on X
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
      <p className="text-caption text-slate-500">
        The timeline can stay blank if the browser blocks X. The link above is the fallback. PAGASA is not an automated
        data source for this board.
      </p>
    </div>
  );
}

export function WeatherDashboard() {
  const [tab, setTab] = useState<TabId>("overview");
  const [basemap, setBasemap] = useState<BasemapId>("dark");
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    par: true,
    tcad: false,
    systems: true,
    sites: true,
  });
  const [siteId, setSiteId] = useState("semirara");
  const [briefing, setBriefing] = useState<LiveBriefing | null>(null);
  const [error, setError] = useState("");
  const [cloudFrames, setCloudFrames] = useState<HimawariFrame[]>([]);
  const [cloudIndex, setCloudIndex] = useState(0);
  const [cloudOn, setCloudOn] = useState(true);
  const [cloudOpacity, setCloudOpacity] = useState(0.65);
  const [cloudBand, setCloudBand] = useState("B13");
  const [cloudProduct, setCloudProduct] = useState("TBB");
  const [cloudPlaying, setCloudPlaying] = useState(false);
  const [cloudSpeed, setCloudSpeed] = useState(1);
  const [himawariOk, setHimawariOk] = useState<boolean | null>(null);
  const [typhoons, setTyphoons] = useState<TyphoonTrack[]>([]);
  const [tracksOn, setTracksOn] = useState(false);
  const [typhoonOk, setTyphoonOk] = useState<boolean | null>(null);
  const [satFrames, setSatFrames] = useState<SatFrame[]>([]);
  const [satOk, setSatOk] = useState<boolean | null>(null);
  const [satArea, setSatArea] = useState<"se2" | "fd">("se2");
  const [satProduct, setSatProduct] = useState("snd");
  const [satHours, setSatHours] = useState<3 | 24>(3);
  const [satIndex, setSatIndex] = useState(0);
  const [satPlaying, setSatPlaying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}briefing.json`)
      .then((response) => {
        if (!response.ok) throw new Error("Briefing file missing");
        return response.json() as Promise<LiveBriefing>;
      })
      .then((payload) => {
        if (!cancelled) setBriefing(payload);
      })
      .catch(() => {
        if (!cancelled) setError("The automatic briefing has not been published yet.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("https://www.jma.go.jp/bosai/himawari/data/satimg/targetTimes_fd.json")
      .then((response) => {
        if (!response.ok) throw new Error("Himawari times unavailable");
        return response.json() as Promise<unknown>;
      })
      .then((payload) => {
        if (cancelled) return;
        const frames = latestFrames(parseTargetTimes(payload), 18);
        setCloudFrames(frames);
        setCloudIndex(Math.max(frames.length - 1, 0));
        setHimawariOk(frames.length > 0);
      })
      .catch(() => {
        if (!cancelled) setHimawariOk(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("https://www.jma.go.jp/bosai/typhoon/data/targetTc.json")
      .then((response) => {
        if (!response.ok) throw new Error("Typhoon index unavailable");
        return response.json() as Promise<unknown>;
      })
      .then(async (payload) => {
        const ids = typhoonIds(payload);
        const tracks = await Promise.all(
          ids.map(async (item) => {
            const encoded = encodeURIComponent(item.id);
            const [specification, forecast] = await Promise.all([
              fetch(`https://www.jma.go.jp/bosai/typhoon/data/${encoded}/specifications.json`)
                .then((response) => (response.ok ? response.json() : null))
                .catch(() => null),
              fetch(`https://www.jma.go.jp/bosai/typhoon/data/${encoded}/forecast.json`)
                .then((response) => (response.ok ? response.json() : null))
                .catch(() => null),
            ]);
            return parseTyphoonFiles(item.id, item.name, specification, forecast, item.category);
          }),
        );
        if (cancelled) return;
        setTyphoons(tracks);
        setTyphoonOk(true);
        if (tracks.length > 0) setTracksOn(true);
      })
      .catch(() => {
        if (!cancelled) setTyphoonOk(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const query = satArea === "fd" ? "fd_" : "se2";
    fetch(`https://www.data.jma.go.jp/mscweb/data/himawari/sat_img.php?area=${query}`)
      .then((response) => {
        if (!response.ok) throw new Error("Satellite list unavailable");
        return response.text();
      })
      .then((html) => {
        if (cancelled) return;
        const parsed = parseSatImgOptions(html);
        if (parsed.length === 0) throw new Error("Satellite list empty");
        setSatFrames(parsed);
        setSatOk(true);
      })
      .catch(() => {
        if (!cancelled) {
          setSatFrames([]);
          setSatOk(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [satArea]);

  useEffect(() => {
    setSatIndex(Math.max(withinHours(satFrames, satHours).length - 1, 0));
  }, [satFrames, satHours]);

  useEffect(() => {
    if (!cloudPlaying || cloudFrames.length < 2) return;
    const timer = window.setInterval(() => {
      setCloudIndex((current) => (current + 1) % cloudFrames.length);
    }, 800 / cloudSpeed);
    return () => window.clearInterval(timer);
  }, [cloudPlaying, cloudSpeed, cloudFrames.length]);

  useEffect(() => {
    const count = withinHours(satFrames, satHours).length;
    if (!satPlaying || count < 2) return;
    const timer = window.setInterval(() => {
      setSatIndex((current) => (current + 1) % count);
    }, 800);
    return () => window.clearInterval(timer);
  }, [satPlaying, satFrames, satHours]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || (event.target as HTMLElement | null)?.isContentEditable) return;
      if (event.key === " " && (tab === "overview" || tab === "satellite")) {
        event.preventDefault();
        if (tab === "satellite") setSatPlaying((current) => !current);
        else setCloudPlaying((current) => !current);
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (tab !== "overview" && tab !== "satellite") return;
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      if (tab === "satellite") {
        const count = withinHours(satFrames, satHours).length;
        setSatIndex((current) => Math.min(Math.max(current + step, 0), Math.max(count - 1, 0)));
      } else setCloudIndex((current) => Math.min(Math.max(current + step, 0), Math.max(cloudFrames.length - 1, 0)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, satFrames, satHours, cloudFrames.length]);

  const stale = briefing ? isStale(briefing.lastUpdated) : false;
  const observed = briefing?.sites.find((site) => site.id === siteId) ?? briefing?.sites[0];
  const pin = SITES.find((site) => site.id === (observed?.id ?? siteId)) ?? SITES[0]!;
  const current = observed?.current ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      <header className="glass-card flex flex-col gap-4 rounded-2xl p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5 sm:items-center">
          <img
            src={`${import.meta.env.BASE_URL}h2c-creates.jpg`}
            alt="h2c_Creates logo: To GOD be the Glory, build anything you dream"
            className="size-16 shrink-0 rounded-full border-2 border-emerald-400/80 bg-white object-cover shadow-lg shadow-emerald-950/50 sm:size-20"
          />
          <div className="min-w-0">
            <p className="text-caption font-bold tracking-[0.18em] text-brand-maroon uppercase">h2c_Creates</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-50 sm:text-xl">PH Weather & SMPC Risk Command</h1>
              <span
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-caption font-semibold",
                  briefing?.cycloneActive
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                    : "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
                )}
              >
                <span className="size-1.5 animate-pulse rounded-full bg-current" />
                {briefing ? (briefing.cycloneActive ? "LPA OR CYCLONE IN PAR" : "NO LPA OR CYCLONE IN PAR") : "LOADING"}
              </span>
            </div>
            <p className="mt-1 text-caption font-semibold tracking-wide text-brand-gold uppercase">
              To GOD be the Glory · Build anything you dream
            </p>
            <RefreshSchedule cycloneActive={briefing?.cycloneActive === true} />
            <p className="mt-1 text-xs text-slate-400">
              Last updated{" "}
              <strong className="text-slate-200">{briefing ? formatPht(briefing.lastUpdated) : "…"}</strong>
              <span className="text-slate-600"> · </span>
              Semirara, Calaca, Makati, General Trias
            </p>
          </div>
        </div>
        <nav className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-brand-gold/25 bg-slate-950/70 p-1" aria-label="Dashboard sections">
          {TABS.map((item) => {
            const Icon = item.icon;
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setTab(item.id)}
                className={clsx(
                  "flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap",
                  selected ? "tab-active" : "border-transparent text-slate-300 hover:text-slate-50",
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {stale && briefing ? (
        <p className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100" role="status">
          This briefing is more than 13 hours old. The automatic feed has not published a newer file.
        </p>
      ) : null}
      {error ? (
        <p className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100" role="alert">
          {error}
        </p>
      ) : null}

      <div hidden={tab !== "overview"} className="space-y-5">
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <article className="glass-card rounded-2xl p-4">
            <div className="text-caption font-semibold tracking-wider text-slate-400 uppercase">{pin.name}</div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-emerald-200">
              {current ? `${current.temperatureC.toFixed(1)}°C` : "—"}
            </div>
            <p className="mt-1 text-xs text-slate-400">{current?.weatherText ?? "Waiting for the feed"}</p>
          </article>
          <article className="glass-card rounded-2xl p-4">
            <div className="text-caption font-semibold tracking-wider text-slate-400 uppercase">Wind</div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-emerald-100">
              {current ? `${Math.round(current.windKmh)} km/h` : "—"}
            </div>
            <p className="mt-1 text-xs text-slate-400">{current ? `From ${Math.round(current.windDirDeg)}° · humidity ${current.humidityPct}%` : ""}</p>
          </article>
          <article className="glass-card rounded-2xl p-4">
            <div className="text-caption font-semibold tracking-wider text-slate-400 uppercase">Rain and waves</div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-emerald-100">
              {current?.waveHeightM == null ? "—" : `${current.waveHeightM.toFixed(1)} m`}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {current ? `Precip ${current.precipMm.toFixed(1)} mm · period ${current.wavePeriodS?.toFixed(0) ?? "—"} s` : ""}
            </p>
          </article>
          <article className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-caption font-semibold tracking-wider text-slate-400 uppercase">PAR watch</span>
              <CloudRain className="size-4 text-emerald-300" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-emerald-200">
              {briefing ? (briefing.cycloneActive ? "ACTIVE" : "CLEAR") : "—"}
            </div>
            <p className="mt-1 text-xs text-slate-400">5–25°N, 115–135°E · JMA, JTWC, GDACS</p>
          </article>
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="glass-card overflow-hidden rounded-2xl lg:col-span-8">
            <div className="flex flex-col gap-2 border-b border-slate-800/90 bg-slate-950/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1">
                {(Object.keys(LAYER_LABEL) as LayerKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={layers[key]}
                    onClick={() => setLayers((current) => ({ ...current, [key]: !current[key] }))}
                    className={clsx(
                      "min-h-8 rounded-lg border px-2.5 py-1 text-caption font-medium",
                      layers[key] ? LAYER_ACTIVE[key] : "border-slate-700 bg-slate-800/80 text-slate-400 hover:text-slate-200",
                    )}
                  >
                    {LAYER_LABEL[key]}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={tracksOn}
                  onClick={() => setTracksOn((current) => !current)}
                  className={clsx(
                    "min-h-8 rounded-lg border px-2.5 py-1 text-caption font-medium",
                    tracksOn ? "border-amber-500/45 bg-amber-500/20 text-amber-200" : "border-slate-700 bg-slate-800/80 text-slate-400 hover:text-slate-200",
                  )}
                >
                  Typhoon tracks
                </button>
              </div>
              <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                {BASEMAPS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={basemap === item.id}
                    onClick={() => setBasemap(item.id)}
                    className={clsx(
                      "min-h-8 rounded-md px-2 py-1 text-caption font-medium",
                      basemap === item.id ? "bg-slate-700 text-slate-50" : "text-slate-400 hover:text-slate-50",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <CommandMap
              basemap={basemap}
              layers={layers}
              active={tab === "overview"}
              systems={briefing?.systems ?? []}
              cycloneActive={briefing?.cycloneActive === true}
              selectedId={pin.id}
              onSelectSite={setSiteId}
              typhoons={typhoons}
              tracksOn={tracksOn}
              clouds={{
                visible: cloudOn,
                opacity: cloudOpacity,
                frames: cloudFrames,
                index: cloudIndex,
                band: cloudBand,
                product: cloudProduct,
                playing: cloudPlaying,
                speed: cloudSpeed,
                onVisible: setCloudOn,
                onOpacity: setCloudOpacity,
                onIndex: setCloudIndex,
                onProduct: (band, product) => {
                  setCloudBand(band);
                  setCloudProduct(product);
                },
                onPlaying: setCloudPlaying,
                onSpeed: setCloudSpeed,
              }}
            />
          </section>
          <aside className="glass-card space-y-3 rounded-2xl p-4 lg:col-span-4">
            <div className="grid grid-cols-2 gap-2">
              {SITES.map((site) => {
                const live = briefing?.sites.find((item) => item.id === site.id);
                const selected = pin.id === site.id;
                return (
                  <button
                    key={site.id}
                    type="button"
                    onClick={() => setSiteId(site.id)}
                    className={clsx(
                      "rounded-xl border px-3 py-2 text-left",
                      selected ? "border-emerald-400/50 bg-emerald-500/15" : "border-slate-800 bg-slate-950/40 hover:border-emerald-400/30",
                    )}
                  >
                    <div className="text-xs font-bold text-slate-50">{site.name.split(",")[0]}</div>
                    <div className="mt-1 font-mono text-sm text-emerald-200">
                      {live?.current ? `${live.current.temperatureC.toFixed(0)}°C` : "—"}
                    </div>
                    <p className="text-caption text-slate-400">{live?.current?.weatherText ?? "Waiting"}</p>
                  </button>
                );
              })}
            </div>
            <div>
              <div className="text-micro font-semibold tracking-wider text-brand-gold uppercase">Operations note</div>
              <p className="mt-2 text-sm leading-relaxed text-slate-200">{briefing?.summary ?? "Loading the latest feed…"}</p>
              <p className="mt-3 text-caption text-slate-500">
                {briefing?.summarySource === "groq" ? "Wording assisted by Groq from the same facts." : "Template wording from the feed facts."}{" "}
                Numbers are not typed by hand.
              </p>
            </div>
          </aside>
        </div>
      </div>

      <div hidden={tab !== "forecast"} className="space-y-5">
        <p className="text-sm text-slate-300">
          Five-day forecast for <strong className="text-slate-50">{pin.name}</strong>
          {observed?.marine ? " with wave height." : ". Inland site — no wave feed."}
        </p>
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {(observed?.daily ?? []).map((day) => (
            <article key={day.date} className="glass-card rounded-2xl p-3.5">
              <div className="text-caption font-semibold text-emerald-200">{day.date}</div>
              <div className="mt-1 text-sm font-bold text-slate-50">{day.weatherText}</div>
              <div className="mt-2 font-mono text-sm text-slate-200">
                {day.tempMinC.toFixed(0)}–{day.tempMaxC.toFixed(0)}°C
              </div>
              <p className="mt-1 text-caption text-slate-400">
                Rain {day.precipMm.toFixed(1)} mm · wind {Math.round(day.windMaxKmh)} km/h
                {day.waveMaxM == null ? "" : ` · waves ${day.waveMaxM.toFixed(1)} m`}
              </p>
            </article>
          ))}
        </section>
        <section className="glass-card rounded-2xl p-4">
          <h2 className="text-base font-bold text-slate-50">Systems in or entering the PAR watch box</h2>
          {briefing && briefing.systems.filter((system) => system.inPar || system.forecastEntersPar).length === 0 ? (
            <p className="mt-2 text-sm text-slate-300">None. JMA, JTWC, and GDACS reported no system inside 5–25°N, 115–135°E.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {(briefing?.systems ?? [])
                .filter((system) => system.inPar || system.forecastEntersPar)
                .map((system) => (
                  <li key={`${system.source}-${system.name}`} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-50">
                    {system.source}: {system.name} ({system.category})
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>

      <div hidden={tab !== "satellite"} className="space-y-5">
        <SatellitePanel
          frames={satFrames}
          status={satOk}
          area={satArea}
          product={satProduct}
          hours={satHours}
          index={satIndex}
          playing={satPlaying}
          onArea={(area) => {
            setSatArea(area);
            setSatPlaying(false);
          }}
          onProduct={setSatProduct}
          onHours={(hours) => {
            setSatHours(hours);
            setSatPlaying(false);
          }}
          onIndex={setSatIndex}
          onPlaying={setSatPlaying}
        />
        {tab === "satellite" ? <PanahonCard /> : null}
      </div>

      <div hidden={tab !== "sources"} className="space-y-5">
        <section className="glass-card rounded-2xl p-5">
          <h2 className="text-base font-bold text-slate-50">PAGASA on X</h2>
          <p className="mt-1 text-xs text-slate-400">Official public timeline. Not scraped, and not used to set the cyclone flag.</p>
          <div className="mt-4">
            {tab === "sources" ? <PagasaTimeline /> : null}
          </div>
        </section>
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(briefing?.sources ?? []).map((source) => (
            <a
              key={source.name}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="glass-card rounded-2xl p-3.5 hover:border-emerald-400/50"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-50">{source.name}</div>
                  <p className="mt-1 text-xs text-slate-400">{source.note}</p>
                </div>
                <span className={clsx("text-caption font-semibold", source.ok ? "text-emerald-300" : "text-amber-300")}>
                  {source.ok ? "OK" : "UNAVAILABLE"}
                </span>
              </div>
            </a>
          ))}
        </section>
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <a href="https://www.data.jma.go.jp/mscweb/data/himawari/sat_img.php?area=se2" target="_blank" rel="noopener noreferrer" className="glass-card rounded-2xl p-3.5 hover:border-emerald-400/50">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-50">Himawari-9</div>
                <p className="mt-1 text-xs text-slate-400">Himawari-9 imagery and typhoon data: Japan Meteorological Agency (JMA) / Meteorological Satellite Center</p>
              </div>
              <span className={clsx("text-caption font-semibold", himawariOk ? "text-emerald-300" : "text-amber-300")}>
                {himawariOk == null ? "…" : himawariOk ? "OK" : "UNAVAILABLE"}
              </span>
            </div>
          </a>
          <a href="https://www.jma.go.jp/bosai/map.html#4/13.205/131.66/&elem=root&typhoon=all&contents=typhoon&lang=en" target="_blank" rel="noopener noreferrer" className="glass-card rounded-2xl p-3.5 hover:border-emerald-400/50">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-50">JMA typhoon</div>
                <p className="mt-1 text-xs text-slate-400">Live track files. The PAR watch flag still comes from the scheduled briefing.</p>
              </div>
              <span className={clsx("text-caption font-semibold", typhoonOk ? "text-emerald-300" : "text-amber-300")}>
                {typhoonOk == null ? "…" : typhoonOk ? "OK" : "UNAVAILABLE"}
              </span>
            </div>
          </a>
          <a href="https://www.panahon.gov.ph/" target="_blank" rel="noopener noreferrer" className="glass-card rounded-2xl p-3.5 hover:border-emerald-400/50">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-50">PAGASA Panahon</div>
                <p className="mt-1 text-xs text-slate-400">Official radar and warnings. Opened directly, not scraped.</p>
              </div>
              <span className="text-caption font-semibold text-emerald-300">LINK</span>
            </div>
          </a>
        </section>
        <p className="text-caption text-slate-500">{(briefing?.credits ?? []).join(" · ")}</p>
      </div>

      <footer className="glass-card rounded-2xl px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <img src={`${import.meta.env.BASE_URL}h2c-creates.jpg`} alt="" className="size-12 shrink-0 rounded-full border border-emerald-400/70 bg-white object-cover" />
            <div>
              <div className="text-micro font-semibold tracking-wider text-emerald-300 uppercase">About the author</div>
              <a href="https://www.haroldhenrycabanilla.com" target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-slate-50 hover:text-emerald-200">
                Engr. Harold Henry G. Cabanilla
              </a>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-400">
                Senior Manager for Risk, Quality and Sustainability at Semirara Mining and Power Corporation.
                Licensed Chemical Engineer. h2c_Creates — To GOD be the Glory.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://www.haroldhenrycabanilla.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-100"
            >
              haroldhenrycabanilla.com
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
            <a
              href="https://docs.google.com/forms/d/e/1FAIpQLSedUpS-6ERmkio3noR_o1nS1UO0nf3sO48BH9t3AbLXvKv19w/viewform"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/20"
            >
              Feedback
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
        <p className="mt-3 max-w-3xl text-caption leading-relaxed text-slate-500">
          No sign-in and no analytics. Map tiles go to Esri. The PAGASA embed loads X. Source links leave this site.
          Weather numbers come from the free feeds listed above, written into the briefing file by a scheduled job.
        </p>
      </footer>
    </div>
  );
}
