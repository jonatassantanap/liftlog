import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDayMonth, formatShort, parseISODate } from '../lib/dates';
import { fmt } from '../lib/format';
import type { WeightLog } from '../lib/types';

const H = 220;
const PAD = { top: 12, right: 16, bottom: 26, left: 40 };

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = Math.max(max - min, 0.5);
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) out.push(Math.round(v * 100) / 100);
  if (out[out.length - 1] < max) out.push(Math.round((out[out.length - 1] + step) * 100) / 100);
  return out;
}

/** Linha única do peso ao longo do tempo (eixo X proporcional às datas), com tooltip. */
export function WeightChart({ logs }: { logs: WeightLog[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el);
    setW(el.clientWidth || 600);
    return () => ro.disconnect();
  }, []);

  const pts = useMemo(() => [...logs].sort((a, b) => a.date.localeCompare(b.date)), [logs]);
  const geo = useMemo(() => {
    if (pts.length === 0) return null;
    const times = pts.map((p) => parseISODate(p.date).getTime());
    const t0 = times[0];
    const t1 = times[times.length - 1];
    const vals = pts.map((p) => p.weightKg);
    const pad = Math.max(0.5, (Math.max(...vals) - Math.min(...vals)) * 0.1);
    const ticks = niceTicks(Math.min(...vals) - pad, Math.max(...vals) + pad);
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const iw = Math.max(10, w - PAD.left - PAD.right);
    const ih = H - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + (t1 === t0 ? iw / 2 : ((t - t0) / (t1 - t0)) * iw);
    const y = (v: number) => PAD.top + ih - ((v - y0) / (y1 - y0 || 1)) * ih;
    const xy = pts.map((p, i) => ({ x: x(times[i]), y: y(p.weightKg), p }));
    return { xy, ticks, y, iw };
  }, [pts, w]);

  if (!geo) return null;
  const { xy, ticks, y } = geo;
  const path = xy.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');
  const showDots = xy.length <= 40;
  const h = hover !== null ? xy[hover] : null;

  const onMove = (clientX: number) => {
    const rect = wrap.current?.getBoundingClientRect();
    if (!rect) return;
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < xy.length; i++) if (Math.abs(xy[i].x - px) < Math.abs(xy[best].x - px)) best = i;
    setHover(best);
  };

  return (
    <div ref={wrap} className="relative w-full select-none">
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={`Gráfico do peso: de ${fmt(pts[0].weightKg, 1)} kg em ${formatShort(pts[0].date)} a ${fmt(pts[pts.length - 1].weightKg, 1)} kg em ${formatShort(pts[pts.length - 1].date)}`}
        onPointerMove={(e) => onMove(e.clientX)}
        onPointerDown={(e) => onMove(e.clientX)}
        onPointerLeave={() => setHover(null)}
        className="touch-pan-y"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#64748b" className="tabular">
              {fmt(t, 1)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 6} fontSize={11} fill="#64748b">
          {formatDayMonth(pts[0].date)}
        </text>
        {pts.length > 1 && (
          <text x={w - PAD.right} y={H - 6} fontSize={11} fill="#64748b" textAnchor="end">
            {formatDayMonth(pts[pts.length - 1].date)}
          </text>
        )}
        {h && <line x1={h.x} x2={h.x} y1={PAD.top} y2={H - PAD.bottom} stroke="#94a3b8" strokeWidth={1} strokeDasharray="3 3" />}
        <path d={path} fill="none" stroke="var(--color-protein)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {xy.map((q, i) =>
          showDots || i === xy.length - 1 || i === hover ? (
            <circle key={q.p.id} cx={q.x} cy={q.y} r={i === hover ? 5 : 4} fill="var(--color-protein)" stroke="#fff" strokeWidth={2} />
          ) : null,
        )}
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: Math.min(Math.max(h.x - 60, 0), w - 130) }}
        >
          <div className="text-slate-500">{formatShort(h.p.date)}</div>
          <div className="tabular font-semibold text-slate-900">{fmt(h.p.weightKg, 1)} kg</div>
          {h.p.bodyFatPct != null && <div className="tabular text-slate-600">{fmt(h.p.bodyFatPct, 1)}% gordura</div>}
        </div>
      )}
    </div>
  );
}
