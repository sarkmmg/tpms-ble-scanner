package com.example.tpmsscanner

import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * Capacitor 9 პლაგინი TPMS BLE სკანერის ნებართვების ერთიანი მართვისთვის.
 * უზრუნველყოფს checkPermissions(), requestPermissions() და openAppSettings() მეთოდებს.
 */
@CapacitorPlugin(
    name = "TpmsPermissions",
    permissions = [
        Permission(
            alias = "bluetooth",
            strings = [
                android.Manifest.permission.BLUETOOTH_SCAN,
                android.Manifest.permission.BLUETOOTH_CONNECT
            ]
        ),
        Permission(
            alias = "location",
            strings = [
                android.Manifest.permission.ACCESS_COARSE_LOCATION,
                android.Manifest.permission.ACCESS_FINE_LOCATION
            ]
        ),
        Permission(
            alias = "notifications",
            strings = [
                android.Manifest.permission.POST_NOTIFICATIONS
            ]
        )
    ]
)
class TpmsPermissionsPlugin : Plugin() {

    @PluginMethod
    override fun checkPermissions(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity მიუწვდომელია ნებართვების შესამოწმებლად")
            return
        }
        call.resolve(buildStatusPayload(currentActivity))
    }

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity მიუწვდომელია ნებართვის მოთხოვნისთვის")
            return
        }

        val groupId = call.getString("group")
        val targetGroup = TpmsPermissionGroup.entries.firstOrNull { it.id == groupId }

        if (targetGroup == null) {
            call.resolve(buildStatusPayload(currentActivity))
            return
        }

        // თუ ამ Android ვერსიაზე ეს ჯგუფი არ მოითხოვება, პირდაპირ ვაბრუნებთ სტატუსს
        val androidPerms = PermissionsManager.getAndroidPermissionsForGroup(targetGroup)
        if (androidPerms.isEmpty()) {
            call.resolve(buildStatusPayload(currentActivity))
            return
        }

        PermissionsManager.markGroupRequested(currentActivity, targetGroup)
        requestPermissionForAlias(targetGroup.id, call, "onPermissionRequestResult")
    }

    @PermissionCallback
    private fun onPermissionRequestResult(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity მიუწვდომელია შედეგის დასამუშავებლად")
            return
        }
        call.resolve(buildStatusPayload(currentActivity))
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val opened = PermissionsManager.openAppSettings(context)
        val result = JSObject().apply {
            put("opened", opened)
        }
        call.resolve(result)
    }

    private fun buildStatusPayload(currentActivity: android.app.Activity): JSObject {
        val statuses = PermissionsManager.checkPermissions(currentActivity)
        val payload = JSObject().apply {
            put("sdkInt", Build.VERSION.SDK_INT)
        }
        for ((group, status) in statuses) {
            payload.put(group.id, status.wireValue)
        }
        return payload
    }
}
