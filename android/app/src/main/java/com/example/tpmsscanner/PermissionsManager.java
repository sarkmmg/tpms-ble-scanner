package com.example.tpmsscanner;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * ერთიანი Android ნებართვების მენეჯერი Android 11 / 12–15 სპლიტით.
 */
public final class PermissionsManager {

    public static final String STATUS_GRANTED = "granted";
    public static final String STATUS_PROMPT = "prompt";
    public static final String STATUS_PERMANENTLY_DENIED = "permanently_denied";

    public static final String GROUP_BLUETOOTH = "bluetooth";
    public static final String GROUP_LOCATION = "location";
    public static final String GROUP_NOTIFICATIONS = "notifications";

    private static final String PREFS_NAME = "tpms_permissions_prefs";
    private static final String KEY_REQUESTED_PREFIX = "requested_";

    private PermissionsManager() {}

    public static List<String> getAndroidPermissionsForGroup(String groupId, int sdkInt) {
        List<String> perms = new ArrayList<>();
        if (GROUP_BLUETOOTH.equals(groupId)) {
            if (sdkInt >= Build.VERSION_CODES.S) {
                perms.add(Manifest.permission.BLUETOOTH_SCAN);
                perms.add(Manifest.permission.BLUETOOTH_CONNECT);
            } else {
                perms.add(Manifest.permission.BLUETOOTH);
                perms.add(Manifest.permission.BLUETOOTH_ADMIN);
            }
            return perms;
        }
        if (GROUP_LOCATION.equals(groupId)) {
            if (sdkInt <= Build.VERSION_CODES.R) {
                perms.add(Manifest.permission.ACCESS_COARSE_LOCATION);
                perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
            }
            return perms;
        }
        if (GROUP_NOTIFICATIONS.equals(groupId)) {
            if (sdkInt >= Build.VERSION_CODES.TIRAMISU) {
                perms.add(Manifest.permission.POST_NOTIFICATIONS);
            }
            return perms;
        }
        return Collections.emptyList();
    }

    public static List<String> getActiveGroups(int sdkInt) {
        List<String> groups = new ArrayList<>();
        String[] all = new String[] { GROUP_BLUETOOTH, GROUP_LOCATION, GROUP_NOTIFICATIONS };
        for (String group : all) {
            if (!getAndroidPermissionsForGroup(group, sdkInt).isEmpty()) {
                groups.add(group);
            }
        }
        return groups;
    }

    public static void markGroupRequested(Context context, String groupId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_REQUESTED_PREFIX + groupId, true).apply();
    }

    private static boolean wasGroupRequested(Context context, String groupId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getBoolean(KEY_REQUESTED_PREFIX + groupId, false);
    }

    public static Map<String, String> checkPermissions(Activity activity) {
        Map<String, String> result = new LinkedHashMap<>();
        int sdkInt = Build.VERSION.SDK_INT;

        for (String group : getActiveGroups(sdkInt)) {
            List<String> permissions = getAndroidPermissionsForGroup(group, sdkInt);
            boolean allGranted = true;
            boolean canShowRationale = false;

            for (String perm : permissions) {
                if (activity.checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    if (activity.shouldShowRequestPermissionRationale(perm)) {
                        canShowRationale = true;
                    }
                }
            }

            if (allGranted) {
                result.put(group, STATUS_GRANTED);
            } else if (wasGroupRequested(activity, group) && !canShowRationale) {
                result.put(group, STATUS_PERMANENTLY_DENIED);
            } else {
                result.put(group, STATUS_PROMPT);
            }
        }

        return result;
    }

    public static boolean openAppSettings(Context context) {
        try {
            Intent intent = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", context.getPackageName(), null)
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}
