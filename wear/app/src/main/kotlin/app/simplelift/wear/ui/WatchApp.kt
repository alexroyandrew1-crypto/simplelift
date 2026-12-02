package app.simplelift.wear.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.simplelift.wear.EditField
import app.simplelift.wear.Screen
import app.simplelift.wear.UiState

/** All screen callbacks. Defaults do nothing so previews and screenshot tests can render any state. */
class AppActions(
    val workout: WorkoutActions = WorkoutActions(),
    val onRetryPair: () -> Unit = {},
    val onSkipPair: () -> Unit = {},
    val onResume: () -> Unit = {},
    val onOpenDay: (Int) -> Unit = {},
    val onSettings: () -> Unit = {},
    val onPlans: () -> Unit = {},
    val onToggleAuto: (Boolean) -> Unit = {},
    val onUnpair: () -> Unit = {},
    val onBackFromSettings: () -> Unit = {},
    val onAddSet: () -> Unit = {},
    val onRemoveSet: () -> Unit = {},
    val onCloseSetOptions: () -> Unit = {},
    val onSave: () -> Unit = {},
    val onKeepLifting: () -> Unit = {},
    val onExitLater: () -> Unit = {},
    val onOpenIncoming: () -> Unit = {}
)

@Composable
fun WatchApp(ui: UiState, act: AppActions) {
    WearTheme {
        Box(Modifier.fillMaxSize().themeBackground()) {
            val session = ui.session
            when (ui.screen) {
                Screen.Pair -> PairScreen(ui.pairCode, ui.pairNote, act.onRetryPair, act.onSkipPair)
                Screen.Plans -> PlansScreen(ui.days, ui.syncNote, ui.phoneNear, session?.takeIf { ui.paused && !it.finished }, act.onResume, act.onOpenDay, act.onSettings)
                Screen.Workout -> if (session != null) WorkoutScreen(session, ui.nowSec, ui.currentSet(), ui.edit, act.workout)
                Screen.SetOptions -> if (session != null) SetOptionsScreen(session, act.onAddSet, act.onRemoveSet, act.onCloseSetOptions)
                Screen.FinishMenu -> FinishMenuScreen(act.onSave, act.onKeepLifting, act.onExitLater)
                Screen.Incoming -> if (session != null) {
                    val left = if (ui.incomingAtMs > 0) ((ui.incomingAtMs - ui.nowMs + 999) / 1000).toInt().coerceAtLeast(0) else 0
                    IncomingScreen(session, left, act.onOpenIncoming)
                }
                Screen.Done -> DoneScreen(session?.title ?: "Workout", ui.syncNote, act.onPlans)
                Screen.Settings -> SettingsScreen(ui.autoOn, act.onToggleAuto, act.onUnpair, act.onBackFromSettings)
            }
            val bpm = ui.bpm
            if (ui.screen == Screen.Workout && ui.showHr && bpm != null && ui.edit == EditField.None) {
                HeartChip(bpm, Modifier.align(Alignment.TopCenter).padding(top = 15.dp))
            }
        }
    }
}
