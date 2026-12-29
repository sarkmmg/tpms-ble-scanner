package com.example.tpmsscanner

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import com.example.tpmsscanner.ui.TpmsScreen

class MainActivity : ComponentActivity() {
    private lateinit var storage: TpmsStorage
    private lateinit var scanner: BleTpmsScanner

    private var tiresState = mutableStateMapOf<TirePosition, TireSensorData>()
    private var selectedTire by mutableStateOf<TirePosition?>(TirePosition.FL)
    private var isScanning by mutableStateOf(false)
    private var rssiThreshold by mutableIntStateOf(-55)
    private var statusText by mutableStateOf("აირჩიე საბურავი და დააჭირე სკანირებას")

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        val allGranted = permissions.values.all { it }
        if (allGranted) {
            startScanForSelected()
        } else {
            statusText = "BLE სკანირებისთვის საჭიროა Bluetooth/Location ნებართვები"
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        storage = TpmsStorage(this)
        tiresState.putAll(storage.loadAllTires())

        scanner = BleTpmsScanner(
            context = this,
            onCandidateFound = { sensor ->
                val target = selectedTire ?: return@BleTpmsScanner
                val alreadyUsedOnOther = tiresState.any { (pos, data) ->
                    pos != target && data.macAddress == sensor.macAddress
                }
                if (!alreadyUsedOnOther) {
                    runOnUiThread {
                        tiresState[target] = sensor
                        storage.saveTire(target, sensor)
                        statusText = "${target.label} შენახულია (${sensor.rssi} dBm)"
                        stopScan()
                    }
                }
            },
            onError = { msg ->
                runOnUiThread {
                    statusText = msg
                    isScanning = false
                }
            }
        )

        setContent {
            TpmsScreen(
                tires = tiresState,
                selectedTire = selectedTire,
                isScanning = isScanning,
                rssiThreshold = rssiThreshold,
                statusText = statusText,
                onSelectTire = { pos ->
                    if (isScanning) stopScan()
                    selectedTire = pos
                    statusText = "არჩეულია: ${pos.label}"
                },
                onToggleScan = {
                    if (isScanning) stopScan() else requestPermissionsAndScan()
                },
                onRssiThresholdChange = { value ->
                    rssiThreshold = value
                    scanner.rssiThreshold = value
                },
                onClearAll = {
                    stopScan()
                    storage.clearAll()
                    tiresState.clear()
                    statusText = "ყველა საბურავი გასუფთავდა"
                }
            )
        }
    }

    private fun requestPermissionsAndScan() {
        val perms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
        permissionLauncher.launch(perms)
    }

    private fun startScanForSelected() {
        scanner.rssiThreshold = rssiThreshold
        scanner.startScanning()
        isScanning = true
        statusText = "ვეძებ სიგნალს... მიუახლოვე ტელეფონი საბურავს"
    }

    private fun stopScan() {
        scanner.stopScanning()
        isScanning = false
    }

    override fun onDestroy() {
        super.onDestroy()
        stopScan()
    }
}
