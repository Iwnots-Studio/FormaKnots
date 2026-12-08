"use client";

import { useId } from "react";
import type { Placement, Sheet } from "@/lib/print/plan";
import type { PageFrame } from "@/lib/print/extras";
import { rotatedOrigin } from "@/lib/print/render";
import { fromPt, mm } from "@/lib/print/units";

export interface PreviewToggles {
  boxes: boolean;
  labels: boolean;
  safeMm: number;
}

const cmykToRgb = ([c, m, y, k]: [number, number, number, number]) =>
  `rgb(${Math.round(255 * (1 - c) * (1 - k))} ${Math.round(255 * (1 - m) * (1 - k))} ${Math.round(255 * (1 - y) * (1 - k))})`;

/** Live proof of one sheet: artwork placed exactly as the renderer will, plus marks and box overlays. */
export function SheetPreview({
  sheet,
  frames,
  thumbs,
  toggles,
  maxHeight = 720,
}: {
  sheet: Sheet;
  frames: PageFrame[];
  thumbs: Record<number, string>;
  toggles: PreviewToggles;
  maxHeight?: number | string;
}) {
  const uid = useId().replace(/:/g, "");
  const { w: W, h: H } = sheet;
  const ruler = mm(6);
  const flip = `translate(0 ${H}) scale(1 -1)`;
  const hair = Math.max(W, H) / 900;

  const art = (p: Placement, i: number) => {
    if (p.src < 0) return null;
    const f = frames[p.src];
    const href = thumbs[p.src];
    if (!f) return null;
    const s = (p.rotate === 90 || p.rotate === 270 ? p.dest.h : p.dest.w) / p.srcRect.w;
    const o = rotatedOrigin(p.dest, p.rotate);
    const ax = f.trimX + p.srcRect.x;
    const ay = f.trimY + p.srcRect.y;
    return (
      <g key={`a${i}`} clipPath={`url(#${uid}c${i})`}>
        <g transform={`translate(${o.x} ${o.y}) rotate(${-p.rotate}) scale(${s}) translate(${-ax} ${-ay})`}>
          {href ? (
            <image href={href} x={0} y={0} width={f.cropW} height={f.cropH} preserveAspectRatio="none" transform={`translate(0 ${f.cropH}) scale(1 -1)`} />
          ) : (
            <rect x={0} y={0} width={f.cropW} height={f.cropH} fill="#e8e8ec" />
          )}
        </g>
      </g>
    );
  };

  // Ruler ticks every 10 mm, labels every 50 mm.
  const ticks = (len: number) => Array.from({ length: Math.floor(fromPt(len, "mm") / 10) + 1 }, (_, i) => i * 10);

  return (
    <svg
      viewBox={`${-ruler} ${-ruler} ${W + ruler + mm(2)} ${H + ruler + mm(2)}`}
      className="h-auto w-full"
      style={{ maxHeight }}
      role="img"
      aria-label={`Sheet ${fromPt(W, "mm").toFixed(0)} × ${fromPt(H, "mm").toFixed(0)} mm, ${sheet.side}`}
      data-testid="print-sheet-preview"
    >
      <defs>
        {sheet.placements.map((p, i) => (
          <clipPath key={i} id={`${uid}c${i}`}>
            <rect x={p.dest.x} y={p.dest.y} width={p.dest.w} height={p.dest.h} />
          </clipPath>
        ))}
        <pattern id={`${uid}blank`} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={8} stroke="var(--line-strong)" strokeWidth={1.5} />
        </pattern>
      </defs>

      {/* Rulers (mm) */}
      <g fontFamily="var(--font-mono), monospace" fontSize={mm(1.8)} fill="var(--fg-subtle)">
        {ticks(W).map((v) => (
          <g key={`tx${v}`}>
            <line x1={mm(v)} x2={mm(v)} y1={-ruler * (v % 50 ? 0.35 : 0.7)} y2={0} stroke="var(--fg-subtle)" strokeWidth={hair} />
            {v % 50 === 0 && <text x={mm(v) + mm(0.6)} y={-ruler * 0.45}>{v}</text>}
          </g>
        ))}
        {ticks(H).map((v) => (
          <g key={`ty${v}`}>
            <line y1={mm(v)} y2={mm(v)} x1={-ruler * (v % 50 ? 0.35 : 0.7)} x2={0} stroke="var(--fg-subtle)" strokeWidth={hair} />
            {v % 50 === 0 && v > 0 && <text x={-ruler * 0.95} y={mm(v) - mm(0.6)}>{v}</text>}
          </g>
        ))}
      </g>

      <rect x={0} y={0} width={W} height={H} fill="var(--sheet)" stroke="var(--line-strong)" strokeWidth={hair} />

      <g transform={flip}>
        {sheet.placements.map((p, i) =>
          p.src < 0 ? <rect key={`b${i}`} x={p.trim.x} y={p.trim.y} width={p.trim.w} height={p.trim.h} fill={`url(#${uid}blank)`} opacity={0.5} /> : art(p, i)
        )}

        {sheet.marks.map((m, i) => {
          if (m.kind === "line")
            return (
              <line
                key={`m${i}`}
                x1={m.x1}
                y1={m.y1}
                x2={m.x2}
                y2={m.y2}
                stroke={m.role === "fold" ? "var(--mark-fold)" : m.role === "glue" ? "var(--mark-safe)" : "#111"}
                strokeWidth={Math.max(m.width, hair)}
                strokeDasharray={m.dash?.join(" ")}
              />
            );
          if (m.kind === "target")
            return (
              <g key={`m${i}`} stroke="#111" strokeWidth={Math.max(0.3, hair)} fill="none">
                <circle cx={m.x} cy={m.y} r={m.r * 0.6} />
                <circle cx={m.x} cy={m.y} r={m.r * 0.3} fill="#111" />
                <line x1={m.x - m.r} x2={m.x + m.r} y1={m.y} y2={m.y} />
                <line y1={m.y - m.r} y2={m.y + m.r} x1={m.x} x2={m.x} />
              </g>
            );
          if (m.kind === "patch") return <rect key={`m${i}`} x={m.x} y={m.y} width={m.w} height={m.h} fill={cmykToRgb(m.cmyk)} />;
          if (m.kind === "cut")
            return m.shape === "ellipse" ? (
              <ellipse key={`m${i}`} cx={m.x + m.w / 2} cy={m.y + m.h / 2} rx={m.w / 2} ry={m.h / 2} fill="none" stroke="#e5007e" strokeWidth={Math.max(0.6, hair * 1.4)} />
            ) : (
              <rect key={`m${i}`} x={m.x} y={m.y} width={m.w} height={m.h} rx={m.shape === "rounded" ? m.r : 0} fill="none" stroke="#e5007e" strokeWidth={Math.max(0.6, hair * 1.4)} />
            );
          return null;
        })}

        {toggles.boxes &&
          sheet.placements.map((p, i) => (
            <g key={`o${i}`} fill="none" strokeWidth={hair * 1.2}>
              {(p.dest.w > p.trim.w + 0.5 || p.dest.h > p.trim.h + 0.5) && (
                <rect x={p.dest.x} y={p.dest.y} width={p.dest.w} height={p.dest.h} stroke="var(--mark-bleed)" />
              )}
              <rect x={p.trim.x} y={p.trim.y} width={p.trim.w} height={p.trim.h} stroke="var(--accent)" />
              {toggles.safeMm > 0 && p.trim.w > 2 * mm(toggles.safeMm) && (
                <rect
                  x={p.trim.x + mm(toggles.safeMm)}
                  y={p.trim.y + mm(toggles.safeMm)}
                  width={p.trim.w - 2 * mm(toggles.safeMm)}
                  height={p.trim.h - 2 * mm(toggles.safeMm)}
                  stroke="var(--mark-safe)"
                  strokeDasharray={`${hair * 4} ${hair * 3}`}
                />
              )}
            </g>
          ))}
      </g>

      {/* Text sits outside the flipped frame so it reads upright. */}
      {sheet.marks.map((m, i) =>
        m.kind === "text" ? (
          <text key={`t${i}`} x={m.x} y={H - m.y} fontSize={m.size} fill="#111" fontFamily="Helvetica, Arial, sans-serif">
            {m.text}
          </text>
        ) : null
      )}
      {toggles.labels &&
        sheet.placements.map((p, i) =>
          p.label || p.src >= 0 ? (
            <g key={`l${i}`}>
              <rect
                x={p.trim.x + mm(1.5)}
                y={H - (p.trim.y + p.trim.h) + mm(1.5)}
                width={mm(4) + String(p.label ?? p.src + 1).length * mm(2.2)}
                height={mm(5)}
                rx={mm(1)}
                fill="var(--accent)"
              />
              <text
                x={p.trim.x + mm(3)}
                y={H - (p.trim.y + p.trim.h) + mm(5.1)}
                fontSize={mm(3.4)}
                fill="#fff"
                fontFamily="var(--font-mono), monospace"
              >
                {p.label ?? p.src + 1}
              </text>
            </g>
          ) : null
        )}
    </svg>
  );
}
