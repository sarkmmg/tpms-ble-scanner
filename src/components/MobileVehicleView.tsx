/**
 * კომპაქტური მობილური 2D მანქანის სქემა და 4 საბურავის ბარათი (2x2 ბადე).
 * - Long Press (~600ms + ვიბრაცია): იწყებს ახლო-მანძილის დაწყვილების სკანირებას.
 * - ერთხელ შეხება (Tap) ან S Pen Hover (pointerenter): სკანირების გარეშე ხსნის
 *   შენახული სენსორის ინფორმაციას.
 * - ბარათზე ყოველთვის ჩანს რეალური წნევა (მაგ. 32.5 PSI) ან „—“ (არასდროს „127 ...“).
 * - ფერადი სტატუსები: წითელი (#F85149) ხარვეზზე/დაბალ წნევაზე/ბატარეაზე,
 *   მწვანე (#3FB950) მხოლოდ რეალური ნორმალური წნევისას, ნეიტრალური უცნობ მონაცემზე.
 */

import { useEffect, useRef } from 'react';
import {
  type TirePosition,
  type TireSensorData,
  type TpmsSettings,
} from '../types/tpms';
import { formatPressure } from '../lib/tpmsProtocol';
import { evaluateTireHealth } from '../lib/tpmsStorage';
import {
  formatBleRssi,
  formatRawHexSpaced,
  isValidBleRssi,
  triggerHapticFeedback,
} from '../services/bleScanner';

const LONG_PRESS_MS = 600;
const MOVE_CANCEL_PX = 14;

interface MobileVehicleViewProps {
  tires: Partial<Record<TirePosition, TireSensorData>>;
  selectedTire: TirePosition;
  pairingTire: TirePosition | null;
  justPairedTire: TirePosition | null;
  settings: TpmsSettings;
  onInspectTire: (pos: TirePosition) => void;
  onLongPressPair: (pos: TirePosition) => void;
}

interface CompactTireCardProps {
  position: TirePosition;
  data?: TireSensorData;
  isSelected: boolean;
  isPairing: boolean;
  isJustPaired: boolean;
  settings: TpmsSettings;
  onInspect: () => void;
  onLongPress: () => void;
}

