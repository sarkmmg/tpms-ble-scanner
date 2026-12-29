package com.example.tpmsscanner

import android.content.Context
import org.json.JSONObject

class TpmsStorage(context: Context) {
    private val prefs = context.getSharedPreferences("tpms_prefs", Context.MODE_PRIVATE)

    fun saveTire(position: TirePosition, data: TireSensorData) {
        val json = JSONObject().apply {
            put("mac", data.macAddress)
            put("name", data.name)
            put("rssi", data.rssi)
            put("rawHex", data.rawHex)
            put("pressure", data.pressurePsi ?: -1f)
            put("temp", data.temperatureC ?: -999)
            put("time", data.lastUpdated)
        }
        prefs.edit().putString(position.name, json.toString()).apply()
    }

    fun loadAllTires(): Map<TirePosition, TireSensorData> {
        val map = mutableMapOf<TirePosition, TireSensorData>()
        TirePosition.entries.forEach { pos ->
            val raw = prefs.getString(pos.name, null) ?: return@forEach
            val json = JSONObject(raw)
            val p = json.optDouble("pressure", -1.0).toFloat()
            val t = json.optInt("temp", -999)
            map[pos] = TireSensorData(
                macAddress = json.getString("mac"),
                name = json.optString("name", "TPMS"),
                rssi = json.optInt("rssi", -100),
                rawHex = json.optString("rawHex", ""),
                pressurePsi = if (p >= 0f) p else null,
                temperatureC = if (t > -900) t else null,
                lastUpdated = json.optLong("time", 0L)
            )
        }
        return map
    }

    fun clearAll() {
        prefs.edit().clear().apply()
    }
}
