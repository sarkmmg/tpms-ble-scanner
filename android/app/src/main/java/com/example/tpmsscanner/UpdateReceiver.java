package com.example.tpmsscanner;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

/**
 * BroadcastReceiver, რომელიც APK განახლების (ACTION_MY_PACKAGE_REPLACED) დასრულებისთანავე
 * ცდილობს მთავარი Activity-ის ავტომატურად გახსნას.
 * თუ Android 14/15 სისტემურად ბლოკავს ფონიდან Activity-ის გაშვებას,
 * აჩვენებს fallback შეტყობინებას: „განახლება დასრულდა — შეეხეთ გასახსნელად“.
 */
public class UpdateReceiver extends BroadcastReceiver {

    private static final String CHANNEL_ID = "tpms_app_updates";
    private static final String CHANNEL_NAME = "აპლიკაციის განახლებები";
    private static final String CHANNEL_DESCRIPTION =
        "შეტყობინებები APK განახლების დასრულების შესახებ";
    private static final int NOTIFICATION_ID = 4109;
    private static final String NOTIFICATION_TITLE = "TPMS BLE სკანერი";
    private static final String NOTIFICATION_TEXT = "განახლება დასრულდა — შეეხეთ გასახსნელად";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) {
            return;
        }

        Intent launchIntent = buildLaunchIntent(context);

        // Android 14 (API 34) და 15 (API 35) შეიძლება უხმაუროდ დაბლოკოს Activity-ის გაშვება
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            try {
                context.startActivity(launchIntent);
            } catch (Exception ignored) {
                // სისტემურად დაბლოკილია — გადავდივართ fallback შეტყობინებაზე
            } finally {
                showFallbackNotification(context, launchIntent);
            }
            return;
        }

        // Android 13 და უფრო ძველი ვერსიებისთვის პირდაპირ ვუშვებთ მთავარ Activity-ს
        try {
            context.startActivity(launchIntent);
        } catch (Exception ignored) {
            showFallbackNotification(context, launchIntent);
        }
    }

    private Intent buildLaunchIntent(Context context) {
        Intent packageIntent = context.getPackageManager()
            .getLaunchIntentForPackage(context.getPackageName());
        Intent targetIntent = packageIntent != null
            ? packageIntent
            : new Intent(context, MainActivity.class);
        targetIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return targetIntent;
    }

    @SuppressWarnings("deprecation")
    private void showFallbackNotification(Context context, Intent launchIntent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                int perm = context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS);
                if (perm != PackageManager.PERMISSION_GRANTED) {
                    return;
                }
            }

            NotificationManager notificationManager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager == null) {
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription(CHANNEL_DESCRIPTION);
                notificationManager.createNotificationChannel(channel);
            }

            PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                NOTIFICATION_ID,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            int smallIcon = context.getApplicationInfo().icon != 0
                ? context.getApplicationInfo().icon
                : android.R.drawable.stat_sys_download_done;

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context);

            Notification notification = builder
                .setSmallIcon(smallIcon)
                .setContentTitle(NOTIFICATION_TITLE)
                .setContentText(NOTIFICATION_TEXT)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build();

            notificationManager.notify(NOTIFICATION_ID, notification);
        } catch (Exception ignored) {
            // შეტყობინების შეცდომამ არ უნდა გათიშოს აპლიკაცია
        }
    }
}
