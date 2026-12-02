package app.simplelift.wear.data

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import app.simplelift.wear.MainActivity
import app.simplelift.wear.R

/** simplelift://workout/open?id=…  The phone's RemoteActivityHelper and the fallback notice both open this. */
object LaunchLink {
    const val SCHEME = "simplelift"
    const val HOST = "workout"

    fun uri(id: String): Uri = Uri.Builder().scheme(SCHEME).authority(HOST).path("/open").appendQueryParameter("id", id).build()
}

/** Fallback when the phone could not launch the app directly: a notice with an Open button. */
object StartNotice {
    private const val CHANNEL = "workout_start"
    private const val ID = 42

    fun show(context: Context, id: String, title: String) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Workout started on phone", NotificationManager.IMPORTANCE_HIGH))
        val open = Intent(Intent.ACTION_VIEW, LaunchLink.uri(id), context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pending = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notice = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("Workout started on phone")
            .setContentText(title.ifBlank { "Tap Open to follow it here" })
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .addAction(0, "Open", pending)
            .build()
        try { manager.notify(ID, notice) } catch (e: SecurityException) { }
    }

    fun cancel(context: Context) {
        context.getSystemService(NotificationManager::class.java)?.cancel(ID)
    }
}
