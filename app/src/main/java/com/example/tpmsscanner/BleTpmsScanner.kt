package com.example.tpmsscanner

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.util.SparseArray

class BleTpmsScanner(
    context: Context,
    private val onCandidateFound: (TireSensorData) -> Unit,
    private val onError: (String) -> Unit
) {
    private val bluetoothManager =
        context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
    private val scanner get() = bluetoothManager.adapter?.bluetoothLeScanner

    // მინიმალური RSSI ზღვარი "მიახლოების" რეჟიმისთვის
    var rssiThreshold: Int = -55
    private var isScanning = false

    private val scanCallback = object : ScanCallback() {
        @SuppressLint("MissingPermission")
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val rssi = result.rssi
            if (rssi < rssiThreshold) return

            val device = result.device
            val mac = device.address ?: return
            val name = result.scanRecord?.deviceName ?: device.name ?: "BLE სენსორი"
            val rawHex = extractManufacturerHex(result.scanRecord?.manufacturerSpecificData)

            onCandidateFound(
                TireSensorData(
                    macAddress = mac,
                    name = name,
                    rssi = rssi,
                    rawHex = rawHex
                )
            )
        }

        override fun onScanFailed(errorCode: Int) {
            isScanning = false
            onError("BLE სკანირების შეცდომა: კოდი $errorCode")
        }
    }

    @SuppressLint("MissingPermission")
    fun startScanning() {
        if (isScanning) return
        val bleScanner = scanner
        if (bleScanner == null) {
            onError("Bluetooth გამორთულია ან მოწყობილობას არ აქვს BLE მხარდაჭერა")
            return
        }
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()
        bleScanner.startScan(null, settings, scanCallback)
        isScanning = true
    }

    @SuppressLint("MissingPermission")
    fun stopScanning() {
        if (!isScanning) return
        scanner?.stopScan(scanCallback)
        isScanning = false
    }

    private fun extractManufacturerHex(data: SparseArray<ByteArray>?): String {
        if (data == null || data.size() == 0) return "—"
        val sb = StringBuilder()
        for (i in 0 until data.size()) {
            val companyId = data.keyAt(i)
            val bytes = data.valueAt(i)
            sb.append(String.format("0x%04X: ", companyId))
            bytes.forEach { b -> sb.append(String.format("%02X", b)) }
            if (i < data.size() - 1) sb.append(" | ")
        }
        return sb.toString()
    }
}
