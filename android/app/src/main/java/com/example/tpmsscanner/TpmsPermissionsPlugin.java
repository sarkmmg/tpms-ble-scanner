package com.example.tpmsscanner;

import android.Manifest;
import android.app.Activity;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.List;
import java.util.Map;

/**
 * Capacitor 9 პლაგინი TPMS BLE სკანერის ნებართვების ერთიანი მართვისთვის.
 */
@CapacitorPlugin(
    name = "TpmsPermissions",
    permissions = {
        @Permission(
            alias = "bluetooth",
            strings = {
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT
            }
        ),
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION
            }
        ),
        @Permission(
            alias = "notifications",
            strings = {
                Manifest.permission.POST_NOTIFICATIONS
            }
        )
    }
)
public class TpmsPermissionsPlugin extends Plugin {

    @PluginMethod
    @Override
    public void checkPermissions(PluginCall call) {
        Activity currentActivity = getActivity();
        if (currentActivity == null) {
            call.reject("Activity მიუწვდომელია ნებართვების შესამოწმებლად");
            return;
        }
        call.resolve(buildStatusPayload(currentActivity));
    }

    @PluginMethod
    @Override
    public void requestPermissions(PluginCall call) {
        Activity currentActivity = getActivity();
        if (currentActivity == null) {
            call.reject("Activity მიუწვდომელია ნებართვის მოთხოვნისთვის");
            return;
        }

        String groupId = call.getString("group");
        if (groupId == null) {
            call.resolve(buildStatusPayload(currentActivity));
            return;
        }

        List<String> androidPerms =
            PermissionsManager.getAndroidPermissionsForGroup(groupId, Build.VERSION.SDK_INT);
        if (androidPerms.isEmpty()) {
            call.resolve(buildStatusPayload(currentActivity));
            return;
        }

        PermissionsManager.markGroupRequested(currentActivity, groupId);
        requestPermissionForAlias(groupId, call, "onPermissionRequestResult");
    }

    @PermissionCallback
    private void onPermissionRequestResult(PluginCall call) {
        Activity currentActivity = getActivity();
        if (currentActivity == null) {
            call.reject("Activity მიუწვდომელია შედეგის დასამუშავებლად");
            return;
        }
        call.resolve(buildStatusPayload(currentActivity));
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        boolean opened = PermissionsManager.openAppSettings(getContext());
        JSObject result = new JSObject();
        result.put("opened", opened);
        call.resolve(result);
    }

    private JSObject buildStatusPayload(Activity currentActivity) {
        Map<String, String> statuses = PermissionsManager.checkPermissions(currentActivity);
        JSObject payload = new JSObject();
        payload.put("sdkInt", Build.VERSION.SDK_INT);
        for (Map.Entry<String, String> entry : statuses.entrySet()) {
            payload.put(entry.getKey(), entry.getValue());
        }
        return payload;
    }
}
