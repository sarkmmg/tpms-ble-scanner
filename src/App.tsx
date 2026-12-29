import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Radio,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import {
  TIRE_LABELS,
  type ActiveTab,
  type BlePacketLog,
  type PressureUnit,
  type RssiSample,
  type ScanSourceMode,
  type TirePosition,
  type TireSensorData,
} from './types/tpms';
import {
  AMBIENT_NOISE_BEACONS,
  computeRssiFromDistanceCm,
  encodeTpmsHex,
  estimateDistanceCmFromRssi,
  formatPressure,
  formatTimestamp,
  parseTpmsHex,
  VIRTUAL_VEHICLE_BEACONS,
} from './lib/tpmsProtocol';
import { tpmsStorage } from './lib/tpmsStorage';
import { downloadAndroidProjectZip } from './lib/androidProjectFiles';
import { VehicleSchematic } from './components/VehicleSchematic';
import { RssiTraceChart } from './components/RssiTraceChart';
import { PacketInspectorView } from './components/PacketInspectorView';
import { AndroidProjectView } from './components/AndroidProjectView';
import { OtaUpdaterView } from './components/OtaUpdaterView';
import { UpdateModal, type UpdateModalMode } from './components/UpdateModal';
import { PermissionsManager } from './components/PermissionsManager';
import {
  checkForOtaUpdate,
  downloadAndApplyOtaUpdate,
  getCurrentAppVersion,
  notifyOtaAppReady,
  type OtaApplyProgress,
  type OtaUpdateCheckResult,
} from './services/updater';
import {
  checkPermissions,
  hasSeenFirstLaunchPermissions,
  markFirstLaunchPermissionsSeen,
} from './services/permissions';

