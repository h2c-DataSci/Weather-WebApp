import { useEffect, useMemo, useState } from "react";
import { formatStampPht, satImageUrl, type SatFrame, withinHours } from "@/lib/satellite";

const PRODUCTS = [
  { id: "snd", label: "Sandwich" },
  { id: "b13", label: "Infrared" },
  { id: "hrp", label: "Heavy rain" },
  { id: "tre", label: "True color" },
  { id: "b08", label: "Water vapour" },
] as const;

type SatellitePanelProps = {
  frames: SatFrame[];
  status: boolean | null;
  area: "se2" | "fd";
  product: string;
  hours: 3 | 24;
  index: number;
  playing: boolean;
  onArea: (area: "se2" | "fd") => void;
  onProduct: (product: string) => void;
  onHours: (hours: 3 | 24) => void;
  onIndex: (index: number) => void;
  onPlaying: (playing: boolean) => void;
};

export function SatellitePanel({
  frames,
  status,
  area,
  product,
  hours,
  index,
  playing,
  onArea,
  onProduct,
  onHours,
  onIndex,
  onPlaying,
}: SatellitePanelProps) {
  const [open, setOpen] = useState(false);
  const windowFrames = useMemo(() => [...withinHours(frames, hours)].reverse(), [frames, hours]);
  const frame = windowFrames[Math.min(index, Math.max(windowFrames.length - 1, 0))];
  const src = frame ? satImageUrl(area, product, frame.hhmm) : "";
  const stamp = frame?.time ? formatStampPht(frame.time) : frame?.label || "";

  useEffect(() => {
    const start = Math.min(index, Math.max(windowFrames.length - 1, 0));
    for (const item of windowFrames.slice(start, start + 6)) {
      const url = satImageUrl(area, product, item.hhmm);
      if (!url) continue;
      const image = new Image();
      image.src = url;
    }
  }, [windowFrames, area, product, index]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <section className="glass-card space-y-3 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-50">Himawari Southeast Asia</h2>
        <div className="flex flex-wrap gap-1">
          <button type="button" aria-pressed={area === "se2"} className="min-h-11 rounded-lg border border-emerald-400/40 px-3 text-xs" onClick={() => onArea("se2")}>
            Southeast Asia
          </button>
          <button type="button" aria-pressed={area === "fd"} className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs" onClick={() => onArea("fd")}>
            Full disk
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-400">Area SE2 covers Semirara, Calaca, Makati, General Trias, and the PAR. Times are observation labels from JMA, shown in Philippine time.</p>
      <div className="flex flex-wrap gap-1">
        {PRODUCTS.map((item) => (
          <button key={item.id} type="button" aria-pressed={product === item.id} className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs" onClick={() => onProduct(item.id)}>
            {item.label}
          </button>
        ))}
        <button type="button" aria-pressed={hours === 3} className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs" onClick={() => onHours(3)}>
          3 h
        </button>
        <button type="button" aria-pressed={hours === 24} className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs" onClick={() => onHours(24)}>
          24 h
        </button>
        <button type="button" className="min-h-11 rounded-lg border border-emerald-400/40 px-3 text-xs" onClick={() => onPlaying(!playing)}>
          {playing ? "Pause" : "Play"}
        </button>
      </div>
      {status === false ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100" role="status">
          List unavailable. The dated frame list could not be read, so this board will not guess an image name from the clock.
        </p>
      ) : null}
      {frame && src ? (
        <>
          <button type="button" className="block w-full" onClick={() => setOpen(true)} aria-label="Open the satellite image larger">
            <img src={src} alt={`${area === "fd" ? "Himawari full disk" : "Himawari Southeast Asia"} ${product} ${stamp}`} className="max-h-[70vh] w-full rounded-xl bg-slate-950 object-contain" />
          </button>
          <p className="text-sm text-emerald-100">{stamp || frame.label}</p>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            Frame
            <input className="min-h-11 flex-1" type="range" min={0} max={Math.max(windowFrames.length - 1, 0)} value={Math.min(index, Math.max(windowFrames.length - 1, 0))} onChange={(event) => onIndex(Number(event.target.value))} />
          </label>
        </>
      ) : null}
      {open && src ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/90 p-4" role="dialog" aria-modal="true" aria-label="Satellite image">
          <button type="button" className="absolute top-4 right-4 min-h-11 rounded-lg border border-slate-600 px-3 text-sm" onClick={() => setOpen(false)}>
            Close
          </button>
          <img src={src} alt="" className="max-h-full max-w-full object-contain" />
        </div>
      ) : null}
    </section>
  );
}