function CompactTireCard({
  position,
  data,
  isSelected,
  isPairing,
  isJustPaired,
  settings,
  onInspect,
  onLongPress,
}: CompactTireCardProps) {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  // S Pen კალმის ახლოს მიტანა (Air Hover) ან მაუსის hover — მხოლოდ ინფორმაციის გახსნა
  const handlePointerEnter = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'pen' || e.pointerType === 'mouse') {
      onInspect();
    }
  };

  // თითით ან S Pen-ით დაჭერა — 600ms-ზე მეტხანს დაყოვნებით იწყება დაწყვილება
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    didLongPressRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };

    clearTimer();
    timerRef.current = window.setTimeout(() => {
      didLongPressRef.current = true;
      timerRef.current = null;
      triggerHapticFeedback();
      onLongPress();
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!startPosRef.current || timerRef.current === null) return;
    const dx = Math.abs(e.clientX - startPosRef.current.x);
    const dy = Math.abs(e.clientY - startPosRef.current.y);
    if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
      clearTimer();
    }
  };

  const handlePointerUp = () => {
    clearTimer();
    if (!didLongPressRef.current) {
      onInspect();
    }
    didLongPressRef.current = false;
  };

  const handlePointerCancelOrLeave = () => {
    clearTimer();
  };

  const health = data ? evaluateTireHealth(data, settings) : null;
  const hasAlert = health?.overall === 'alert';
  const isHealthyOk = health?.overall === 'ok';

  let cardStyle = 'border-[#30363D] bg-[#161B22]';
  if (isPairing) {
    cardStyle = 'border-[#3FB950] bg-[#12261E]';
  } else if (isJustPaired && isHealthyOk) {
    cardStyle = 'border-[#3FB950] bg-[#132A1F]';
  } else if (hasAlert) {
    cardStyle = isSelected
      ? 'border-[#F85149] bg-[#241316] ring-1 ring-[#F85149]/50'
      : 'border-[#F85149] bg-[#1D1215]';
  } else if (isHealthyOk) {
    cardStyle = isSelected
      ? 'border-[#3FB950] bg-[#13221B] ring-1 ring-[#3FB950]/40'
      : 'border-[#238636] bg-[#161B22]';
  } else if (isSelected) {
    cardStyle = 'border-[#8B949E] bg-[#1C2128]';
  }

  const macTail = data ? data.macAddress.slice(-8) : null;
  const spacedRawHex = data ? formatRawHexSpaced(data.rawHex) : null;

  // თუ წნევა ამოიცნო — აჩვენებს წნევას; თუ ვერ ამოიცნო და RAW HEX არსებობს — აჩვენებს RAW HEX-ს
  const primaryMetric =
    data?.pressurePsi != null
      ? formatPressure(data.pressurePsi, settings.pressureUnit)
      : spacedRawHex ?? '—';

  const isShowingRawHexOnCard =
    data != null && data.pressurePsi == null && spacedRawHex !== null;

  const primaryColorClass =
    health?.pressureState === 'alert'
      ? 'text-[#F85149]'
      : health?.pressureState === 'ok'
        ? 'text-[#3FB950]'
        : isShowingRawHexOnCard
          ? 'text-[#58A6FF]'
          : 'text-[#8B949E]';

  // ზედა მარჯვენა მაჩვენებელი: დამჯდარი ბატარეა (წითელი) ან მხოლოდ ვალიდური RSSI (არასდროს 127 dBm)
  const topRightMetric =
    !isPairing && data && health
      ? health.isLowBattery && data.batteryPct != null
        ? { text: `${data.batteryPct}%`, color: 'text-[#F85149]' }
        : isValidBleRssi(data.rssi)
          ? {
              text: formatBleRssi(data.rssi),
              color:
                health.signalState === 'alert'
                  ? 'text-[#F85149]'
                  : health.overall === 'ok'
                    ? 'text-[#3FB950]'
                    : 'text-[#8B949E]',
            }
          : { text: '—', color: 'text-[#8B949E]' }
      : null;

  return (
    <button
      type="button"
      onPointerEnter={handlePointerEnter}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancelOrLeave}
      onPointerLeave={handlePointerCancelOrLeave}
      onContextMenu={(e) => e.preventDefault()}
      aria-pressed={isSelected}
      className={`relative flex h-[96px] w-full min-w-0 select-none touch-manipulation flex-col justify-between rounded-2xl border-2 px-3 py-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#58A6FF] cursor-pointer ${cardStyle}`}
    >
      {/* ზედა ზოლი: ნეიტრალური პოზიცია და სტატუსის ფერადი მაჩვენებელი */}
      <div className="flex items-center justify-between gap-1 min-w-0">
        <span className="font-mono text-sm font-bold tracking-tight text-[#E6EDF3]">
          {position}
        </span>
        {topRightMetric && (
          <span
            className={`font-mono text-[11px] font-medium tabular-nums truncate ${topRightMetric.color}`}
          >
            {topRightMetric.text}
          </span>
        )}
      </div>

      {/* შუა და ქვედა ნაწილი: პულსირებადი ძიება ან რეალური წნევა / ნეიტრალური MAC */}
      {isPairing ? (
        <div className="my-auto flex flex-col gap-0.5 min-w-0">
          <span className="animate-pulse text-xs font-semibold text-[#3FB950] truncate">
            ვეძებ (მიადე)...
          </span>
          <span className="font-mono text-[10px] text-[#8B949E] truncate">
            2–5 სმ
          </span>
        </div>
      ) : data ? (
        <div className="space-y-0.5 min-w-0">
          <div
            className={`font-mono font-bold leading-tight tabular-nums truncate ${
              isShowingRawHexOnCard ? 'text-[11px]' : 'text-base'
            } ${primaryColorClass}`}
          >
            {primaryMetric}
          </div>
          <div className="font-mono text-[11px] text-[#8B949E] truncate">
            {macTail}
          </div>
        </div>
      ) : (
        <div className="my-auto font-mono text-lg text-[#484F58]">—</div>
      )}
    </button>
  );
}

