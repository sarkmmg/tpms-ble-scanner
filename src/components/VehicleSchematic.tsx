import { Bluetooth, BluetoothSearching, Gauge, Thermometer } from 'lucide-react';
import {
  TIRE_LABELS,
  type PressureUnit,
  type ScanSourceMode,
  type TirePosition,
  type TireSensorData,
} from '../types/tpms';
import {
  estimateDistanceCmFromRssi,
  formatPressure,
} from '../lib/tpmsProtocol';

interface VehicleSchematicProps {
  tires: Partial<Record<TirePosition, TireSensorData>>;
  selectedTire: TirePosition | null;
  isScanning: boolean;
  pressureUnit: PressureUnit;
  scanSourceMode: ScanSourceMode;
  probeDistanceCm: number;
  liveProbeRssi: number | null;
  rssiThreshold: number;
  onSelectTire: (pos: TirePosition) => void;
  onProbeDistanceChange: (cm: number) => void;
  onScanSourceModeChange: (mode: ScanSourceMode) => void;
  webBluetoothSupported: boolean;
}

interface TireCardProps {
  position: TirePosition;
  data?: TireSensorData;
  isSelected: boolean;
  isScanning: boolean;
  pressureUnit: PressureUnit;
  align: 'left' | 'right';
  onClick: () => void;
}

function TireStationCard({
  position,
  data,
  isSelected,
  isScanning,
  pressureUnit,
  align,
  onClick,
}: TireCardProps) {
  const isLowPressure =
    data?.pressurePsi != null && data.pressurePsi < 29.0;

  let borderClass = 'border-[#30363D] hover:border-[#484F58]';
  let stateText = 'ცარიელი';
  let stateTextClass = 'text-[#8B949E]';

  if (isSelected && isScanning) {
    borderClass = 'border-[#3FB950] bg-[#161B22]';
    stateText = 'ძიება...';
    stateTextClass = 'text-[#3FB950]';
  } else if (isSelected) {
    borderClass = 'border-[#58A6FF] bg-[#161B22]';
    stateText = data ? 'არჩეულია · შენახული' : 'არჩეულია';
    stateTextClass = 'text-[#58A6FF]';
  } else if (isLowPressure) {
    borderClass = 'border-[#D29922] bg-[#161B22]';
    stateText = 'დაბალი წნევა';
    stateTextClass = 'text-[#D29922]';
  } else if (data) {
    borderClass = 'border-[#238636] bg-[#161B22]';
    stateText = 'შენახულია';
    stateTextClass = 'text-[#3FB950]';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSelected}
      className={`group w-full sm:w-[196px] rounded-xl border-2 bg-[#161B22] p-3.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#58A6FF] cursor-pointer ${borderClass}`}
    >
      <div
        className={`flex items-baseline justify-between gap-2 ${
          align === 'right' ? 'flex-row-reverse sm:flex-row' : ''
        }`}
      >
        <span className="font-mono text-base font-bold tracking-tight text-[#E6EDF3]">
          {position}
        </span>
        <span className={`text-xs font-medium whitespace-nowrap ${stateTextClass}`}>
          {stateText}
        </span>
      </div>

      <p className="mt-0.5 text-xs text-[#8B949E] truncate">
        {TIRE_LABELS[position]}
      </p>

      <div className="mt-3 pt-2.5 border-t border-[#21262D]">
        {data ? (
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-lg font-bold text-[#E6EDF3] tabular-nums">
                {data.pressurePsi != null
                  ? formatPressure(data.pressurePsi, pressureUnit).split(' ')[0]
                  : '—'}
              </span>
              <span className="font-mono text-xs text-[#8B949E]">
                {data.pressurePsi != null ? pressureUnit : 'N/A'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#8B949E]">
              <span className="text-[#3FB950]">
                {data.macAddress.slice(-8)}
              </span>
              <span>{data.rssi} dBm</span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8B949E]">
              <span className="inline-flex items-center gap-1">
                <Thermometer className="w-3 h-3 text-[#8B949E]" aria-hidden="true" />
                {data.temperatureC != null ? `${data.temperatureC} °C` : '—'}
              </span>
              <span>
                {data.batteryPct != null ? `ბატ. ${data.batteryPct}%` : ''}
              </span>
            </div>
          </div>
        ) : (
          <div className="py-2 text-xs text-[#8B949E]">
            დააჭირე ასარჩევად და სენსორის დასაწყვილებლად
          </div>
        )}
      </div>
    </button>
  );
}

