// Small hand-built SVG charts. One accent colour for the main series, a
// neutral grey for comparison, red only for values below zero.

import { useMemo, useRef, useState } from "react";
import { nairaShort, naira } from "../engine/format";

interface Series { label: string; values: number[]; color: string; dashed?: boolean }

export function LineChart({ labels, series, height = 220, ariaLabel }: { labels: string[]; series: Series[]; height?: number; ariaLabel: string }) {
  const W = 640, H = height, padL = 52, padR = 26, padT = 12, padB = 28;
  const all = series.flatMap((s) => s.values);
  const min = Math.min(0, ...all);
  const max = Math.max(...all) * 1.08 || 1;
  const x = (i: number) => padL + (i * (W - padL - padR)) / Math.max(1, labels.length - 1);
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const ticks = useMemo(() => niceTicks(min, max, 4), [min, max]);
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);

  const onMove = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - padL) / (W - padL - padR)) * (labels.length - 1));
    setHover(Math.max(0, Math.min(labels.length - 1, i)));
  };

  return (
    <div style={{ position: "relative" }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={ariaLabel} onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ display: "block" }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#98a2b3" : "#eef2f6"} strokeWidth={1} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#667085" >{nairaShort(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (i % Math.ceil(labels.length / 7) === 0 || i === labels.length - 1) && (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#667085">{l}</text>
        ))}
        {series.map((s) => (
          <path key={s.label} d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={2.25} strokeDasharray={s.dashed ? "5 4" : undefined} strokeLinejoin="round" />
        ))}
        {series.map((s) => s.values.map((v, i) => v < 0 && <circle key={`${s.label}${i}`} cx={x(i)} cy={y(v)} r={3.5} fill="#b42318" />))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="#98a2b3" strokeDasharray="3 3" />}
        {hover !== null && series.map((s) => <circle key={s.label} cx={x(hover)} cy={y(s.values[hover])} r={4} fill="#fff" stroke={s.color} strokeWidth={2} />)}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(Math.min(...series.map((s) => y(s.values[hover]))) / H) * 100}%` }}>
          <div style={{ opacity: 0.7 }}>{labels[hover]}</div>
          {series.map((s) => <div key={s.label}>{s.label}: <span className="num">{naira(s.values[hover])}</span></div>)}
        </div>
      )}
      <div className="row wrap small muted" style={{ gap: 16, marginTop: 6 }}>
        {series.map((s) => (
          <span key={s.label} className="row" style={{ gap: 6 }}>
            <svg width="18" height="8" aria-hidden><line x1="0" x2="18" y1="4" y2="4" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dashed ? "4 3" : undefined} /></svg>
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BarChart({ labels, values, secondary, height = 200, ariaLabel, primaryLabel, secondaryLabel }: {
  labels: string[]; values: number[]; secondary?: number[]; height?: number; ariaLabel: string; primaryLabel: string; secondaryLabel?: string;
}) {
  const W = 640, H = height, padL = 52, padR = 8, padT = 10, padB = 26;
  const max = Math.max(...values, ...(secondary ?? [])) * 1.1 || 1;
  const ticks = niceTicks(0, max, 4);
  const band = (W - padL - padR) / labels.length;
  const bw = secondary ? band * 0.32 : band * 0.5;
  const y = (v: number) => padT + (1 - v / max) * (H - padT - padB);
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={ariaLabel} style={{ display: "block" }} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#eef2f6" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#667085" >{nairaShort(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => {
          const cx = padL + band * i + band / 2;
          return (
            <g key={l} onMouseEnter={() => setHover(i)}>
              <rect x={padL + band * i} y={padT} width={band} height={H - padT - padB} fill="transparent" />
              <rect x={secondary ? cx - bw - 2 : cx - bw / 2} y={y(values[i])} width={bw} height={Math.max(0, H - padB - y(values[i]))} rx={3} fill={hover === i ? "#1d4ed8" : "#2563eb"} />
              {secondary && <rect x={cx + 2} y={y(Math.max(0, secondary[i]))} width={bw} height={Math.max(0, H - padB - y(Math.max(0, secondary[i])))} rx={3} fill="#98a2b3" />}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="#667085">{l}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${((padL + band * hover + band / 2) / W) * 100}%`, top: `${(y(values[hover]) / H) * 100}%` }}>
          <div style={{ opacity: 0.7 }}>{labels[hover]}</div>
          <div>{primaryLabel}: <span className="num">{naira(values[hover])}</span></div>
          {secondary && <div>{secondaryLabel}: <span className="num">{naira(secondary[hover])}</span></div>}
        </div>
      )}
      <div className="row small muted" style={{ gap: 16, marginTop: 6 }}>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: "#2563eb" }} />{primaryLabel}</span>
        {secondary && <span className="row" style={{ gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: "#98a2b3" }} />{secondaryLabel}</span>}
      </div>
    </div>
  );
}

export function ScoreRing({ score, band }: { score: number; band: string }) {
  const r = 64, c = 2 * Math.PI * r;
  const color = score >= 68 ? "#2563eb" : score >= 55 ? "#d97706" : "#dc2626";
  return (
    <div className="score-ring" aria-label={`Evidence score ${score} out of 100, band ${band}`}>
      <svg width="148" height="148" viewBox="0 0 148 148">
        <circle cx="74" cy="74" r={r} fill="none" stroke="#f1f5f9" strokeWidth="10" />
        <circle cx="74" cy="74" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />
      </svg>
      <div className="center">
        <div>
          <div className="score-big">{score}</div>
          <div className="small muted">Band {band}</div>
        </div>
      </div>
    </div>
  );
}

function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(Math.round(v));
  return out;
}
