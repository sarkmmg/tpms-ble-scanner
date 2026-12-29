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

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * რეალური Android BLE TPMS სკანერის Capacitor 9 პლაგინი:
 * 1) დაწყვილების რეჟიმი: უწყვეტად აგზავნის ყველა ნაპოვნ BLE მოწყობილობას (მათ შორის
 *    Non-Connectable და უსახელო სენსორებს, ასევე 0 / +4 / +8 dBm ახლო სიგნალებს).
 *    იბლოკება მხოლოდ Android-ის შეცდომის კოდი rssi == 127 ან შეუძლებელი დიაპაზონი (> 20 ან < -105).
 * 2) მონიტორინგის რეჟიმი: უკვე შენახული MAC მისამართების განახლება (-95 dBm ზღვრით,
 *    მხოლოდ 127 / > 20 / < -105-ის დაბლოკვით).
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

    private static final int DEFAULT_MONITORING_RSSI = -95;
    /** Android BLE-ში 127 (0x7F) ნიშნავს "RSSI unavailable"; 0..+20 dBm ახლო სიგნალები დაშვებულია */
    private static final int RSSI_UNAVAILABLE = 127;
    private static final int MAX_VALID_RSSI = 20;
    private static final int MIN_VALID_RSSI = -105;
    private static final String PREFS_NAME = "tpms_scanner_persistent_prefs";

    private final Object pairingLock = new Object();
    private volatile boolean isPairingActive = false;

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
     * ბლოკავს მხოლოდ Android-ის შეცდომის კოდს 127 და არარეალურ საზღვრებს (> 20 ან < -105).
     * 0 dBm, +4 dBm, +8 dBm და სხვა ახლო სიგნალები სრულად დაშვებულია.
     */
    private boolean isValidBleRssi(int rssi) {
        return rssi != RSSI_UNAVAILABLE && rssi <= MAX_VALID_RSSI && rssi >= MIN_VALID_RSSI;
    }

    private String normalizeUuid16(ParcelUuid parcelUuid) {
        if (parcelUuid == null || parcelUuid.getUuid() == null) return "";
        String full = parcelUuid.getUuid().toString().toUpperCase(Locale.US);
        if (full.length() >= 8 && full.startsWith("0000")) {
            return full.substring(4, 8);
        }
        return full;
    }

    private final ScanCallback pairingCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (!isPairingActive || result == null) return;

            int rssi = result.getRssi();
            // ვბლოკავთ მხოლოდ 127-ს და არარეალურ დიაპაზონს (> 20 ან < -105)
            if (!isValidBleRssi(rssi)) return;

            BluetoothDevice device = result.getDevice();
            if (device == null || device.getAddress() == null) return;
            String mac = device.getAddress().toUpperCase(Locale.US);

            // არ ვითხოვთ deviceName-ს ან connectable რეჟიმს — ყველა BLE პაკეტი იგზავნება Live სიაში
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
            if (!isValidBleRssi(rssi) || rssi < monitoringRssiThreshold) return;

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

        synchronized (pairingLock) {
            stopPairingInternal();
            stopMonitoringInternal();

            ScanSettings.Builder builder = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                builder.setLegacy(false);
            }
            ScanSettings settings = builder.build();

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
        monitoringRssiThreshold = Math.max(MIN_VALID_RSSI, Math.min(-60, requestedMinRssi));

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

        ScanSettings.Builder builder = new ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_BALANCED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder.setLegacy(false);
        }
        ScanSettings settings = builder.build();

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
        String recordName = record != null ? record.getDeviceName() : null;
        String deviceName = result.getDevice().getName();
        String name = (recordName != null && !recordName.trim().isEmpty())
            ? recordName.trim()
            : (deviceName != null && !deviceName.trim().isEmpty() ? deviceName.trim() : "");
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
