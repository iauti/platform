'use client';
import { useState } from 'react';
import { chart } from '@iauti/platform-theme';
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
    return <div className="grid h-56 place-items-center text-control text-muted">No check-ins in this range.</div>;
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
        {/* Same height as the plot, so a tick's % is of the plot and not of the date row below it. */}
        <div className="pointer-events-none absolute top-0 left-0 h-56 w-8">
          {ticks.map((t) => (
            <div key={t} className="absolute right-0 -translate-y-1/2 text-right text-meta text-muted tabular-nums" style={{ top: `${(1 - t / niceMax) * 100}%` }}>{t}</div>
          ))}
        </div>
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
              <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke={chart.grid} vectorEffect="non-scaling-stroke" />
            ))}
            {paths.map((p) => (
              <g key={p.key}>
                <path d={p.d} fill={p.color} fillOpacity={0.88} />
                <path d={p.line} fill="none" stroke={p.color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
            {markers.map((m) => (
              <line key={m.label} x1={x(m.index)} x2={x(m.index)} y1={0} y2={H} stroke={chart.cursor} strokeOpacity={0.35} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            ))}
            {hover !== null ? <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke={chart.cursor} strokeOpacity={0.35} vectorEffect="non-scaling-stroke" /> : null}
          </svg>
          {markers.map((m) => (
            <div key={m.label} className="pointer-events-none absolute -top-1 -translate-x-1/2 rounded-control bg-surface px-1.5 text-meta font-semibold whitespace-nowrap" style={{ left: `${(x(m.index) / W) * 100}%`, color: m.color }}>
              {m.label}
            </div>
          ))}
          {hover !== null ? (
            <div
              className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-field border border-line bg-surface px-3 py-2 text-label shadow-menu"
              style={x(hover) / W > 0.6 ? { right: `${100 - (x(hover) / W) * 100 + 1}%` } : { left: `${(x(hover) / W) * 100 + 1}%` }}
            >
              <div className="mb-1 font-bold text-ink">{days[hover]} · {totals[hover]}</div>
              {[...series].reverse().map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</span>
                  <span className="tabular-nums">{s.values[hover] ?? 0}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div className="relative mt-1.5 h-4 text-meta text-muted">
          {days.map((d, i) => (i % labelEvery === 0 || i === days.length - 1) && !(i !== days.length - 1 && days.length - 1 - i < labelEvery / 2) ? (
            // The first date starts at the axis and the last ends at the edge, so neither runs into the y labels or out of the card.
            <span key={d} className={`absolute whitespace-nowrap ${days.length > 1 && i === 0 ? '' : days.length > 1 && i === days.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${(x(i) / W) * 100}%` }}>{d.slice(5)}</span>
          ) : null)}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 pl-10 text-label text-body-2">
        {[...series].reverse().map((s) => (
          <span key={s.key} className="flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</span>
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
