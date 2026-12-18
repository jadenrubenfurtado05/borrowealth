import React from "react";
import {
  ResponsiveContainer, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceArea,
} from "recharts";
import { KIND_STYLE, TIER_BANDS } from "../lib/rules.js";
import { formatDate } from "../lib/format.js";

function Dot({ cx, cy, payload }) {
  if (cx == null || cy == null) return null;
  const color = KIND_STYLE[payload.kind]?.color || "#0F766E";
  return <circle cx={cx} cy={cy} r={5.5} fill={color} stroke="#fff" strokeWidth={2} />;
}

function Tip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const e = payload[0].payload;
  return (
    <div className="bg-white/95 border border-[#E2E8F0] rounded-2xl shadow-lg px-4 py-3 text-xs max-w-[260px]">
      <p className="font-semibold text-[#0F172A] text-sm">{e.label}</p>
      <p className="text-[#64748B]">{formatDate(e.timestamp)}</p>
      <p className="mt-1.5 text-[#0F172A]">
        Trust Score <strong className="tabular">{e.after}</strong>{" "}
        <span className={e.delta > 0 ? "text-[#059669]" : e.delta < 0 ? "text-[#DC2626]" : "text-[#64748B]"}>
          ({e.kind === "ONBOARD" ? "start" : `${e.delta > 0 ? "+" : ""}${e.delta}`})
        </span>
      </p>
      <p className="text-[#475569] mt-1 font-mono text-[11px] leading-snug">{e.rule}</p>
    </div>
  );
}

/** Trust Score over chain time, drawn over the tier bands that set rate and limit. */
export default function ScoreChart({ timeline, height = 260 }) {
  const data = timeline.map((e, i) => ({ ...e, x: e.timestamp + i * 0.001 }));  // keep same-block events apart
  const scores = data.map((d) => d.after);
  const lo = Math.max(300, Math.floor((Math.min(...scores, 600) - 25) / 25) * 25);
  const hi = Math.min(900, Math.ceil((Math.max(...scores, 700) + 25) / 25) * 25);
  const bands = TIER_BANDS.filter((b) => b.to > lo && b.from < hi);

  return (
    <div style={{ height }} role="img" aria-label="Trust Score history chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 34, left: -8, bottom: 0 }}>
          {bands.map((b) => (
            <ReferenceArea key={b.tier} y1={Math.max(b.from, lo)} y2={Math.min(b.to, hi)} fill={b.fill} fillOpacity={1}
              ifOverflow="hidden" label={{ value: b.tier, position: "right", fill: "#94A3B8", fontSize: 11, fontWeight: 700 }} />
          ))}
          <CartesianGrid vertical={false} stroke="#E2E8F0" strokeDasharray="3 3" />
          <XAxis dataKey="x" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={formatDate}
                 tick={{ fill: "#64748B", fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={40} />
          <YAxis domain={[lo, hi]} tick={{ fill: "#64748B", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={<Tip />} cursor={{ stroke: "#CBD5E1" }} />
          <Line type="stepAfter" dataKey="after" stroke="#0F766E" strokeWidth={2} dot={<Dot />}
                activeDot={{ r: 8, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function KindLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#475569]">
      {Object.entries(KIND_STYLE).map(([k, v]) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: v.color }} />{v.label}
        </span>
      ))}
    </div>
  );
}
