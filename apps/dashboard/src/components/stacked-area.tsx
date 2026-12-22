'use client';
import { useState } from 'react';
import type { StackedSeries } from '@/lib/series';

const W = 800;
const H = 220;

/** Stacked area chart in plain SVG, with dashed markers where a version first shows up. */
export function StackedArea({ data }: { data: StackedSeries }) {
  const { days, series, markers } = data;
  const [hover, setHover] = useState<number | null>(null);
  const totals = days.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const niceMax = niceCeil(max);
  const x = (i: number) => (days.length <= 1 ? W / 2 : (i / (days.length - 1)) * W);
  const y = (v: number) => H - (v / niceMax) * H;

  if (!series.length) {
    return <div className="grid h-56 place-items-center text-gray-500">No check-ins in this range.</div>;
  }

  const stacks: number[][] = [];
  let base = days.map(() => 0);
  for (const s of series) {
    const top = base.map((b, i) => b + (s.values[i] ?? 0));
    stacks.push(top);
    base = top;
  }
  const paths = series.map((s, k) => {
    const top = stacks[k]!;
    const bottom = k === 0 ? days.map(() => 0) : stacks[k - 1]!;
    const up = top.map((v, i) => `${x(i)},${y(v)}`).join(' L');
    const down = bottom.map((v, i) => `${x(i)},${y(v)}`).reverse().join(' L');
    return { d: `M${up} L${down} Z`, line: `M${up}`, color: s.color, key: s.key };
  });
  const ticks = [0, 0.5, 1].map((f) => Math.round(niceMax * f));
  const labelEvery = Math.max(1, Math.ceil(days.length / 6));

  return (
    <div>
      <div className="relative pl-10">
        {ticks.map((t) => (
          <div key={t} className="absolute left-0 w-8 -translate-y-1/2 text-right text-[11px] text-gray-400 tabular-nums" style={{ top: `${(1 - t / niceMax) * 100}%` }}>{t}</div>
        ))}
        <div
          className="relative h-56"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const f = (e.clientX - r.left) / r.width;
            setHover(Math.min(days.length - 1, Math.max(0, Math.round(f * (days.length - 1)))));
          }}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke="#e5e7eb" vectorEffect="non-scaling-stroke" />
            ))}
            {paths.map((p) => (
              <g key={p.key}>
                <path d={p.d} fill={p.color} fillOpacity={0.22} />
                <path d={p.line} fill="none" stroke={p.color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
            {markers.map((m) => (
              <line key={m.label} x1={x(m.index)} x2={x(m.index)} y1={0} y2={H} stroke={m.color} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            ))}
            {hover !== null ? <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="#111827" strokeOpacity={0.3} vectorEffect="non-scaling-stroke" /> : null}
          </svg>
          {markers.map((m) => (
            <div key={m.label} className="pointer-events-none absolute -top-1 -translate-x-1/2 rounded bg-white px-1 text-[10px] font-medium whitespace-nowrap" style={{ left: `${(x(m.index) / W) * 100}%`, color: m.color }}>
              {m.label}
            </div>
          ))}
          {hover !== null ? (
            <div
              className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-md border border-line bg-white px-3 py-2 text-xs shadow-sm"
              style={x(hover) / W > 0.6 ? { right: `${100 - (x(hover) / W) * 100 + 1}%` } : { left: `${(x(hover) / W) * 100 + 1}%` }}
            >
              <div className="mb-1 font-medium">{days[hover]} · {totals[hover]}</div>
              {[...series].reverse().map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label}</span>
                  <span className="tabular-nums">{s.values[hover] ?? 0}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-gray-400">
          {days.map((d, i) => (i % labelEvery === 0 || i === days.length - 1) && !(i !== days.length - 1 && days.length - 1 - i < labelEvery / 2) ? (
            <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${(x(i) / W) * 100}%` }}>{d.slice(5)}</span>
          ) : null)}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 pl-10 text-xs text-gray-600">
        {[...series].reverse().map((s) => (
          <span key={s.key} className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>
        ))}
      </div>
    </div>
  );
}

function niceCeil(n: number) {
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}
