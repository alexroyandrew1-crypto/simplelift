package app.simplelift.wear

import app.simplelift.wear.model.Codes
import app.simplelift.wear.model.PlanDay
import app.simplelift.wear.model.Session

/** Fixed screens for debug previews (adb `--es preview`) and the screenshot tests. No account, no network. */
object PreviewStates {
    const val CODE = "SL1~Push~Skullcrushers or Overhead Rope Extensions,3,8/10/12,75,60~Cable Fly,3,12,30,60~#set"
    val NAMES = listOf("pair", "plans", "workout", "edit-weight", "edit-reps", "kg", "sets", "rest", "finish", "incoming", "done", "settings")

    private val days = listOf(
        PlanDay("Push", CODE, rest = false, today = true, planId = "p", day = 0, planName = "PPL"),
        PlanDay("Pull", CODE, rest = false, today = false, planId = "p", day = 1, planName = "PPL"),
        PlanDay("Legs", CODE, rest = false, today = false, planId = "p", day = 2, planName = "PPL")
    )

    fun state(which: String, nowSec: Long, base: UiState = UiState()): UiState {
        val s0 = Session.fromParsed(Codes.parse(CODE)!!, "p", 0, "preview", nowSec)
        val oneDone = s0.toggleSet(0, 0, nowSec).copy(restUntil = 0, restTotal = 0)
        val ui = base.copy(nowSec = nowSec, nowMs = nowSec * 1000, bpm = 78, phoneNear = true, days = days)
        return when (which) {
            "pair" -> ui.copy(screen = Screen.Pair, pairCode = "482913", pairNote = "Confirm in My Bench Pad", bpm = null)
            "plans" -> ui.copy(screen = Screen.Plans)
            "edit-weight" -> ui.copy(screen = Screen.Workout, session = oneDone.stepWeight(0, 1, 1), edit = EditField.Weight)
            "edit-reps" -> ui.copy(screen = Screen.Workout, session = oneDone.stepWeight(0, 1, 1).stepReps(0, 1, 2), edit = EditField.Reps)
            "kg" -> {
                val ex = oneDone.exercises[0].let { e -> e.copy(sets = e.sets.map { it.copy(unit = "kg", exact = 32.5, weightLb = 72) }) }
                ui.copy(screen = Screen.Workout, session = oneDone.copy(exercises = listOf(ex) + oneDone.exercises.drop(1)), edit = EditField.Weight)
            }
            "sets" -> ui.copy(screen = Screen.SetOptions, session = oneDone)
            "rest" -> ui.copy(screen = Screen.Workout, session = s0.toggleSet(0, 0, nowSec).toggleSet(0, 1, nowSec).copy(restTotal = 90, restUntil = nowSec + 50))
            "finish" -> ui.copy(screen = Screen.FinishMenu, session = oneDone)
            "incoming" -> ui.copy(screen = Screen.Incoming, session = s0, incomingAtMs = nowSec * 1000 + 3000)
            "done" -> ui.copy(screen = Screen.Done, session = oneDone.finish(nowSec), syncNote = "Saved on watch", bpm = null)
            "settings" -> ui.copy(screen = Screen.Settings, bpm = null)
            else -> ui.copy(screen = Screen.Workout, session = oneDone)
        }
    }
}
