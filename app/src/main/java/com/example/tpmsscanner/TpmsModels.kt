package com.example.tpmsscanner

enum class TirePosition(val label: String) {
    FL("წინა მარცხენა"),
    FR("წინა მარჯვენა"),
    RL("უკანა მარცხენა"),
    RR("უკანა მარჯვენა")
}

data class TireSensorData(
    val macAddress: String,
    val name: String = "TPMS Sensor",
    val rssi: Int,
    val rawHex: String,
    val pressurePsi: Float? = null,
    val temperatureC: Int? = null,
    val lastUpdated: Long = System.currentTimeMillis()
)
