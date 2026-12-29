package com.example.tpmsscanner

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings

/**
 * ნებართვის რეალური სტატუსი Android მოწყობილობაზე.
 */
enum class TpmsPermissionStatus(val wireValue: String) {
    /** 🟢 ნებართვა ჩართულია */
    GRANTED("granted"),

    /** 🟡 ნებართვა გასააქტიურებელია (შესაძლებელია OS ფანჯრის გამოჩენა) */
    PROMPT("prompt"),

    /** 🔴 ნებართვა მუდმივად უარყოფილია — საჭიროა პარამეტრების გახსნა */
    PERMANENTLY_DENIED("permanently_denied")
}

/**
 * TPMS BLE სკანერისთვის რეალურად საჭირო ნებართვების ჯგუფები.
 * არ შეიცავს ზედმეტ ნებართვებს (კამერა, მიკროფონი, ფონური GPS და ა.შ.).
 */
enum class TpmsPermissionGroup(val id: String) {
    BLUETOOTH("bluetooth"),
    LOCATION("location"),
    NOTIFICATIONS("notifications")
}

/**
 * ერთიანი Android ნებართვების მენეჯერი Android 11 / 12 / 13–15 სპლიტით:
 * - Bluetooth (Android 12+): BLUETOOTH_SCAN (neverForLocation), BLUETOOTH_CONNECT
 * - Bluetooth (Android 11 და ძველი): BLUETOOTH, BLUETOOTH_ADMIN
 * - ლოკაცია (მხოლოდ Android 11 და ძველი): ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION
 * - შეტყობინებები (Android 13+): POST_NOTIFICATIONS
 */
object PermissionsManager {
    private const val PREFS_NAME = "tpms_permissions_prefs"
    private const val KEY_REQUESTED_PREFIX = "requested_"

    /**
     * აბრუნებს კონკრეტული ჯგუფისთვის საჭირო Android ნებართვების სიას
     * მიმდინარე Android API ვერსიის მიხედვით.
     */
    fun getAndroidPermissionsForGroup(
        group: TpmsPermissionGroup,
        sdkInt: Int = Build.VERSION.SDK_INT
    ): List<String> {
        return when (group) {
            TpmsPermissionGroup.BLUETOOTH -> {
                if (sdkInt >= Build.VERSION_CODES.S) {
                    listOf(
                        Manifest.permission.BLUETOOTH_SCAN,
                        Manifest.permission.BLUETOOTH_CONNECT
                    )
                } else {
                    listOf(
                        Manifest.permission.BLUETOOTH,
                        Manifest.permission.BLUETOOTH_ADMIN
                    )
                }
            }

            TpmsPermissionGroup.LOCATION -> {
                // ლოკაცია საჭიროა მხოლოდ Android 11-მდე BLE სკანირებისთვის
                if (sdkInt <= Build.VERSION_CODES.R) {
                    listOf(
                        Manifest.permission.ACCESS_COARSE_LOCATION,
                        Manifest.permission.ACCESS_FINE_LOCATION
                    )
                } else {
                    emptyList()
                }
            }

            TpmsPermissionGroup.NOTIFICATIONS -> {
                // POST_NOTIFICATIONS საჭიროა მხოლოდ Android 13+-ზე განახლების შეტყობინებისთვის
                if (sdkInt >= Build.VERSION_CODES.TIRAMISU) {
                    listOf(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    emptyList()
                }
            }
        }
    }

    /**
     * აბრუნებს ყველა აქტიურად საჭირო ნებართვის ჯგუფს მიმდინარე Android ვერსიისთვის.
     */
    fun getActiveGroups(sdkInt: Int = Build.VERSION.SDK_INT): List<TpmsPermissionGroup> {
        return TpmsPermissionGroup.entries.filter { group ->
            getAndroidPermissionsForGroup(group, sdkInt).isNotEmpty()
        }
    }

    /**
     * აღნიშნავს, რომ მოცემული ნებართვის ჯგუფი უკვე მოთხოვნილია მომხმარებლისგან.
     */
    fun markGroupRequested(context: Context, group: TpmsPermissionGroup) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean("$KEY_REQUESTED_PREFIX${group.id}", true).apply()
    }

    private fun wasGroupRequested(context: Context, group: TpmsPermissionGroup): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean("$KEY_REQUESTED_PREFIX${group.id}", false)
    }

    /**
     * ყოველთვის კითხულობს ნებართვების რეალურ სტატუსს OS-იდან.
     */
    fun checkPermissions(activity: Activity): Map<TpmsPermissionGroup, TpmsPermissionStatus> {
        val result = linkedMapOf<TpmsPermissionGroup, TpmsPermissionStatus>()

        for (group in getActiveGroups()) {
            val permissions = getAndroidPermissionsForGroup(group)
            val allGranted = permissions.all { perm ->
                activity.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
            }

            if (allGranted) {
                result[group] = TpmsPermissionStatus.GRANTED
                continue
            }

            // Android 11 და უფრო ძველზე BLUETOOTH / BLUETOOTH_ADMIN install-time ნებართვებია
            val hasDeniedRuntime = permissions.any { perm ->
                activity.checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED
            }

            val canShowRationale = permissions.any { perm ->
                activity.checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED &&
                    activity.shouldShowRequestPermissionRationale(perm)
            }

            val permanentlyDenied =
                hasDeniedRuntime && wasGroupRequested(activity, group) && !canShowRationale

            result[group] = if (permanentlyDenied) {
                TpmsPermissionStatus.PERMANENTLY_DENIED
            } else {
                TpmsPermissionStatus.PROMPT
            }
        }

        return result
    }

    /**
     * უსაფრთხოდ ხსნის აპლიკაციის სისტემურ პარამეტრებს
     * (`ACTION_APPLICATION_DETAILS_SETTINGS`).
     */
    fun openAppSettings(context: Context): Boolean {
        return try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", context.packageName, null)
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }
}
