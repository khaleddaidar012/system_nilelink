package com.nilelink.logistics.notifications

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat

/**
 * MOB-041 — Native Android Notification Channel & Group Summary Configuration.
 *
 * Enforces:
 * - Approved raw resource `res/raw/stamp_362622.wav` on `nilelink_general_stamp_v1`.
 * - Separate visible silent channel `nilelink_general_silent_v1` (`setSound(null, null)`)
 *   for preceding notifications inside a multi-notification group.
 * - System default sound channel `nilelink_general_system_v1` for users who prefer system sound.
 * - Android 8+ channel immutability & upgrade handling:
 *   - Never deletes or overwrites an existing versioned channel the user customized in OS settings.
 *   - Detects muted legacy channels on upgrade so user opt-out is respected.
 * - Group summary notifications ALWAYS use `GROUP_ALERT_CHILDREN` and `setSilent(true)`
 *   so group summaries NEVER trigger an extra sound.
 * - `setBypassDnd(false)` on all channels — strictly respects Silent Mode & Do Not Disturb.
 */
object NileLinkNotificationChannels {
    const val SCHEMA_VERSION = 1
    const val GROUP_KEY = "com.nilelink.logistics.NOTIFICATIONS"
    const val GROUP_SUMMARY_NOTIFICATION_ID = 41000

    const val CHANNEL_STAMP_ID = "nilelink_general_stamp_v1"
    const val CHANNEL_SILENT_ID = "nilelink_general_silent_v1"
    const val CHANNEL_SYSTEM_DEFAULT_ID = "nilelink_general_system_v1"

    private val LEGACY_CHANNEL_IDS = listOf(
        "default",
        "nilelink_general",
        "nilelink_notifications",
    )

    data class ChannelMigrationResult(
        val createdChannelIds: List<String>,
        val preservedExistingChannelIds: List<String>,
        val inheritedMutedPreference: Boolean,
    )

    fun stampSoundUri(context: Context): Uri {
        return Uri.Builder()
            .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
            .authority(context.packageName)
            .appendPath("raw")
            .appendPath("stamp_362622")
            .build()
    }

    /**
     * Ensures all three versioned channels exist without altering user-customized channels.
     */
    fun ensureChannels(context: Context, isArabic: Boolean = true): ChannelMigrationResult {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return ChannelMigrationResult(emptyList(), emptyList(), inheritedMutedPreference = false)
        }

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val created = mutableListOf<String>()
        val preserved = mutableListOf<String>()

        // Detect whether an existing pre-upgrade installation had muted the legacy channel.
        val inheritedMuted = LEGACY_CHANNEL_IDS.any { legacyId ->
            val legacy = manager.getNotificationChannel(legacyId)
            legacy != null && (legacy.importance == NotificationManager.IMPORTANCE_NONE || legacy.sound == null)
        }

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        // 1. Primary NileLink Stamp Sound Channel (final notification in a group / single alert)
        if (manager.getNotificationChannel(CHANNEL_STAMP_ID) == null) {
            val stampChannel = NotificationChannel(
                CHANNEL_STAMP_ID,
                if (isArabic) "إشعارات نايل لينك (صوت الختم)" else "NileLink Alerts (Stamp Sound)",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = if (isArabic) {
                    "تنبيهات الطلبات والشحنات والفواتير بصوت الختم المعتمد لآخر إشعار في كل دفعة."
                } else {
                    "Order, shipment, and invoice alerts with the approved NileLink stamp sound on the final alert per group."
                }
                setSound(stampSoundUri(context), audioAttributes)
                enableVibration(true)
                setShowBadge(true)
                setBypassDnd(false)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            }
            manager.createNotificationChannel(stampChannel)
            created.add(CHANNEL_STAMP_ID)
        } else {
            preserved.add(CHANNEL_STAMP_ID)
        }

        // 2. Visible Silent Channel (preceding notifications inside a multi-notification burst/batch)
        if (manager.getNotificationChannel(CHANNEL_SILENT_ID) == null) {
            val silentChannel = NotificationChannel(
                CHANNEL_SILENT_ID,
                if (isArabic) "إشعارات نايل لينك (مرئية بلا صوت)" else "NileLink Alerts (Silent Group Items)",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = if (isArabic) {
                    "يعرض الإشعارات السابقة ضمن نفس الدفعة بشكل مرئي دون تكرار الصوت."
                } else {
                    "Displays preceding notifications within a burst visibly without repeating sound."
                }
                setSound(null, null)
                enableVibration(false)
                setShowBadge(true)
                setBypassDnd(false)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            }
            manager.createNotificationChannel(silentChannel)
            created.add(CHANNEL_SILENT_ID)
        } else {
            preserved.add(CHANNEL_SILENT_ID)
        }

        // 3. System Default Sound Channel (user-selectable fallback)
        if (manager.getNotificationChannel(CHANNEL_SYSTEM_DEFAULT_ID) == null) {
            val systemChannel = NotificationChannel(
                CHANNEL_SYSTEM_DEFAULT_ID,
                if (isArabic) "إشعارات نايل لينك (صوت النظام)" else "NileLink Alerts (System Default)",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = if (isArabic) {
                    "تنبيهات نايل لينك باستخدام نغمة الإشعارات الافتراضية للجهاز."
                } else {
                    "NileLink alerts using your device's default notification sound."
                }
                setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), audioAttributes)
                enableVibration(true)
                setShowBadge(true)
                setBypassDnd(false)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            }
            manager.createNotificationChannel(systemChannel)
            created.add(CHANNEL_SYSTEM_DEFAULT_ID)
        } else {
            preserved.add(CHANNEL_SYSTEM_DEFAULT_ID)
        }

        return ChannelMigrationResult(created, preserved, inheritedMuted)
    }

    /**
     * Builds a silent Android group summary notification so OS grouping NEVER triggers
     * an additional sound on top of the final child notification.
     */
    fun buildSilentGroupSummary(
        context: Context,
        title: String,
        summaryText: String,
        smallIconResId: Int,
    ): Notification {
        return NotificationCompat.Builder(context, CHANNEL_SILENT_ID)
            .setSmallIcon(smallIconResId)
            .setContentTitle(title)
            .setContentText(summaryText)
            .setGroup(GROUP_KEY)
            .setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setSilent(true)
            .setAutoCancel(true)
            .build()
    }

    /**
     * Creates an Intent opening the device's Android notification settings directly
     * (specific channel on API 26+ when channelId is supplied, or app notification settings).
     */
    fun createNotificationSettingsIntent(context: Context, channelId: String? = null): Intent {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && channelId != null) {
            Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                putExtra(Settings.EXTRA_CHANNEL_ID, channelId)
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            }
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", context.packageName, null)
            }
        }
    }
}