export function VehicleSchematic({
  tires,
  selectedTire,
  isScanning,
  pressureUnit,
  scanSourceMode,
  probeDistanceCm,
  liveProbeRssi,
  rssiThreshold,
  onSelectTire,
  onProbeDistanceChange,
  onScanSourceModeChange,
  webBluetoothSupported,
}: VehicleSchematicProps) {
  const wheelCoords: Record<TirePosition, { cx: number; cy: number }> = {
    FL: { cx: 34, cy: 96 },
    FR: { cx: 186, cy: 96 },
    RL: { cx: 34, cy: 264 },
    RR: { cx: 186, cy: 264 },
  };

  const activeWheel = selectedTire ? wheelCoords[selectedTire] : null;
  const pairedCount = Object.keys(tires).length;

  return (
    <section
      aria-label="ავტომობილის საბურავების სქემა"
      className="flex flex-col rounded-xl border border-[#30363D] bg-[#161B22]"
    >
      {/* Stage header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#21262D] px-5 py-3.5">
        <div>
          <h1 className="text-base font-semibold text-[#E6EDF3]">
            საბურავების სენსორების განლაგება
          </h1>
          <p className="mt-0.5 text-xs text-[#8B949E]">
            დაწყვილებული: {pairedCount}/4 · ზღვარი: {rssiThreshold} dBm (
            {estimateDistanceCmFromRssi(rssiThreshold)})
          </p>
        </div>

        {/* Interactive mode segmented selector */}
        <div
          role="group"
          aria-label="სკანირების წყარო"
          className="inline-flex items-center gap-1 rounded-lg bg-[#0D1117] p-1 border border-[#21262D]"
        >
          <button
            type="button"
            onClick={() => onScanSourceModeChange('simulation')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              scanSourceMode === 'simulation'
                ? 'bg-[#21262D] text-[#E6EDF3]'
                : 'text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            BLE სიმულაცია
          </button>
          <button
            type="button"
            onClick={() => onScanSourceModeChange('web-bluetooth')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              scanSourceMode === 'web-bluetooth'
                ? 'bg-[#21262D] text-[#E6EDF3]'
                : 'text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            Web Bluetooth
          </button>
        </div>
      </div>

      {/* Main Vehicle Schematic Area */}
      <div className="relative flex flex-col items-center justify-center px-5 py-7 lg:py-10">
        <div className="grid w-full max-w-[680px] grid-cols-1 gap-4 sm:grid-cols-[196px_1fr_196px] sm:items-center">
          {/* Left Column: FL & RL */}
          <div className="flex flex-col justify-between gap-4 sm:h-[340px]">
            <TireStationCard
              position="FL"
              data={tires.FL}
              isSelected={selectedTire === 'FL'}
              isScanning={isScanning}
              pressureUnit={pressureUnit}
              align="left"
              onClick={() => onSelectTire('FL')}
            />
            <TireStationCard
              position="RL"
              data={tires.RL}
              isSelected={selectedTire === 'RL'}
              isScanning={isScanning}
              pressureUnit={pressureUnit}
              align="left"
              onClick={() => onSelectTire('RL')}
            />
          </div>

          {/* Center SVG Chassis Blueprint */}
          <div className="flex items-center justify-center py-2">
            <svg
              viewBox="0 0 220 360"
              className="h-[300px] w-[184px] sm:h-[350px] sm:w-[214px] select-none"
              role="img"
              aria-label="მანქანის ზედხედი და 4 საბურავი"
            >
              {/* Subtle calibration grid */}
              <defs>
                <pattern
                  id="tpms-grid"
                  width="20"
                  height="20"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 20 0 L 0 0 0 20"
                    fill="none"
                    stroke="#21262D"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>
              <rect
                x="6"
                y="6"
                width="208"
                height="348"
                rx="14"
                fill="url(#tpms-grid)"
                opacity="0.45"
              />

              {/* Front & Rear Axle Guides */}
              <line
                x1="34"
                y1="96"
                x2="186"
                y2="96"
                stroke="#30363D"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <line
                x1="34"
                y1="264"
                x2="186"
                y2="264"
                stroke="#30363D"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              {/* Center Longitudinal Spine */}
              <line
                x1="110"
                y1="22"
                x2="110"
                y2="338"
                stroke="#21262D"
                strokeWidth="1"
              />

              {/* Active BLE Scan Radar Arcs */}
              {isScanning && activeWheel && (
                <g>
                  <circle
                    cx={activeWheel.cx}
                    cy={activeWheel.cy}
                    r="24"
                    fill="none"
                    stroke="#3FB950"
                    strokeWidth="1.5"
                    opacity="0.75"
                  >
                    <animate
                      attributeName="r"
                      values="14;42"
                      dur="1.5s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.8;0"
                      dur="1.5s"
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle
                    cx={activeWheel.cx}
                    cy={activeWheel.cy}
                    r="16"
                    fill="none"
                    stroke="#3FB950"
                    strokeWidth="1.2"
                    opacity="0.55"
                  >
                    <animate
                      attributeName="r"
                      values="10;32"
                      begin="0.55s"
                      dur="1.5s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.7;0"
                      begin="0.55s"
                      dur="1.5s"
                      repeatCount="indefinite"
                    />
                  </circle>
                </g>
              )}

              {/* 4 Wheel Rectangles */}
              {(['FL', 'FR', 'RL', 'RR'] as TirePosition[]).map((pos) => {
                const { cx, cy } = wheelCoords[pos];
                const isSel = selectedTire === pos;
                const paired = Boolean(tires[pos]);
                const lowP =
                  tires[pos]?.pressurePsi != null &&
                  (tires[pos]?.pressurePsi ?? 99) < 29.0;

                const stroke =
                  isSel && isScanning
                    ? '#3FB950'
                    : isSel
                      ? '#58A6FF'
                      : lowP
                        ? '#D29922'
                        : paired
                          ? '#238636'
                          : '#30363D';
                const fill =
                  isSel && isScanning
                    ? '#12261E'
                    : isSel
                      ? '#132238'
                      : paired
                        ? '#112218'
                        : '#0D1117';

                return (
                  <g
                    key={pos}
                    onClick={() => onSelectTire(pos)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - 12}
                      y={cy - 26}
                      width="24"
                      height="52"
                      rx="6"
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSel ? '2.5' : '1.75'}
                    />
                    {/* Tire tread ticks */}
                    <line
                      x1={cx - 6}
                      y1={cy - 14}
                      x2={cx + 6}
                      y2={cy - 14}
                      stroke={stroke}
                      strokeWidth="1"
                      opacity="0.5"
                    />
                    <line
                      x1={cx - 6}
                      y1={cy}
                      x2={cx + 6}
                      y2={cy}
                      stroke={stroke}
                      strokeWidth="1"
                      opacity="0.5"
                    />
                    <line
                      x1={cx - 6}
                      y1={cy + 14}
                      x2={cx + 6}
                      y2={cy + 14}
                      stroke={stroke}
                      strokeWidth="1"
                      opacity="0.5"
                    />
                  </g>
                );
              })}

              {/* Car Side Mirrors */}
              <path
                d="M 46 112 L 32 117 L 34 126 L 47 123 Z"
                fill="#161B22"
                stroke="#30363D"
                strokeWidth="1.5"
              />
              <path
                d="M 174 112 L 188 117 L 186 126 L 173 123 Z"
                fill="#161B22"
                stroke="#30363D"
                strokeWidth="1.5"
              />

              {/* Vehicle Chassis Body (faithful to TpmsScreen.kt Canvas silhouette, refined) */}
              <rect
                x="46"
                y="32"
                width="128"
                height="296"
                rx="38"
                fill="#0D1117"
                stroke="#30363D"
                strokeWidth="2.5"
              />

              {/* Inner body contour */}
              <rect
                x="53"
                y="40"
                width="114"
                height="280"
                rx="32"
                fill="#131820"
                stroke="#21262D"
                strokeWidth="1"
              />

              {/* Headlight arcs */}
              <path
                d="M 62 46 Q 74 39 86 44"
                fill="none"
                stroke="#58A6FF"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.6"
              />
              <path
                d="M 134 44 Q 146 39 158 46"
                fill="none"
                stroke="#58A6FF"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.6"
              />

              {/* Front Windshield */}
              <path
                d="M 66 106 Q 110 92 154 106 L 148 156 Q 110 148 72 156 Z"
                fill="#1C232D"
                stroke="#30363D"
                strokeWidth="1.5"
              />

              {/* Cabin Roof */}
              <rect
                x="72"
                y="162"
                width="76"
                height="72"
                rx="14"
                fill="#161B22"
                stroke="#21262D"
                strokeWidth="1.2"
              />

              {/* Rear Windshield */}
              <path
                d="M 73 242 Q 110 248 147 242 L 152 280 Q 110 290 68 280 Z"
                fill="#1C232D"
                stroke="#30363D"
                strokeWidth="1.5"
              />

              {/* Direction indicator text */}
              <text
                x="110"
                y="74"
                textAnchor="middle"
                fill="#8B949E"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
                letterSpacing="1.5"
              >
                FRONT
              </text>
              <text
                x="110"
                y="309"
                textAnchor="middle"
                fill="#8B949E"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
                letterSpacing="1.5"
              >
                REAR
              </text>
            </svg>
          </div>

          {/* Right Column: FR & RR */}
          <div className="flex flex-col justify-between gap-4 sm:h-[340px]">
            <TireStationCard
              position="FR"
              data={tires.FR}
              isSelected={selectedTire === 'FR'}
              isScanning={isScanning}
              pressureUnit={pressureUnit}
              align="right"
              onClick={() => onSelectTire('FR')}
            />
            <TireStationCard
              position="RR"
              data={tires.RR}
              isSelected={selectedTire === 'RR'}
              isScanning={isScanning}
              pressureUnit={pressureUnit}
              align="right"
              onClick={() => onSelectTire('RR')}
            />
          </div>
        </div>
      </div>

      {/* Interactive Proximity Bench Footer */}
      <div className="border-t border-[#21262D] bg-[#0D1117]/60 px-5 py-4 rounded-b-xl">
        {scanSourceMode === 'simulation' ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#C9D1D9]">
                <BluetoothSearching
                  className="w-4 h-4 text-[#58A6FF]"
                  aria-hidden="true"
                />
                <span>
                  ტელეფონის მანძილი საბურავიდან ({selectedTire ?? '—'}):
                </span>
                <span className="font-mono font-semibold text-[#E6EDF3] tabular-nums">
                  {probeDistanceCm} სმ
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#8B949E]">
                <span>
                  მოსალოდნელი RSSI:{' '}
                  <strong
                    className={
                      liveProbeRssi != null && liveProbeRssi >= rssiThreshold
                        ? 'text-[#3FB950]'
                        : 'text-[#C9D1D9]'
                    }
                  >
                    {liveProbeRssi != null ? `${liveProbeRssi} dBm` : '—'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => onProbeDistanceChange(8)}
                  className="text-[#58A6FF] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  მიახლოება (8 სმ)
                </button>
                <button
                  type="button"
                  onClick={() => onProbeDistanceChange(110)}
                  className="text-[#8B949E] hover:text-[#E6EDF3] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  დაშორება (110 სმ)
                </button>
              </div>
            </div>

            <input
              type="range"
              min={5}
              max={150}
              step={1}
              value={probeDistanceCm}
              onChange={(e) => onProbeDistanceChange(Number(e.target.value))}
              aria-label="ტელეფონის მანძილი საბურავის სენსორიდან სანტიმეტრებში"
              className="tpms-slider tpms-slider-blue w-full"
            />
            <div className="flex items-center justify-between text-[11px] font-mono text-[#8B949E]">
              <span>5 სმ (ძლიერი სიგნალი ~ -40 dBm)</span>
              <span>45 სმ (~ -59 dBm)</span>
              <span>150 სმ (შორი ~ -72 dBm)</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#C9D1D9]">
              <Bluetooth className="w-4 h-4 text-[#58A6FF]" aria-hidden="true" />
              <span>
                {webBluetoothSupported
                  ? 'ბრაუზერს აქვს Web Bluetooth მხარდაჭერა. სკანირებისას გაიხსნება BLE მოწყობილობის არჩევის ფანჯარა.'
                  : 'ამ ბრაუზერში ან iframe გარემოში Web Bluetooth შეზღუდულია — სრული დაბალი დონის RSSI სკანირებისთვის გამოიყენეთ Android APK ან BLE სიმულაცია.'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[#8B949E]">
              <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Android BLE: SCAN_MODE_LOW_LATENCY</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
