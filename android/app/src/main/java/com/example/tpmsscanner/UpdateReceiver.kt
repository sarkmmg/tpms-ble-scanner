package com.example.tpmsscanner

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

/**
 * BroadcastReceiver, რომელიც APK განახლების (ACTION_MY_PACKAGE_REPLACED) დასრულებისთანავე
 * ცდილობს მთავარი Activity-ის ავტომატურად გახსნას.
 * თუ Android 14/15 სისტემურად ბლოკავს ფონიდან Activity-ის გაშვებას (BAL შეზღუდვა),
 * აჩვენებს fallback შეტყობინებას ტექსტით: „განახლება დასრულდა — შეეხეთ გასახსნელად“.
 */
class UpdateReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Intent.ACTION_MY_PACKAGE_REPLACED) {
            return
        }

        val launchIntent = buildLaunchIntent(context)

        // Android 14 (API 34) და Android 15 (API 35) ხშირად უხმაუროდ ბლოკავს
        // BroadcastReceiver-იდან Activity-ის გაშვებას, ამიტომ ვაჩვენებთ fallback შეტყობინებასაც.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            try {
                context.startActivity(launchIntent)
            } catch (_: Exception) {
                // სისტემურად დაბლოკილია — გადავდივართ fallback შეტყობინებაზე
            } finally {
                showFallbackNotification(context, launchIntent)
            }
            return
        }

        // Android 13 და უფრო ძველი ვერსიებისთვის პირდაპირ ვუშვებთ მთავარ Activity-ს
        try {
            context.startActivity(launchIntent)
        } catch (_: Exception) {
            showFallbackNotification(context, launchIntent)
        }
    }

    /**
     * ქმნის მთავარი Activity-ის გასაშვებ Intent-ს საჭირო ფლაგებით.
     */
    private fun buildLaunchIntent(context: Context): Intent {
        val packageIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val targetIntent = packageIntent ?: Intent().setClassName(
            context.packageName,
            "${context.packageName}.MainActivity"
        )
        targetIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return targetIntent
    }

    /**
     * აჩვენებს fallback notification-ს განახლების დასრულების შესახებ,
     * რომელზე შეხებითაც მომხმარებელი მყისიერად გახსნის აპლიკაციას.
     */
    private fun showFallbackNotification(context: Context, launchIntent: Intent) {
        try {
            // Android 13+-ზე ვამოწმებთ POST_NOTIFICATIONS ნებართვას, რომ არ მოხდეს SecurityException
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
                    PackageManager.PERMISSION_GRANTED
                if (!granted) {
                    return
                }
            }

            val notificationManager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                    ?: return

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = CHANNEL_DESCRIPTION
                }
                notificationManager.createNotificationChannel(channel)
            }

            val pendingIntentFlags =
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

            val pendingIntent = PendingIntent.getActivity(
                context,
                NOTIFICATION_ID,
                launchIntent,
                pendingIntentFlags
            )

            val smallIcon = if (context.applicationInfo.icon != 0) {
                context.applicationInfo.icon
            } else {
                android.R.drawable.stat_sys_download_done
            }

            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(context, CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(context)
            }

            val notification = builder
                .setSmallIcon(smallIcon)
                .setContentTitle(NOTIFICATION_TITLE)
                .setContentText(NOTIFICATION_TEXT)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build()

            notificationManager.notify(NOTIFICATION_ID, notification)
        } catch (_: Exception) {
            // შეტყობინების შეცდომამ არ უნდა გამოიწვიოს აპლიკაციის ჩამოშლა
        }
    }

    companion object {
        private const val CHANNEL_ID = "tpms_app_updates"
        private const val CHANNEL_NAME = "აპლიკაციის განახლებები"
        private const val CHANNEL_DESCRIPTION =
            "შეტყობინებები APK განახლების დასრულების შესახებ"
        private const val NOTIFICATION_ID = 4109
        private const val NOTIFICATION_TITLE = "TPMS BLE სკანერი"
        private const val NOTIFICATION_TEXT = "განახლება დასრულდა — შეეხეთ გასახსნელად"
    }
}
