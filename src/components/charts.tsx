import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/**
 * Chart palette, validated against the dark chart surface (#18181b) with the
 * dataviz validator: both inside the dark lightness band, CVD ΔE ≥ 25
 * (tritan 7.1 → the bodyweight chart also separates them by mark shape).
 */
export const SERIES = { primary: '#65a30d', secondary: '#0284c7' };
const GRID = '#27272a';
const AXIS = '#a1a1aa';
const SURFACE = '#18181b';
/** Reference line (the weight plan): neutral grey, told apart by its dashes, not by hue. */
const PLAN = '#a1a1aa';

const fmtShortDate = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

const axisProps = {
  tick: { fill: AXIS, fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

function TooltipBox({ title, rows }: { title: string; rows: Array<{ label: string; value: string; color?: string }> }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-semibold text-zinc-100">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 text-zinc-300">
          {r.color && <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />}
          <span className="text-muted">{r.label}</span>
          <span className="ml-auto font-semibold tabular-nums text-zinc-100">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

export function ChartFrame({ children, height = 220, label }: { children: ReactNode; height?: number; label: string }) {
  return (
    <div style={{ height }} role="img" aria-label={label} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        {children as React.ReactElement}
      </ResponsiveContainer>
    </div>
  );
}

/** Single-series line over time (e.g. e1RM, top set). The card title names the series, so no legend. */
export function TimeLine({
  data,
  unit,
  name,
  detail,
}: {
  data: Array<{ t: number; v: number }>;
  unit: string;
  name: string;
  detail?: (t: number) => string | undefined;
}) {
  return (
    <ChartFrame label={`${name} ao longo do tempo`}>
      <ComposedChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={fmtShortDate} {...axisProps} minTickGap={24} />
        <YAxis {...axisProps} width={44} domain={['auto', 'auto']} tickFormatter={(v: number) => `${Math.round(v)}`} />
        <Tooltip
          cursor={{ stroke: AXIS, strokeWidth: 1, strokeDasharray: '3 3' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox
                title={fmtShortDate(payload[0].payload.t)}
                rows={[
                  { label: name, value: `${payload[0].payload.v} ${unit}`, color: SERIES.primary },
                  ...(detail?.(payload[0].payload.t) ? [{ label: 'Série', value: detail(payload[0].payload.t)! }] : []),
                ]}
              />
            ) : null
          }
        />
        <Line
          dataKey="v"
          type="monotone"
          stroke={SERIES.primary}
          strokeWidth={2}
          dot={{ r: 4, fill: SERIES.primary, stroke: SURFACE, strokeWidth: 2 }}
          activeDot={{ r: 6, fill: SERIES.primary, stroke: SURFACE, strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartFrame>
  );
}

/** Single-series bars by category label (weeks, months, sessions). */
export function Bars({
  data,
  name,
  format,
  height = 200,
}: {
  data: Array<{ label: string; v: number; title?: string }>;
  name: string;
  format: (v: number) => string;
  height?: number;
}) {
  return (
    <ChartFrame label={name} height={height}>
      <BarChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={8} />
        <YAxis {...axisProps} width={44} tickFormatter={(v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : `${Math.round(v)}`)} allowDecimals={false} />
        <Tooltip
          cursor={{ fill: 'rgba(255,255,255,0.05)' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox title={payload[0].payload.title ?? payload[0].payload.label} rows={[{ label: name, value: format(payload[0].payload.v), color: SERIES.primary }]} />
            ) : null
          }
        />
        <Bar dataKey="v" fill={SERIES.primary} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  );
}

/** Bodyweight or body fat % (its own chart: never a second axis): raw readings as dots + the Sunday–Saturday week average as a stepped line (shape + colour + legend). */
export function WeightTrend({
  data,
  dayLabel = 'Pesagem',
  title = 'Peso corporal',
  unit,
  withPlan,
  planLabel = 'Plano',
  marker,
}: {
  data: Array<{ t: number; weight: number; avg: number; plan?: number }>;
  /** Name of one reading ("Pesagem" / "Medição"). */
  dayLabel?: string;
  title?: string;
  unit: string;
  withPlan?: boolean;
  planLabel?: string;
  /** A dated event drawn as a vertical line (e.g. creatine start). */
  marker?: { t: number; label: string };
}) {
  const last = data[data.length - 1];
  return (
    <div>
      <div className="mb-1 flex items-center gap-4 px-1 text-xs text-zinc-300" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: SERIES.secondary }} /> {dayLabel} do dia
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded" style={{ background: SERIES.primary }} /> Média da semana (dom–sáb)
        </span>
        {withPlan && (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed" style={{ borderColor: PLAN }} /> {planLabel}
          </span>
        )}
      </div>
      <ChartFrame label={`${title} com média de cada semana, de domingo a sábado`}>
        <ComposedChart data={data} margin={{ top: 12, right: 44, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={fmtShortDate} {...axisProps} minTickGap={24} />
          <YAxis {...axisProps} width={44} domain={[(d: number) => Math.floor(d - 0.5), (d: number) => Math.ceil(d + 0.5)]} allowDecimals={false} tickFormatter={(v: number) => v.toFixed(0)} />
          <Tooltip
            cursor={{ stroke: AXIS, strokeWidth: 1, strokeDasharray: '3 3' }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={fmtShortDate(payload[0].payload.t)}
                  rows={[
                    { label: dayLabel, value: `${String(payload[0].payload.weight).replace('.', ',')} ${unit}`, color: SERIES.secondary },
                    { label: 'Média da semana', value: `${payload[0].payload.avg.toFixed(1).replace('.', ',')} ${unit}`, color: SERIES.primary },
                    ...(payload[0].payload.plan != null
                      ? [{ label: 'Plano', value: `${payload[0].payload.plan.toFixed(1).replace('.', ',')} ${unit}`, color: PLAN }]
                      : []),
                  ]}
                />
              ) : null
            }
          />
          {marker && (
            <ReferenceLine
              x={marker.t}
              stroke={AXIS}
              strokeDasharray="2 3"
              ifOverflow="extendDomain"
              label={{ value: marker.label, position: 'insideTopLeft', fill: '#e4e4e7', fontSize: 11 }}
            />
          )}
          {withPlan && <Line dataKey="plan" type="linear" stroke={PLAN} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} connectNulls isAnimationActive={false} />}
          <Scatter dataKey="weight" fill={SERIES.secondary} shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={4} fill={SERIES.secondary} stroke={SURFACE} strokeWidth={2} />} isAnimationActive={false} />
          <Line
            dataKey="avg"
            type="stepAfter"
            stroke={SERIES.primary}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 5, fill: SERIES.primary, stroke: SURFACE, strokeWidth: 2 }}
            isAnimationActive={false}
            label={(p: { index?: number; x?: number | string; y?: number | string }) =>
              p.index === data.length - 1 && last ? (
                <text x={Number(p.x) + 6} y={Number(p.y) + 4} fill="#e4e4e7" fontSize={11} fontWeight={600}>
                  {last.avg.toFixed(1).replace('.', ',')}
                </text>
              ) : (
                <g />
              )
            }
          />
        </ComposedChart>
      </ChartFrame>
    </div>
  );
}
