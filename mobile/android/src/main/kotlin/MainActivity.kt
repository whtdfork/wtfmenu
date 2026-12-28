package crew

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

import android.app.*
import android.content.Intent
import android.os.Build
import androidx.activity.result.contract.ActivityResultContracts

class MainActivity : ComponentActivity(), Alerts {
    private val manager by lazy { getSystemService(NotificationManager::class.java) }
    private val channel = "ticket_activity"
    private var callback: ((Boolean) -> Unit)? = null
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        callback?.invoke(it && allowed())
        callback = null
    }

    private fun allowed() = manager.areNotificationsEnabled() &&
        manager.getNotificationChannel(channel)?.importance != NotificationManager.IMPORTANCE_NONE

    override fun request(result: (Boolean) -> Unit) {
        manager.createNotificationChannel(NotificationChannel(channel,"Order alerts",
            NotificationManager.IMPORTANCE_HIGH).apply { lockscreenVisibility = Notification.VISIBILITY_PRIVATE })
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            callback = result
            permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        } else result(allowed())
    }

    override fun post(sample: Boolean): Boolean {
        if (!allowed()) return false
        val open = PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val alert = Notification.Builder(this,channel)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(if (sample) "Sample order" else "Order activity")
            .setContentText("Open Wht D Fork to view the board.")
            .setContentIntent(open).setAutoCancel(true).setTimeoutAfter(120000)
            .setVisibility(Notification.VISIBILITY_PRIVATE).build()
        return try { manager.notify(42,alert); true } catch (e: SecurityException) { false }
    }
    override fun clear() { manager.cancel(42) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        clear()
        setContent { CrewApp(alerts = this@MainActivity) }
    }
}