type NavigatorWithBluetooth = Navigator & {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices: boolean;
      optionalServices?: string[];
    }) => Promise<{
      id: string;
      name?: string;
    }>;
  };
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');
  const [tires, setTires] = useState<Partial<Record<TirePosition, TireSensorData>>>(
    () => tpmsStorage.loadAllTires()
  );
  const [selectedTire, setSelectedTire] = useState<TirePosition | null>('FL');
  const [isScanning, setIsScanning] = useState(false);
  const [rssiThreshold, setRssiThreshold] = useState(-55);
  const [statusText, setStatusText] = useState(
    'აირჩიე საბურავი და დააჭირე სკანირებას'
  );
  const [pressureUnit, setPressureUnit] = useState<PressureUnit>('PSI');
  const [scanSourceMode, setScanSourceMode] = useState<ScanSourceMode>('simulation');
  const [probeDistanceCm, setProbeDistanceCm] = useState(55);
  const [liveProbeRssi, setLiveProbeRssi] = useState<number | null>(null);
  const [rssiSamples, setRssiSamples] = useState<RssiSample[]>([]);
  const [packets, setPackets] = useState<BlePacketLog[]>([]);
  const [copiedMac, setCopiedMac] = useState(false);

  // პარამეტრების ქვე-განყოფილება („ნებართვები“ / „OTA განახლება“)
  const [settingsSubTab, setSettingsSubTab] = useState<'permissions' | 'ota'>('permissions');

  // პირველი გაშვების ნებართვების ფანჯრის მდგომარეობა
  const [showFirstLaunchPermissions, setShowFirstLaunchPermissions] = useState(false);

  // OTA განახლებისა და UpdateModal-ის მდგომარეობა
  const [currentAppVersion, setCurrentAppVersion] = useState(() => getCurrentAppVersion());
  const [lastOtaCheck, setLastOtaCheck] = useState<OtaUpdateCheckResult | null>(null);
  const [isCheckingOta, setIsCheckingOta] = useState(false);
  const [otaCheckError, setOtaCheckError] = useState<string | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [updateModalMode, setUpdateModalMode] = useState<UpdateModalMode>('available');
  const [isApplyingOta, setIsApplyingOta] = useState(false);
  const [otaProgress, setOtaProgress] = useState<OtaApplyProgress | null>(null);
  const [otaApplyError, setOtaApplyError] = useState<string | null>(null);

  // აპლიკაციის გაშვებისთანავე ვატყობინებთ Capgo-ს, რომ ბანდლი მზად არის
  // და პირველი გაშვებისას ვამოწმებთ ნებართვების რეალურ სტატუსს
  useEffect(() => {
    void notifyOtaAppReady().then(() => {
      setCurrentAppVersion(getCurrentAppVersion());
    });

    if (!hasSeenFirstLaunchPermissions()) {
      void checkPermissions().then((snapshot) => {
        const needsAnyPermission = snapshot.items.some(
          (item) => item.status !== 'granted'
        );
        if (needsAnyPermission) {
          setShowFirstLaunchPermissions(true);
        } else {
          markFirstLaunchPermissionsSeen();
        }
      });
    }
  }, []);

  const sampleSeqRef = useRef(0);
  const probeDistanceRef = useRef(probeDistanceCm);
  const rssiThresholdRef = useRef(rssiThreshold);
  const tiresRef = useRef(tires);
  const selectedTireRef = useRef(selectedTire);

  probeDistanceRef.current = probeDistanceCm;
  rssiThresholdRef.current = rssiThreshold;
  tiresRef.current = tires;
  selectedTireRef.current = selectedTire;

  const webBluetoothSupported =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as NavigatorWithBluetooth).bluetooth);

  const stopScan = useCallback(() => {
    setIsScanning(false);
  }, []);

  const handleCandidateSensor = useCallback(
    (candidate: TireSensorData) => {
      const target = selectedTireRef.current;
      const threshold = rssiThresholdRef.current;
      const now = Date.now();
      const passedRssi = candidate.rssi >= threshold;

      sampleSeqRef.current += 1;
      const sampleId = sampleSeqRef.current;

      setLiveProbeRssi(candidate.rssi);
      setRssiSamples((prev) => [
        ...prev.slice(-49),
        {
          id: sampleId,
          timestamp: now,
          rssi: candidate.rssi,
          threshold,
          macAddress: candidate.macAddress,
          passed: passedRssi,
        },
      ]);

      if (!passedRssi) {
        setPackets((prev) => [
          {
            id: `pkt-${sampleId}`,
            timestamp: now,
            macAddress: candidate.macAddress,
            name: candidate.name,
            rssi: candidate.rssi,
            threshold,
            passed: false,
            rejectReason: `RSSI < ${threshold} dBm`,
            rawHex: candidate.rawHex,
            pressurePsi: candidate.pressurePsi,
            temperatureC: candidate.temperatureC,
            batteryPct: candidate.batteryPct,
          },
          ...prev.slice(0, 79),
        ]);
        return;
      }

      if (!target) return;

      // Exact mirror of MainActivity.kt duplicate MAC check
      const existingEntry = (
        Object.entries(tiresRef.current) as Array<[TirePosition, TireSensorData]>
      ).find(
        ([pos, data]) => pos !== target && data.macAddress === candidate.macAddress
      );

      if (existingEntry) {
        setPackets((prev) => [
          {
            id: `pkt-${sampleId}`,
            timestamp: now,
            macAddress: candidate.macAddress,
            name: candidate.name,
            rssi: candidate.rssi,
            threshold,
            passed: false,
            rejectReason: `უკვე დაკავებულია (${existingEntry[0]})`,
            rawHex: candidate.rawHex,
            pressurePsi: candidate.pressurePsi,
            temperatureC: candidate.temperatureC,
            batteryPct: candidate.batteryPct,
          },
          ...prev.slice(0, 79),
        ]);
        return;
      }

      // Lock and persist sensor to selected tire
      tpmsStorage.saveTire(target, candidate);
      setTires((prev) => ({ ...prev, [target]: candidate }));
      setStatusText(`${TIRE_LABELS[target]} შენახულია (${candidate.rssi} dBm)`);
      setPackets((prev) => [
        {
          id: `pkt-${sampleId}`,
          timestamp: now,
          macAddress: candidate.macAddress,
          name: candidate.name,
          rssi: candidate.rssi,
          threshold,
          passed: true,
          assignedTo: target,
          rawHex: candidate.rawHex,
          pressurePsi: candidate.pressurePsi,
          temperatureC: candidate.temperatureC,
          batteryPct: candidate.batteryPct,
        },
        ...prev.slice(0, 79),
      ]);
      setIsScanning(false);
    },
    []
  );

  // BLE proximity simulation interval (low-latency ~450ms advertisement packets)
  useEffect(() => {
    if (!isScanning || scanSourceMode !== 'simulation') return;

    let tickCount = 0;
    const timer = window.setInterval(() => {
      const target = selectedTireRef.current;
      if (!target) return;
      tickCount += 1;

      // Every 4th frame, emit a distant ambient BLE device to demonstrate RSSI filtering
      if (tickCount % 4 === 0) {
        const noise =
          AMBIENT_NOISE_BEACONS[tickCount % AMBIENT_NOISE_BEACONS.length];
        const noiseRssi =
          noise.baseRssi + Math.round((Math.random() - 0.5) * 6);
        handleCandidateSensor({
          macAddress: noise.macAddress,
          name: noise.name,
          rssi: noiseRssi,
          rawHex: noise.rawHex,
          lastUpdated: Date.now(),
        });
        return;
      }

      const beacon = VIRTUAL_VEHICLE_BEACONS[target];
      const liveRssi = computeRssiFromDistanceCm(probeDistanceRef.current);
      const rawHex = encodeTpmsHex(
        beacon.macAddress,
        beacon.pressurePsi,
        beacon.temperatureC,
        beacon.batteryPct,
        beacon.pressurePsi < 29 ? 1 : 0
      );
      const decoded = parseTpmsHex(rawHex);

      handleCandidateSensor({
        macAddress: beacon.macAddress,
        name: beacon.name,
        rssi: liveRssi,
        rawHex,
        pressurePsi: decoded.pressurePsi,
        temperatureC: decoded.temperatureC,
        batteryPct: decoded.batteryPct,
        lastUpdated: Date.now(),
      });
    }, 450);

    return () => window.clearInterval(timer);
  }, [isScanning, scanSourceMode, handleCandidateSensor]);

  const startWebBluetoothScan = async () => {
    const bt = (navigator as NavigatorWithBluetooth).bluetooth;
    if (!bt) {
      setStatusText(
        'ბრაუზერში Web Bluetooth მიუწვდომელია — გადართე „BLE სიმულაცია“-ზე ან გამოიყენე Android APK'
      );
      return;
    }

    setIsScanning(true);
    setStatusText('ვეძებ BLE მოწყობილობას... აირჩიე TPMS სენსორი ფანჯარაში');

    try {
      const device = await bt.requestDevice({
        acceptAllDevices: true,
      });
      const fallbackMac = device.id
        .replace(/[^0-9A-Fa-f]/g, '')
        .toUpperCase()
        .padEnd(12, 'A')
        .slice(0, 12)
        .match(/.{1,2}/g)!
        .join(':');

      handleCandidateSensor({
        macAddress: fallbackMac,
        name: device.name || 'BLE სენსორი',
        rssi: Math.max(rssiThresholdRef.current, -49),
        rawHex: '— (Web Bluetooth არ გასცემს raw advertisement HEX-ს)',
        lastUpdated: Date.now(),
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotFoundError'
          ? 'მოწყობილობის არჩევა გაუქმდა'
          : 'Web Bluetooth დაბლოკილია ამ გარემოში — გამოიყენე BLE სიმულაცია ან Android APK';
      setStatusText(msg);
      setIsScanning(false);
    }
  };

  const handleToggleScan = () => {
    if (!selectedTire) return;
    if (isScanning) {
      stopScan();
      setStatusText(`სკანირება გაჩერებულია (${TIRE_LABELS[selectedTire]})`);
      return;
    }

    if (scanSourceMode === 'web-bluetooth') {
      void startWebBluetoothScan();
      return;
    }

    setIsScanning(true);
    setStatusText('ვეძებ სიგნალს... მიუახლოვე ტელეფონი საბურავს');
  };

  const handleSelectTire = (pos: TirePosition) => {
    if (isScanning) stopScan();
    setSelectedTire(pos);
    setStatusText(`არჩეულია: ${TIRE_LABELS[pos]}`);
  };

  const handleClearAll = () => {
    stopScan();
    tpmsStorage.clearAll();
    setTires({});
    setRssiSamples([]);
    setLiveProbeRssi(null);
    setStatusText('ყველა საბურავი გასუფთავდა');
  };

  const handleRemoveSingleTire = (pos: TirePosition) => {
    if (isScanning) stopScan();
    tpmsStorage.removeTire(pos);
    setTires((prev) => {
      const next = { ...prev };
      delete next[pos];
      return next;
    });
    setStatusText(`${TIRE_LABELS[pos]} წაიშალა`);
  };

  const handleAssignManualSensor = (pos: TirePosition, sensor: TireSensorData) => {
    tpmsStorage.saveTire(pos, sensor);
    setTires((prev) => ({ ...prev, [pos]: sensor }));
    setSelectedTire(pos);
    setStatusText(`${TIRE_LABELS[pos]} შენახულია HEX დეკოდერიდან`);
  };

  const handleCopyMac = async (mac: string) => {
    try {
      await navigator.clipboard.writeText(mac);
      setCopiedMac(true);
      setTimeout(() => setCopiedMac(false), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  // GitHub Releases-ზე OTA განახლების შემოწმება
  const handleCheckOta = async (owner: string, repo: string) => {
    setIsCheckingOta(true);
    setOtaCheckError(null);
    setOtaApplyError(null);
    setOtaProgress(null);

    try {
      const result = await checkForOtaUpdate({
        repoConfig: { owner, repo },
      });
      setLastOtaCheck(result);
      setCurrentAppVersion(result.currentVersion);
      if (result.hasUpdate) {
        setUpdateModalMode('available');
        setIsUpdateModalOpen(true);
      }
    } catch (err) {
      setOtaCheckError(
        err instanceof Error
          ? err.message
          : 'განახლების შემოწმება ვერ მოხერხდა.'
      );
    } finally {
      setIsCheckingOta(false);
    }
  };

  // dist.zip-ის ჩამოტვირთვა და გაშვება (შეცდომისას აპი არ ჩამოიშლება)
  const handleApplyOtaUpdate = async () => {
    const targetUpdate: Pick<
      OtaUpdateCheckResult,
      'distZipUrl' | 'latestVersion'
    > = {
      distZipUrl: lastOtaCheck?.distZipUrl ?? null,
      latestVersion: lastOtaCheck?.latestVersion ?? '1.1.0',
    };

    setIsApplyingOta(true);
    setOtaApplyError(null);
    setOtaProgress({
      stage: 'downloading',
      percent: 0,
      message: 'მზადდება dist.zip ჩამოსატვირთად...',
    });

    try {
      const res = await downloadAndApplyOtaUpdate(targetUpdate, (progress) => {
        setOtaProgress(progress);
      });
      setCurrentAppVersion(res.appliedVersion);
      setUpdateModalMode('whats-new');
    } catch (err) {
      setOtaApplyError(
        err instanceof Error
          ? err.message
          : 'განახლების ჩამოტვირთვისას დაფიქსირდა შეცდომა.'
      );
    } finally {
      setIsApplyingOta(false);
    }
  };

  const handleOpenUpdateModalPreview = (mode: UpdateModalMode) => {
    setOtaApplyError(null);
    setOtaProgress(null);
    setUpdateModalMode(mode);
    setIsUpdateModalOpen(true);
  };

  const handleCloseFirstLaunchPermissions = () => {
    markFirstLaunchPermissionsSeen();
    setShowFirstLaunchPermissions(false);
  };

  const selectedData = selectedTire ? tires[selectedTire] : undefined;

  return (
    <div className="min-h-screen bg-[#0D1117] text-[#E6EDF3] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#21262D] bg-[#0D1117]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-5 py-3.5">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className="text-base font-bold tracking-tight text-[#E6EDF3] whitespace-nowrap shrink-0 cursor-pointer"
          >
            TPMS BLE სკანერი
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="ძირითადი ნავიგაცია"
            className="flex items-center gap-6 text-sm font-medium overflow-x-auto"
          >
            {(
              [
                ['scanner', 'სკანერი'],
                ['packets', 'სიგნალების ლოგი'],
                ['settings', 'პარამეტრები'],
                ['android', 'Android კოდი'],
              ] as const
            ).map(([tabKey, label]) => {
              const active = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#58A6FF] text-[#E6EDF3]'
                      : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={downloadAndroidProjectZip}
              className="inline-flex items-center gap-2 rounded-lg bg-[#238636] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2EA043] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              ZIP ექსპორტი
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-5 py-6">
        {activeTab === 'scanner' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_410px] items-start">
            {/* Primary Focal Anchor: Vehicle Schematic & Tire Cards */}
            <VehicleSchematic
              tires={tires}
              selectedTire={selectedTire}
              isScanning={isScanning}
              pressureUnit={pressureUnit}
              scanSourceMode={scanSourceMode}
              probeDistanceCm={probeDistanceCm}
              liveProbeRssi={liveProbeRssi}
              rssiThreshold={rssiThreshold}
              onSelectTire={handleSelectTire}
              onProbeDistanceChange={setProbeDistanceCm}
              onScanSourceModeChange={(mode) => {
                if (isScanning) stopScan();
                setScanSourceMode(mode);
              }}
              webBluetoothSupported={webBluetoothSupported}
            />

            {/* Right Diagnostic Control & Inspector Column */}
            <aside className="space-y-4">
              {/* Scan Control & RSSI Filter Card (mirrors TpmsScreen.kt) */}
              <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#E6EDF3]">
                      სკანირების მართვა
                    </h2>
                    <p
                      className={`mt-1 text-xs ${
                        isScanning ? 'text-[#3FB950]' : 'text-[#8B949E]'
                      }`}
                    >
                      {statusText}
                    </p>
                  </div>

                  {/* Pressure unit selector */}
                  <div
                    role="group"
                    aria-label="წნევის ერთეული"
                    className="inline-flex items-center rounded-lg bg-[#0D1117] p-0.5 border border-[#21262D] shrink-0"
                  >
                    {(['PSI', 'BAR'] as PressureUnit[]).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => setPressureUnit(unit)}
                        className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                          pressureUnit === unit
                            ? 'bg-[#21262D] text-[#E6EDF3]'
                            : 'text-[#8B949E] hover:text-[#E6EDF3]'
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                </div>

                {/* RSSI Threshold Slider */}
                <div className="pt-3 border-t border-[#21262D] space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="rssi-threshold-slider"
                      className="text-xs font-medium text-[#C9D1D9]"
                    >
                      მიახლოების ზღვარი (RSSI)
                    </label>
                    <span className="font-mono text-sm font-bold text-[#3FB950] tabular-nums">
                      {rssiThreshold} dBm
                    </span>
                  </div>

                  <input
                    id="rssi-threshold-slider"
                    type="range"
                    min={-80}
                    max={-35}
                    step={1}
                    value={rssiThreshold}
                    onChange={(e) => setRssiThreshold(Number(e.target.value))}
                    className="tpms-slider w-full"
                  />

                  <div className="flex items-center justify-between text-[11px] text-[#8B949E]">
                    <span>-80 dBm (შორიდან)</span>
                    <span>{estimateDistanceCmFromRssi(rssiThreshold)}</span>
                    <span>-35 dBm (ძალიან ახლოს)</span>
                  </div>
                </div>

                {/* Primary Scan & Clear Actions */}
                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleToggleScan}
                    disabled={selectedTire === null}
                    className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isScanning
                        ? 'bg-[#DA3633] hover:bg-[#F85149]'
                        : 'bg-[#238636] hover:bg-[#2EA043]'
                    }`}
                  >
                    {isScanning ? (
                      <>
                        <Square className="w-4 h-4" aria-hidden="true" />
                        გაჩერება
                      </>
                    ) : (
                      <>
                        <Radio className="w-4 h-4" aria-hidden="true" />
                        სკანირება (მიადე)
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#30363D] px-3.5 py-2.5 text-xs font-medium text-[#E6EDF3] hover:border-[#484F58] hover:bg-[#21262D]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    გასუფთავება
                  </button>
                </div>
              </div>

              {/* Selected Tire Details Inspector (mirrors TpmsScreen.kt) */}
              {selectedTire && (
                <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-5">
                  <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#21262D]">
                    <div>
                      <h2 className="text-sm font-bold text-[#58A6FF]">
                        {TIRE_LABELS[selectedTire]} ({selectedTire})
                      </h2>
                      <p className="mt-0.5 text-xs text-[#8B949E]">
                        {selectedData
                          ? `განახლდა: ${formatTimestamp(selectedData.lastUpdated)}`
                          : 'სენსორი არ არის დაწყვილებული'}
                      </p>
                    </div>
                    {selectedData && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSingleTire(selectedTire)}
                        className="inline-flex items-center gap-1 text-xs text-[#8B949E] hover:text-[#F85149] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        წაშლა
                      </button>
                    )}
                  </div>

                  {selectedData ? (
                    <div className="mt-3.5 space-y-2.5 text-xs">
                      <div className="grid grid-cols-3 gap-3 pb-3 border-b border-[#21262D]">
                        <div>
                          <span className="block text-[11px] text-[#8B949E]">
                            წნევა
                          </span>
                          <span className="font-mono text-base font-bold text-[#E6EDF3] tabular-nums">
                            {formatPressure(selectedData.pressurePsi, pressureUnit)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[#8B949E]">
                            ტემპერატურა
                          </span>
                          <span className="font-mono text-base font-bold text-[#E6EDF3] tabular-nums">
                            {selectedData.temperatureC != null
                              ? `${selectedData.temperatureC} °C`
                              : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[#8B949E]">
                            RSSI
                          </span>
                          <span className="font-mono text-base font-bold text-[#3FB950] tabular-nums">
                            {selectedData.rssi} dBm
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8B949E]">MAC:</span>
                        <div className="inline-flex items-center gap-2 font-mono text-[#E6EDF3]">
                          <span>{selectedData.macAddress}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyMac(selectedData.macAddress)}
                            aria-label="MAC მისამართის კოპირება"
                            className="text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                          >
                            {copiedMac ? (
                              <Check className="w-3.5 h-3.5 text-[#3FB950]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8B949E]">სენსორი:</span>
                        <span className="font-mono text-[#C9D1D9]">
                          {selectedData.name}
                        </span>
                      </div>

                      <div className="pt-1">
                        <span className="block text-[#8B949E] mb-1">
                          Manufacturer HEX:
                        </span>
                        <code className="block rounded-lg border border-[#21262D] bg-[#0D1117] px-3 py-2 font-mono text-[11px] text-[#8B949E] break-all">
                          {selectedData.rawHex}
                        </code>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 text-xs leading-relaxed text-[#8B949E]">
                      ჯერ არ არის შენახული. დააჭირე „სკანირება (მიადე)“-ს და
                      მიუახლოვე ტელეფონი საბურავს ({rssiThreshold} dBm ზღვარზე
                      მაღალი სიგნალი ავტომატურად ჩაიწერება).
                    </p>
                  )}
                </div>
              )}

              {/* Live RSSI Signal Trace */}
              <RssiTraceChart
                samples={rssiSamples}
                rssiThreshold={rssiThreshold}
                isScanning={isScanning}
              />
            </aside>
          </div>
        )}

        {activeTab === 'packets' && (
          <PacketInspectorView
            packets={packets}
            pressureUnit={pressureUnit}
            onClearPackets={() => setPackets([])}
            onAssignManualSensor={handleAssignManualSensor}
          />
        )}

        {activeTab === 'settings' && (
          <div className="space-y-5">
            {/* პარამეტრების ქვე-მენიუ: ნებართვები / OTA განახლება */}
            <div
              role="tablist"
              aria-label="პარამეტრების განყოფილებები"
              className="inline-flex items-center gap-1 rounded-lg border border-[#21262D] bg-[#161B22] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={settingsSubTab === 'permissions'}
                onClick={() => setSettingsSubTab('permissions')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  settingsSubTab === 'permissions'
                    ? 'bg-[#21262D] text-[#E6EDF3]'
                    : 'text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                ნებართვები
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={settingsSubTab === 'ota'}
                onClick={() => setSettingsSubTab('ota')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  settingsSubTab === 'ota'
                    ? 'bg-[#21262D] text-[#E6EDF3]'
                    : 'text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                OTA განახლება
              </button>
            </div>

            {settingsSubTab === 'permissions' ? (
              <PermissionsManager variant="settings" />
            ) : (
              <OtaUpdaterView
                currentVersion={currentAppVersion}
                lastCheck={lastOtaCheck}
                isChecking={isCheckingOta}
                checkError={otaCheckError}
                onRunCheck={(owner, repo) => void handleCheckOta(owner, repo)}
                onOpenModalPreview={handleOpenUpdateModalPreview}
                onVersionReset={() => setCurrentAppVersion(getCurrentAppVersion())}
              />
            )}
          </div>
        )}

        {activeTab === 'android' && <AndroidProjectView />}
      </main>

      {/* პირველი გაშვების ერთიანი ნებართვების მოდალი */}
      {showFirstLaunchPermissions && (
        <PermissionsManager
          variant="first-launch"
          onClose={handleCloseFirstLaunchPermissions}
        />
      )}

      {/* OTA განახლებისა და „რა განახლდა“ მოდალი */}
      <UpdateModal
        isOpen={isUpdateModalOpen}
        mode={updateModalMode}
        currentVersion={lastOtaCheck?.currentVersion ?? currentAppVersion}
        latestVersion={lastOtaCheck?.latestVersion ?? '1.1.0'}
        rawChangelog={
          lastOtaCheck?.changelog ??
          'გაუმჯობესდა BLE TPMS სენსორების სიგნალის ფილტრაცია\nდაემატა Android 12–15 ნებართვების ერთიანი მენეჯერი\nდაემატა APK განახლების შემდეგ ავტომატური გახსნა'
        }
        distZipSize={lastOtaCheck?.distZipSize ?? 1482000}
        isUpdating={isApplyingOta}
        progress={otaProgress}
        errorMessage={otaApplyError}
        onUpdate={() => void handleApplyOtaUpdate()}
        onRetry={() => void handleApplyOtaUpdate()}
        onClose={() => {
          if (!isApplyingOta) {
            setIsUpdateModalOpen(false);
          }
        }}
      />
    </div>
  );
}
