package com.example.tpmsscanner;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelUuid;
import android.util.SparseArray;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * რეალური Android BLE TPMS სკანერის Capacitor 9 პლაგინი ორმაგი RSSI დიაპაზონით:
 * 1) დაწყვილების რეჟიმი: მკაცრი ახლო ზღვარი (-45..-40 dBm, საწყისი -42 dBm, ~2-5 სმ)
 *    + მკაცრი ვალიდაცია (rssi <= -15 && rssi >= threshold; 127/0/დადებითი/სუსტი 100%-ით იბლოკება)
 *    + TPMS მოწყობილობის ფილტრი (Manufacturer Data, Service UUID 0xFBB0/0x180F/0x181A ან TPMS სახელი).
 * 2) მონიტორინგის რეჟიმი: უკვე შენახული MAC მისამართებისთვის (-95 dBm) 127 dBm-ის დაბლოკვით.
 */
@CapacitorPlugin(
    name = "TpmsBle",
    permissions = {
        @Permission(
            alias = "ble12",
            strings = {
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT
            }
        ),
        @Permission(
            alias = "bleLegacy",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        )
    }
)
public class TpmsBlePlugin extends Plugin {

    private static final int PAIRING_RSSI_MIN = -45;
    private static final int PAIRING_RSSI_MAX = -40;
    private static final int DEFAULT_PAIRING_RSSI = -42;
    private static final int DEFAULT_MONITORING_RSSI = -95;
    /** Android BLE-ში 127 (0x7F) ნიშნავს "RSSI unavailable"; -15 dBm-ზე მაღალი სიგნალები არავალიდურია */
    private static final int MAX_VALID_RSSI = -15;
    private static final int RSSI_UNAVAILABLE = 127;
    private static final String PREFS_NAME = "tpms_scanner_persistent_prefs";

    private static final Set<String> TPMS_SERVICE_UUIDS = new HashSet<>(
        Arrays.asList("FBB0", "180F", "181A")
    );

    /** მობილურების, საათებისა და ყურსასმენების მწარმოებლის ID-ები (Apple, Microsoft, Samsung, Google) */
    private static final Set<Integer> CONSUMER_ELECTRONICS_COMPANY_IDS = new HashSet<>(
        Arrays.asList(0x004C, 0x0006, 0x0075, 0x00E0)
    );

    private static final Pattern TPMS_NAME_PATTERN = Pattern.compile(
        "(?i)(tpms|tire|sensor|ble-tpms)|(?i)(?:^|[^a-z0-9])(br|tj)(?:[0-9_\\-]|$)"
    );

    private final Object pairingLock = new Object();
    private volatile boolean isPairingActive = false;
    private volatile int pairingRssiThreshold = DEFAULT_PAIRING_RSSI;
    private final Set<String> excludedPairingMacs = new HashSet<>();

    private volatile boolean isMonitoringActive = false;
    private volatile int monitoringRssiThreshold = DEFAULT_MONITORING_RSSI;
    private final Set<String> knownMonitoringMacs = new HashSet<>();

