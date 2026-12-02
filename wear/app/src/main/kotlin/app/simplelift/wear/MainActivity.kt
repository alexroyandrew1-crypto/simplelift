package app.simplelift.wear

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import app.simplelift.wear.data.ApiClient
import app.simplelift.wear.data.HeartRateMonitor
import app.simplelift.wear.data.MotionFeed
import app.simplelift.wear.data.TokenStore
import app.simplelift.wear.data.WearBus
import app.simplelift.wear.data.WearLink
import app.simplelift.wear.model.Incoming
import app.simplelift.wear.model.Payloads
import app.simplelift.wear.data.LaunchLink
import app.simplelift.wear.data.StartNotice
import app.simplelift.wear.ui.AppActions
import app.simplelift.wear.ui.WatchApp
import app.simplelift.wear.ui.WorkoutActions
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val store by lazy { TokenStore(this) }
    private val heart by lazy { HeartRateMonitor(this) }
    private val motion by lazy { MotionFeed(this) }
    private val link by lazy { WearLink(this) }
    private val controller by lazy { WearController(store, ApiClient(), link) }
    private var frame by mutableIntStateOf(0)
    private val sensorPermission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        if (controller.ui.screen == Screen.Workout) lifecycleScope.launch { heart.start() }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        controller.onChange = { frame += 1 }
        controller.onWorkout = { running -> if (running) beginWorkout() else endWorkout() }
        controller.onMotionWanted = { want -> if (want) motion.start() else motion.stop() }
        motion.onSample = { controller.onMotion(it) }
        WearBus.listener = { json ->
            controller.onWear(json)
            if (Payloads.message(json) is Incoming.Hello) lifecycleScope.launch { controller.replyHello() }
        }
        WearBus.drain()
        val preview = if (BuildConfig.DEBUG) intent.getStringExtra("preview") else null
        if (preview != null) controller.preview(preview)
        val seeded = if (BuildConfig.DEBUG) intent.getIntExtra("bpm", 0) else 0
        if (seeded > 0) controller.bpm(seeded)
        setContent {
            frame.let { }
            val ui = controller.ui
            BackHandler(enabled = backHandled(ui)) { onBackInApp() }
            WatchApp(ui, actions)
        }
        handleLaunch(intent)
        lifecycleScope.launch { link.latestFromPhone()?.let { WearBus.post(it) } }
        lifecycleScope.launch {
            while (true) {
                delay(1000)
                controller.bpm(heart.bpm ?: controller.ui.bpm)
            }
        }
        lifecycleScope.launch { controller.start(WearController.modelName()) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleLaunch(intent)
    }

    /** Opened by the phone (RemoteActivityHelper deep link) or by the "Workout started" notification. */
    private fun handleLaunch(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != LaunchLink.SCHEME || data.host != LaunchLink.HOST) return
        StartNotice.cancel(this)
        controller.expectFromPhone(data.getQueryParameter("id"))
        lifecycleScope.launch { link.latestFromPhone()?.let { WearBus.post(it) } }
    }

    private fun backHandled(ui: UiState): Boolean = when (ui.screen) {
        Screen.Workout, Screen.SetOptions, Screen.FinishMenu, Screen.Settings -> true
        else -> false
    }

    /** Back button: leave an edit, close a sub-screen, or open the Finish menu (Garmin's Back = Finish). */
    private fun onBackInApp() {
        val ui = controller.ui
        when {
            ui.screen == Screen.Workout && ui.edit != EditField.None -> controller.endEdit()
            ui.screen == Screen.Workout -> controller.showFinishMenu()
            ui.screen == Screen.SetOptions || ui.screen == Screen.FinishMenu -> controller.keepLifting()
            ui.screen == Screen.Settings -> controller.backFromSettings()
        }
    }

    private val actions by lazy {
        AppActions(
            workout = WorkoutActions(
                onMode = { controller.cycleMode() },
                onCheck = { controller.check() },
                onSelect = { controller.selectSet(it) },
                onEdit = { controller.editField(it) },
                onStep = { controller.stepEdit(it) },
                onEndEdit = { controller.endEdit() },
                onSetOptions = { controller.showSetOptions() },
                onSkipRest = { controller.skipRest() },
                onPrev = { controller.shift(-1) },
                onNext = { controller.shift(1) },
                onFinish = { controller.showFinishMenu() },
                onUndo = { controller.undo() }
            ),
            onRetryPair = { controller.retryPair() },
            onSkipPair = { controller.skipPair() },
            onResume = { controller.resume() },
            onOpenDay = { controller.openDay(it) },
            onSettings = { controller.showSettings() },
            onPlans = {
                controller.showPlans()
                lifecycleScope.launch { controller.refreshPlans() }
            },
            onToggleAuto = { controller.toggleAuto(it) },
            onUnpair = { controller.unpair() },
            onBackFromSettings = { controller.backFromSettings() },
            onAddSet = { controller.addSet() },
            onRemoveSet = { controller.removeSet() },
            onCloseSetOptions = { controller.keepLifting() },
            onSave = { lifecycleScope.launch { controller.finish() } },
            onKeepLifting = { controller.keepLifting() },
            onExitLater = { controller.exitSaveLater() },
            onOpenIncoming = { controller.openIncoming() }
        )
    }

    override fun onDestroy() {
        WearBus.listener = null
        controller.stop()
        motion.stop()
        super.onDestroy()
    }

    private fun beginWorkout() {
        val missing = SENSOR_PERMS.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) sensorPermission.launch(missing.toTypedArray())
        WorkoutService.start(this)
        lifecycleScope.launch { heart.start() }
    }

    private fun endWorkout() {
        motion.stop()
        lifecycleScope.launch { heart.stop() }
        WorkoutService.stop(this)
    }

    companion object {
        private val SENSOR_PERMS = buildList {
            add(Manifest.permission.BODY_SENSORS)
            add(Manifest.permission.ACTIVITY_RECOGNITION)
            // Needed for the "Workout started on phone" fallback notice on Wear OS 4+.
            if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
        }.toTypedArray()
    }
}
