import { useEffect, useState } from "react";

export function PanahonCard() {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!loaded) setFailed(true);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [loaded]);

  return (
    <section className="glass-card space-y-3 rounded-2xl p-4">
      <h2 className="text-base font-bold text-slate-50">PAGASA Panahon (official)</h2>
      <p className="text-xs text-slate-400">Our map above keeps SMPC sites aligned</p>
      {failed ? (
        <a
          href="https://www.panahon.gov.ph/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-50"
        >
          Open PAGASA Panahon — official radar & warnings
        </a>
      ) : (
        <iframe
          title="PAGASA Panahon"
          src="https://www.panahon.gov.ph/"
          className="h-[600px] w-full rounded-xl border border-slate-800 bg-slate-950"
          sandbox="allow-scripts allow-same-origin allow-popups"
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </section>
  );
}