    private BluetoothLeScanner getBleScanner() {
        BluetoothManager manager =
            (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        if (manager == null) return null;
        BluetoothAdapter adapter = manager.getAdapter();
        if (adapter == null || !adapter.isEnabled()) return null;
        return adapter.getBluetoothLeScanner();
    }

    private boolean hasBlePermissions() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ctx.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN)
                == PackageManager.PERMISSION_GRANTED
                && ctx.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
        }
        return ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * მკაცრი RSSI შემოწმება: ბლოკავს 127-ს, 0-ს, დადებით რიცხვებს და ზღვარზე სუსტ სიგნალებს.
     */
    private boolean isValidRssiInRange(int rssi, int minThreshold) {
        if (rssi == RSSI_UNAVAILABLE || rssi > MAX_VALID_RSSI) {
            return false;
        }
        return rssi >= minThreshold;
    }

    private String normalizeUuid16(ParcelUuid parcelUuid) {
        if (parcelUuid == null || parcelUuid.getUuid() == null) return "";
        String full = parcelUuid.getUuid().toString().toUpperCase(Locale.US);
        // სტანდარტული 16-ბიტიანი Bluetooth Base UUID: 0000XXXX-0000-1000-8000-00805F9B34FB
        if (full.length() >= 8 && full.startsWith("0000")) {
            return full.substring(4, 8);
        }
        return full;
    }

    private boolean hasTpmsServiceUuid(ScanRecord record) {
        if (record == null) return false;
        List<ParcelUuid> uuids = record.getServiceUuids();
        if (uuids == null || uuids.isEmpty()) return false;
        for (ParcelUuid pu : uuids) {
            String shortUuid = normalizeUuid16(pu);
            if (TPMS_SERVICE_UUIDS.contains(shortUuid)) {
                return true;
            }
        }
        return false;
    }

    private boolean hasTpmsDeviceName(ScanResult result) {
        ScanRecord record = result.getScanRecord();
        String recordName = record != null ? record.getDeviceName() : null;
        if (recordName != null && TPMS_NAME_PATTERN.matcher(recordName).find()) {
            return true;
        }
        @SuppressLint("MissingPermission")
        String deviceName = result.getDevice() != null ? result.getDevice().getName() : null;
        return deviceName != null && TPMS_NAME_PATTERN.matcher(deviceName).find();
    }

    private boolean hasTpmsManufacturerData(ScanRecord record) {
        if (record == null) return false;
        SparseArray<byte[]> data = record.getManufacturerSpecificData();
        if (data == null || data.size() == 0) return false;

        boolean hasValidNonConsumerData = false;
        for (int i = 0; i < data.size(); i++) {
            int companyId = data.keyAt(i);
            byte[] bytes = data.valueAt(i);
            if (bytes != null && bytes.length > 0) {
                if (!CONSUMER_ELECTRONICS_COMPANY_IDS.contains(companyId)) {
                    hasValidNonConsumerData = true;
                }
            }
        }
        return hasValidNonConsumerData;
    }

    /**
     * TPMS მოწყობილობის ფილტრი დაწყვილებისთვის:
     * ატარებს მხოლოდ იმ BLE პაკეტებს, რომლებსაც აქვთ Manufacturer Specific Data (არასამომხმარებლო ტექნიკის),
     * ან Service UUID 0xFBB0 / 0x180F / 0x181A, ან სახელი შეიცავს TPMS / Tire / Sensor / BLE-TPMS / BR / TJ.
     */
    private boolean isTpmsCandidate(ScanResult result) {
        ScanRecord record = result.getScanRecord();
        return hasTpmsManufacturerData(record)
            || hasTpmsServiceUuid(record)
            || hasTpmsDeviceName(result);
    }

    private final ScanCallback pairingCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (!isPairingActive || result == null) return;

            int rssi = result.getRssi();
            // 1) მკაცრი RSSI ვალიდაცია: rssi <= -15 && rssi >= pairingRssiThreshold (-45..-40 dBm)
            if (!isValidRssiInRange(rssi, pairingRssiThreshold)) return;

            BluetoothDevice device = result.getDevice();
            if (device == null || device.getAddress() == null) return;
            String mac = device.getAddress().toUpperCase(Locale.US);

            synchronized (excludedPairingMacs) {
                if (excludedPairingMacs.contains(mac)) return;
            }

            // 2) TPMS მოწყობილობის ფილტრი (უცხო ტელეფონები/საათები/ცარიელი რეკლამები იბლოკება)
            if (!isTpmsCandidate(result)) return;

            // 3) სინქრონიზებული გაჩერება — ერთზე მეტი სიგნალი ერთდროულად ვერ გაძვრება
            synchronized (pairingLock) {
                if (!isPairingActive) return;
                stopPairingInternal();
            }

            JSObject payload = buildSensorPayload(result, mac, rssi);
            notifyListeners("pairingFound", payload);
        }

        @Override
        public void onScanFailed(int errorCode) {
            synchronized (pairingLock) {
                isPairingActive = false;
            }
            JSObject err = new JSObject();
            err.put("code", errorCode);
            err.put("message", "BLE სკანირების შეცდომა (კოდი " + errorCode + ")");
            notifyListeners("scanError", err);
        }
    };

    private final ScanCallback monitoringCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (!isMonitoringActive || result == null) return;

            int rssi = result.getRssi();
            // მონიტორინგშიც იბლოკება 127 dBm, 0 და დადებითი მნიშვნელობები
            if (!isValidRssiInRange(rssi, monitoringRssiThreshold)) return;

            BluetoothDevice device = result.getDevice();
            if (device == null || device.getAddress() == null) return;
            String mac = device.getAddress().toUpperCase(Locale.US);

            synchronized (knownMonitoringMacs) {
                if (!knownMonitoringMacs.contains(mac)) return;
            }

            JSObject payload = buildSensorPayload(result, mac, rssi);
            notifyListeners("sensorUpdate", payload);
        }
    };

    @PluginMethod
    public void requestBlePermissions(PluginCall call) {
        if (hasBlePermissions()) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        String alias = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? "ble12" : "bleLegacy";
        requestPermissionForAlias(alias, call, "onBlePermissionResult");
    }

    @PermissionCallback
    private void onBlePermissionResult(PluginCall call) {
        JSObject res = new JSObject();
        res.put("granted", hasBlePermissions());
        call.resolve(res);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startPairingScan(PluginCall call) {
        if (!hasBlePermissions()) {
            call.reject("BLE ნებართვა არ არის ჩართული");
            return;
        }

        BluetoothLeScanner scanner = getBleScanner();
        if (scanner == null) {
            call.reject("ჩართეთ Bluetooth");
            return;
        }

        int threshold = call.getInt("rssiThreshold", DEFAULT_PAIRING_RSSI);
        pairingRssiThreshold = Math.max(PAIRING_RSSI_MIN, Math.min(PAIRING_RSSI_MAX, threshold));

        synchronized (excludedPairingMacs) {
            excludedPairingMacs.clear();
            JSArray arr = call.getArray("excludedMacs");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    String mac = arr.optString(i, "");
                    if (!mac.isEmpty()) {
                        excludedPairingMacs.add(mac.toUpperCase(Locale.US));
                    }
                }
            }
        }

        synchronized (pairingLock) {
            stopPairingInternal();
            stopMonitoringInternal();

            ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build();

            try {
                isPairingActive = true;
                scanner.startScan(null, settings, pairingCallback);
                call.resolve();
            } catch (Exception e) {
                isPairingActive = false;
                call.reject("სკანირების გაშვება ვერ მოხერხდა");
            }
        }
    }

    @PluginMethod
    public void stopPairingScan(PluginCall call) {
        synchronized (pairingLock) {
            stopPairingInternal();
        }
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startMonitoringScan(PluginCall call) {
        if (!hasBlePermissions() || isPairingActive) {
            call.resolve();
            return;
        }

        BluetoothLeScanner scanner = getBleScanner();
        if (scanner == null) {
            call.resolve();
            return;
        }

        int requestedMinRssi = call.getInt("minRssi", DEFAULT_MONITORING_RSSI);
        monitoringRssiThreshold = Math.max(-100, Math.min(-70, requestedMinRssi));

        synchronized (knownMonitoringMacs) {
            knownMonitoringMacs.clear();
            JSArray arr = call.getArray("knownMacs");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    String mac = arr.optString(i, "");
                    if (!mac.isEmpty()) {
                        knownMonitoringMacs.add(mac.toUpperCase(Locale.US));
                    }
                }
            }
            if (knownMonitoringMacs.isEmpty()) {
                stopMonitoringInternal();
                call.resolve();
                return;
            }
        }

        stopMonitoringInternal();

        ScanSettings settings = new ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_BALANCED)
            .build();

        try {
            isMonitoringActive = true;
            scanner.startScan(null, settings, monitoringCallback);
        } catch (Exception ignored) {
            isMonitoringActive = false;
        }
        call.resolve();
    }

    @PluginMethod
    public void stopMonitoringScan(PluginCall call) {
        stopMonitoringInternal();
        call.resolve();
    }

    @PluginMethod
    public void savePreference(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || key.isEmpty()) {
            call.reject("გასაღები აუცილებელია");
            return;
        }
        SharedPreferences prefs =
            getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(key, value != null ? value : "").commit();
        call.resolve();
    }

    @PluginMethod
    public void getPreference(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("გასაღები აუცილებელია");
            return;
        }
        SharedPreferences prefs =
            getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSObject res = new JSObject();
        res.put("value", prefs.getString(key, null));
        call.resolve(res);
    }

    @PluginMethod
    public void removePreference(PluginCall call) {
        String key = call.getString("key");
        if (key != null && !key.isEmpty()) {
            SharedPreferences prefs =
                getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().remove(key).commit();
        }
        call.resolve();
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
            call.reject("არასწორი ბმული");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("ბმულის გახსნა ვერ მოხერხდა");
        }
    }

    @SuppressLint("MissingPermission")
    private void stopPairingInternal() {
        if (!isPairingActive) return;
        isPairingActive = false;
        try {
            BluetoothLeScanner scanner = getBleScanner();
            if (scanner != null) {
                scanner.stopScan(pairingCallback);
            }
        } catch (Exception ignored) {
        }
    }

    @SuppressLint("MissingPermission")
    private void stopMonitoringInternal() {
        if (!isMonitoringActive) return;
        isMonitoringActive = false;
        try {
            BluetoothLeScanner scanner = getBleScanner();
            if (scanner != null) {
                scanner.stopScan(monitoringCallback);
            }
        } catch (Exception ignored) {
        }
    }

    @SuppressLint("MissingPermission")
    private JSObject buildSensorPayload(ScanResult result, String mac, int rssi) {
        ScanRecord record = result.getScanRecord();
        String name = record != null && record.getDeviceName() != null
            ? record.getDeviceName()
            : (result.getDevice().getName() != null ? result.getDevice().getName() : "");
        String rawHex = extractManufacturerHex(record != null ? record.getManufacturerSpecificData() : null);

        JSArray serviceUuids = new JSArray();
        if (record != null && record.getServiceUuids() != null) {
            for (ParcelUuid pu : record.getServiceUuids()) {
                String shortUuid = normalizeUuid16(pu);
                if (!shortUuid.isEmpty()) {
                    serviceUuids.put(shortUuid);
                }
            }
        }

        JSObject obj = new JSObject();
        obj.put("macAddress", mac);
        obj.put("name", name);
        obj.put("rssi", rssi);
        obj.put("rawHex", rawHex);
        obj.put("serviceUuids", serviceUuids);
        obj.put("lastUpdated", System.currentTimeMillis());
        return obj;
    }

    private String extractManufacturerHex(SparseArray<byte[]> data) {
        if (data == null || data.size() == 0) return "—";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < data.size(); i++) {
            int companyId = data.keyAt(i);
            byte[] bytes = data.valueAt(i);
            sb.append(String.format(Locale.US, "0x%04X: ", companyId));
            if (bytes != null) {
                for (byte b : bytes) {
                    sb.append(String.format(Locale.US, "%02X", b));
                }
            }
            if (i < data.size() - 1) sb.append(" | ");
        }
        return sb.toString();
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (pairingLock) {
            stopPairingInternal();
        }
        stopMonitoringInternal();
        super.handleOnDestroy();
    }
}
