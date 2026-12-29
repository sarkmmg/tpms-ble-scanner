package com.example.tpmsscanner;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/**
 * Capacitor 9 მთავარი Activity TPMS BLE სკანერისთვის.
 * არეგისტრირებს რეალური BLE სკანირების (TpmsBlePlugin) და
 * ნებართვების (TpmsPermissionsPlugin) პლაგინებს.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TpmsBlePlugin.class);
        registerPlugin(TpmsPermissionsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
