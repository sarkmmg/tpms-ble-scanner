import { useState } from 'react';
import type { RssiSample } from '../types/tpms';
import { formatTimestamp } from '../lib/tpmsProtocol';

interface RssiTraceChartProps {
  samples: RssiSample[];
  rssiThreshold: number;
  isScanning: boolean;
}

const MIN_DBM = -90;
const MAX_DBM = -30;

function dbmToY(dbm: number, height: number, padY: number): number {
  const clamped = Math.max(MIN_DBM, Math.min(MAX_DBM, dbm));
  const ratio = (clamped - MIN_DBM) / (MAX_DBM - MIN_DBM);
  return height - padY - ratio * (height - padY * 2);
}

export function RssiTraceChart({
  samples,
  rssiThreshold,
  isScanning,
}: RssiTraceChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 380;
  const height = 148;
  const padLeft = 36;
  const padRight = 10;
  const padY = 14;
  const plotW = width - padLeft - padRight;

  const thresholdY = dbmToY(rssiThreshold, height, padY);
  const gridTicks = [-35, -55, -75, -85];

  const visibleSamples = samples.slice(-28);

  const points = visibleSamples.map((s, idx) => {
    const x =
      visibleSamples.length <= 1
        ? padLeft + plotW
        : padLeft + (idx / (visibleSamples.length - 1)) * plotW;
    const y = dbmToY(s.rssi, height, padY);
    return { x, y, sample: s };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const activePoint = hoveredIdx != null ? points[hoveredIdx] : points[points.length - 1];

  return (
    <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-4">
      <div className="flex items-baseline justify-between gap-2 mb-2.5">
        <h2 className="text-xs font-semibold text-[#C9D1D9]">
          RSSI სიგნალის დინამიკა (dBm)
        </h2>
        <span className="font-mono text-xs tabular-nums text-[#8B949E]">
          {activePoint
            ? `${activePoint.sample.rssi} dBm · ${formatTimestamp(activePoint.sample.timestamp)}`
            : isScanning
              ? 'სიგნალის მოლოდინში...'
              : 'მონაცემები არ არის'}
        </span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[148px] cursor-crosshair select-none"
          onMouseLeave={() => setHoveredIdx(null)}
          role="img"
          aria-label="RSSI სიგნალის რეალურ დროში გრაფიკი"
        >
          {/* Horizontal gridlines */}
          {gridTicks.map((tick) => {
            const y = dbmToY(tick, height, padY);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#21262D"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="#8B949E"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* RSSI Threshold Line */}
          <line
            x1={padLeft}
            y1={thresholdY}
            x2={width - padRight}
            y2={thresholdY}
            stroke="#3FB950"
            strokeWidth="1.25"
            strokeDasharray="4 3"
          />
          <text
            x={width - padRight - 2}
            y={thresholdY - 4}
            textAnchor="end"
            fill="#3FB950"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            ზღვარი {rssiThreshold} dBm
          </text>

          {/* Trace polyline */}
          {points.length > 1 && (
            <polyline
              fill="none"
              stroke="#58A6FF"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polylinePoints}
            />
          )}

          {/* Hover vertical crosshair */}
          {hoveredIdx != null && points[hoveredIdx] && (
            <line
              x1={points[hoveredIdx].x}
              y1={padY}
              x2={points[hoveredIdx].x}
              y2={height - padY}
              stroke="#484F58"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
          )}

          {/* Sample dots & interactive hit zones */}
          {points.map((pt, idx) => (
            <g key={pt.sample.id}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoveredIdx === idx ? 4.5 : pt.sample.passed ? 3.5 : 2.2}
                fill={pt.sample.passed ? '#3FB950' : '#58A6FF'}
                stroke="#0D1117"
                strokeWidth="1"
              />
              <rect
                x={pt.x - 7}
                y={0}
                width={14}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            </g>
          ))}
        </svg>

        {visibleSamples.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-xs text-[#8B949E]">
              დააჭირე „სკანირება (მიადე)“ სიგნალის ჩასაწერად
            </span>
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[#8B949E]">
        <span>ლურჯი ხაზი: შემომავალი RSSI</span>
        <span>წყვეტილი მწვანე: ჩაკეტვის ზღვარი</span>
      </div>
    </div>
  );
}