export function MobileVehicleView({
  tires,
  selectedTire,
  pairingTire,
  justPairedTire,
  settings,
  onInspectTire,
  onLongPressPair,
}: MobileVehicleViewProps) {
  const wheelCenters: Record<TirePosition, { cx: number; cy: number }> = {
    FL: { cx: 14, cy: 62 },
    FR: { cx: 106, cy: 62 },
    RL: { cx: 14, cy: 178 },
    RR: { cx: 106, cy: 178 },
  };

  const activePulseWheel = pairingTire ? wheelCenters[pairingTire] : null;

  return (
    <section
      aria-label="ავტომობილის საბურავების სქემა"
      className="w-full py-2"
    >
      {/* სიმეტრიული განლაგება: მარცხენა ბარათები | ცენტრალური 2D მანქანა | მარჯვენა ბარათები */}
      <div className="grid w-full grid-cols-[minmax(0,1fr)_92px_minmax(0,1fr)] items-center gap-2.5">
        {/* მარცხენა სვეტი: FL ზემოთ, RL ქვემოთ */}
        <div className="flex flex-col justify-between gap-5 min-w-0">
          <CompactTireCard
            position="FL"
            data={tires.FL}
            isSelected={selectedTire === 'FL'}
            isPairing={pairingTire === 'FL'}
            isJustPaired={justPairedTire === 'FL'}
            settings={settings}
            onInspect={() => onInspectTire('FL')}
            onLongPress={() => onLongPressPair('FL')}
          />
          <CompactTireCard
            position="RL"
            data={tires.RL}
            isSelected={selectedTire === 'RL'}
            isPairing={pairingTire === 'RL'}
            isJustPaired={justPairedTire === 'RL'}
            settings={settings}
            onInspect={() => onInspectTire('RL')}
            onLongPress={() => onLongPressPair('RL')}
          />
        </div>

        {/* ცენტრალური სიმეტრიული 2D მანქანა */}
        <div className="flex items-center justify-center">
          <svg
            viewBox="0 0 120 240"
            className="h-[224px] w-[92px] select-none"
            role="img"
            aria-label="ავტომობილის 2D სქემა"
          >
            {/* ღერძების ხაზები */}
            <line
              x1="14"
              y1="62"
              x2="106"
              y2="62"
              stroke="#21262D"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
            <line
              x1="14"
              y1="178"
              x2="106"
              y2="178"
              stroke="#21262D"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />

            {/* პულსირებადი რადარის რგოლი დაწყვილებისას */}
            {activePulseWheel && (
              <circle
                cx={activePulseWheel.cx}
                cy={activePulseWheel.cy}
                r="14"
                fill="none"
                stroke="#3FB950"
                strokeWidth="1.8"
                opacity="0.8"
              >
                <animate
                  attributeName="r"
                  values="10;28"
                  dur="1.2s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  values="0.85;0"
                  dur="1.2s"
                  repeatCount="indefinite"
                />
              </circle>
            )}

            {/* 4 ბორბალი: მწვანე მხოლოდ ნორმალურ წნევაზე, წითელი ხარვეზზე, ნეიტრალური უცნობზე */}
            {(['FL', 'FR', 'RL', 'RR'] as TirePosition[]).map((pos) => {
              const { cx, cy } = wheelCenters[pos];
              const tireData = tires[pos];
              const health = tireData
                ? evaluateTireHealth(tireData, settings)
                : null;
              const isPair = pairingTire === pos;
              const isSel = selectedTire === pos;
              const isAlert = health?.overall === 'alert';
              const isOk = health?.overall === 'ok';

              const stroke = isPair
                ? '#3FB950'
                : isAlert
                  ? '#F85149'
                  : isOk
                    ? '#3FB950'
                    : tireData || isSel
                      ? '#8B949E'
                      : '#30363D';
              const fill = isPair
                ? '#12261E'
                : isAlert
                  ? '#2B1416'
                  : isOk
                    ? '#112218'
                    : '#0D1117';

              return (
                <rect
                  key={pos}
                  x={cx - 8}
                  y={cy - 18}
                  width="16"
                  height="36"
                  rx="4.5"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSel || isPair || isAlert ? '2' : '1.4'}
                />
              );
            })}

            {/* გვერდითი სარკეები */}
            <path
              d="M 22 76 L 12 80 L 14 87 L 23 84 Z"
              fill="#161B22"
              stroke="#30363D"
              strokeWidth="1.2"
            />
            <path
              d="M 98 76 L 108 80 L 106 87 L 97 84 Z"
              fill="#161B22"
              stroke="#30363D"
              strokeWidth="1.2"
            />

            {/* ძარის კონტური */}
            <rect
              x="22"
              y="18"
              width="76"
              height="204"
              rx="26"
              fill="#161B22"
              stroke="#30363D"
              strokeWidth="2"
            />

            {/* წინა ფარები */}
            <path
              d="M 32 27 Q 40 22 48 26"
              fill="none"
              stroke="#58A6FF"
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d="M 72 26 Q 80 22 88 27"
              fill="none"
              stroke="#58A6FF"
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.7"
            />

            {/* წინა საქარე მინა */}
            <path
              d="M 32 70 Q 60 60 88 70 L 84 104 Q 60 98 36 104 Z"
              fill="#21262D"
              stroke="#30363D"
              strokeWidth="1.2"
            />

            {/* სახურავი */}
            <rect
              x="36"
              y="110"
              width="48"
              height="48"
              rx="10"
              fill="#131820"
              stroke="#21262D"
              strokeWidth="1"
            />

            {/* უკანა მინა */}
            <path
              d="M 37 164 Q 60 169 83 164 L 86 190 Q 60 197 34 190 Z"
              fill="#21262D"
              stroke="#30363D"
              strokeWidth="1.2"
            />
          </svg>
        </div>

        {/* მარჯვენა სვეტი: FR ზემოთ, RR ქვემოთ */}
        <div className="flex flex-col justify-between gap-5 min-w-0">
          <CompactTireCard
            position="FR"
            data={tires.FR}
            isSelected={selectedTire === 'FR'}
            isPairing={pairingTire === 'FR'}
            isJustPaired={justPairedTire === 'FR'}
            settings={settings}
            onInspect={() => onInspectTire('FR')}
            onLongPress={() => onLongPressPair('FR')}
          />
          <CompactTireCard
            position="RR"
            data={tires.RR}
            isSelected={selectedTire === 'RR'}
            isPairing={pairingTire === 'RR'}
            isJustPaired={justPairedTire === 'RR'}
            settings={settings}
            onInspect={() => onInspectTire('RR')}
            onLongPress={() => onLongPressPair('RR')}
          />
        </div>
      </div>
    </section>
  );
}
