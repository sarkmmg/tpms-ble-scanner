package com.example.tpmsscanner;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/**
 * Capacitor 9 მთავარი Activity TPMS BLE სკანერისთვის.
 * არეგისტრირებს ერთიანი ნებართვების პლაგინს (TpmsPermissionsPlugin).
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TpmsPermissionsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
