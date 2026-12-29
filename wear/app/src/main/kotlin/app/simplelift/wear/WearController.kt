package app.simplelift.wear

import android.os.Build
import app.simplelift.wear.data.ApiClient
import app.simplelift.wear.data.HttpResult
import app.simplelift.wear.data.TokenStore
import app.simplelift.wear.data.WearLink
import app.simplelift.wear.model.AutoSession
import app.simplelift.wear.model.CheckMode
import app.simplelift.wear.model.Codes
import app.simplelift.wear.model.Incoming
import app.simplelift.wear.model.LinkSession
import app.simplelift.wear.model.WatchSettings
import app.simplelift.wear.model.PairPoll
import app.simplelift.wear.model.Payloads
import app.simplelift.wear.model.PlanDay
import app.simplelift.wear.model.Session
import app.simplelift.wear.model.WireSnap
import kotlinx.coroutines.delay

enum class Screen { Pair, Plans, Workout, Done, Settings, SetOptions, FinishMenu, Incoming }

/** Which number the -/+ chips and the bezel change. */
enum class EditField { None, Weight, Reps }

data class UiState(
    val screen: Screen = Screen.Pair,
    val pairCode: String? = null,
    val pairNote: String = "Getting a code…",
    val days: List<PlanDay> = emptyList(),
    val session: Session? = null,
    val nowSec: Long = 0,
    val nowMs: Long = 0,
    val bpm: Int? = null,
    val autoOn: Boolean = false,
    val showHr: Boolean = true,
    val phoneNear: Boolean = false,
    val syncNote: String = "",
    /** Set the check button acts on. Null follows the first open set. */
    val selSet: Int? = null,
    val edit: EditField = EditField.None,
    /** Workout started on the phone: the Incoming screen opens the workout at this time (ms). */
    val incomingAtMs: Long = 0,
    /** Exit, save later: the session stays on the watch and Plans offers Resume. */
    val paused: Boolean = false
) {
    /** The set the main screen shows: the chosen one, else the first open set, else the last. */
    fun currentSet(): Int {
        val ex = session?.current() ?: return -1
        if (ex.sets.isEmpty()) return -1
        val chosen = selSet
        if (chosen != null && chosen in ex.sets.indices) return chosen
        val open = ex.sets.indexOfFirst { !it.done }
        return if (open >= 0) open else ex.sets.lastIndex
    }
}

/**
 * Pairing, plan load, live sync, and auto-detect. The phone link is preferred;
 * the Worker is used when no phone node is reachable.
 */
class WearController(
    private val store: TokenStore,
    private val api: ApiClient,
    private val link: WearLink,
    private val clock: () -> Long = { System.currentTimeMillis() }
) {
    var ui: UiState = UiState(autoOn = store.autoOn(), nowMs = clock(), nowSec = clock() / 1000)
        private set
    var onChange: () -> Unit = {}
    var onWorkout: (Boolean) -> Unit = {}
    var onMotionWanted: (Boolean) -> Unit = {}
    private val auto = AutoSession { clock() }
    private var pairing = false
    private var wantsPair = false
    private var previewing = false
    private var loop = true
    private var applying = false
    private var queued: Session? = null
    private var greeted = false
    private var settings = WatchSettings(autoDetectSets = store.autoOn())

    init { auto.enabled = store.autoOn() }

    fun stop() { loop = false }

    suspend fun start(modelName: String) {
        if (!previewing && store.token() == null) wantsPair = true
        else if (store.token() != null && !previewing) refreshPlans()
        while (loop) {
            if (wantsPair && store.token() == null && !previewing) {
                wantsPair = false
                pair(modelName)
            }
            delay(1000)
            tick()
            flushQueued()
        }
    }

    fun retryPair() {
        pairing = false
        wantsPair = true
    }

    suspend fun pair(modelName: String) {
        if (pairing) return
        pairing = true
        try {
            while (loop && store.token() == null && pairing) {
                val ticket = try {
                    val res = api.requestCode(store.deviceId(), modelName)
                    if (res.code != 200) null else Payloads.pairTicket(res.body)
                } catch (e: Exception) { null }
                if (ticket == null) {
                    publish(ui.copy(screen = Screen.Pair, pairCode = null, pairNote = linkNote("No connection")))
                    delay(4000)
                    continue
                }
                publish(ui.copy(screen = Screen.Pair, pairCode = ticket.code, pairNote = "Confirm in My Bench Pad"))
                link.send("""{"t":"pair","code":"${ticket.code}","src":"w"}""")
                val until = clock() + ticket.expiresIn * 1000L
                while (loop && pairing && store.token() == null && clock() < until) {
                    delay(4000)
                    val poll = try { api.poll(ticket.code, store.deviceId()) } catch (e: Exception) { null }
                    if (poll == null) {
                        publish(ui.copy(pairNote = linkNote("No connection")))
                        continue
                    }
                    when (val status = Payloads.pairPoll(poll.code, poll.body)) {
                        is PairPoll.Claimed -> {
                            store.saveToken(status.token)
                            publish(ui.copy(pairNote = "Paired"))
                            refreshPlans()
                            return
                        }
                        PairPoll.Expired -> break
                        PairPoll.Missing -> publish(ui.copy(pairNote = "Code not found"))
                        PairPoll.Pending -> publish(ui.copy(pairNote = "Confirm in My Bench Pad"))
                    }
                }
            }
        } finally { pairing = false }
    }

    fun skipPair() {
        pairing = false
        publish(ui.copy(screen = Screen.Plans, pairNote = "Not paired"))
    }

    suspend fun refreshPlans() {
        val token = store.token() ?: run {
            publish(ui.copy(screen = Screen.Plans, days = emptyList(), syncNote = "Pair to load your plan"))
            return
        }
        val remote = try {
            val plans = api.plans(token)
            if (plans.code == 200) Payloads.plans(plans.body) else {
                val workout = api.workout(token)
                if (workout.code == 401) { unpair(); return }
                if (workout.code != 200) null else Payloads.plans(workout.body)
            }
        } catch (e: Exception) { null }
        if (remote == null) {
            publish(ui.copy(screen = Screen.Plans, syncNote = "Saved on watch"))
            return
        }
        val saved = remote.watchSettings
        if (saved != null) applySettings(saved) else noteAuto(remote.autoDetect, 0)
        publish(ui.copy(screen = Screen.Plans, days = remote.days, syncNote = ""))
        flushPending(token)
        pullSettings(token)
        pullLive(token)
    }

    fun openDay(index: Int) {
        val day = ui.days.getOrNull(index) ?: return
        val parsed = Codes.parse(day.code) ?: return
        val now = clock() / 1000
        val session = Session.fromParsed(parsed, day.planId, day.day, "w$now", now).withExact(day.exact)
        publish(ui.copy(screen = Screen.Workout, session = session, selSet = null, edit = EditField.None, paused = false))
        onWorkout(true)
        auto.resetLive()
        pushSoon()
    }

    // ---------- v2 workout controls (Garmin flow on a touch + bezel screen) ----------

    /** Check button: logs the shown set, the whole exercise, or starts rest, by check-off mode. */
    fun check() {
        val session = ui.session ?: return
        val now = clock() / 1000
        if (session.resting(now)) return
        when (session.mode) {
            CheckMode.Set -> {
                val set = ui.currentSet()
                if (set < 0) return
                ui = ui.copy(selSet = null, edit = EditField.None)
                updateSession { it.toggleSet(session.index, set, now) }
            }
            CheckMode.Exercise -> updateSession { it.toggleExercise(session.index, now) }
            CheckMode.None -> updateSession { it.manualRest(session.index, now) }
        }
    }

    fun selectSet(set: Int) = publish(ui.copy(selSet = set, edit = EditField.None))

    fun editField(field: EditField) = publish(ui.copy(edit = if (ui.edit == field) EditField.None else field))

    fun endEdit() = publish(ui.copy(edit = EditField.None))

    /** One -/+ step (chip tap or a bezel detent) on the field being edited. */
    fun stepEdit(dir: Int) {
        val session = ui.session ?: return
        val set = ui.currentSet()
        if (set < 0 || dir == 0) return
        ui = ui.copy(selSet = set)
        when (ui.edit) {
            EditField.Weight -> updateSession { it.stepWeight(session.index, set, dir) }
            EditField.Reps -> updateSession { it.stepReps(session.index, set, dir) }
            EditField.None -> {}
        }
    }

    fun showSetOptions() = publish(ui.copy(screen = Screen.SetOptions, edit = EditField.None))
    fun addSet() {
        val session = ui.session ?: return
        updateSession(Screen.SetOptions) { it.addSet(session.index) }
    }
    fun removeSet() {
        val session = ui.session ?: return
        val left = (session.current()?.sets?.size ?: 1) - 1
        val sel = ui.selSet
        if (sel != null && sel >= left) ui = ui.copy(selSet = null)
        updateSession(Screen.SetOptions) { it.removeSet(session.index) }
    }
    fun skipRest() = updateSession { it.skipRest() }

    fun showFinishMenu() = publish(ui.copy(screen = Screen.FinishMenu, edit = EditField.None))
    fun keepLifting() = publish(ui.copy(screen = Screen.Workout))

    /** Exit, save later: keep the open session on the watch (live sync keeps running), back to Plans. */
    fun exitSaveLater() {
        onWorkout(false)
        publish(ui.copy(screen = Screen.Plans, paused = true, edit = EditField.None))
    }

    fun resume() {
        if (ui.session == null) return
        publish(ui.copy(screen = Screen.Workout, paused = false))
        onWorkout(true)
    }

    /** Incoming screen: open the workout the phone started now instead of waiting. */
    fun openIncoming() {
        if (ui.session == null) return
        publish(ui.copy(screen = Screen.Workout, incomingAtMs = 0))
        onWorkout(true)
    }

    /** The phone launched this app for a workout it just started (deep link or notification). */
    fun expectFromPhone(id: String?) {
        val local = ui.session
        if (local != null && !local.finished && (id == null || local.id == id)) {
            if (ui.screen != Screen.Incoming) publish(ui.copy(screen = Screen.Workout, paused = false))
            onWorkout(true)
        }
    }

    fun cycleMode() { ui = ui.copy(selSet = null); updateSession { it.cycleMode() } }
    fun toggleSet(set: Int) {
        val session = ui.session ?: return
        updateSession { it.toggleSet(session.index, set, clock() / 1000) }
    }
    fun toggleExercise() {
        val session = ui.session ?: return
        updateSession { it.toggleExercise(session.index, clock() / 1000) }
    }
    fun startRest() {
        val session = ui.session ?: return
        updateSession { it.manualRest(session.index, clock() / 1000) }
    }
    fun shift(dir: Int) {
        val session = ui.session ?: return
        val next = (session.index + dir).coerceIn(0, session.exercises.lastIndex.coerceAtLeast(0))
        updateSession { it.copy(index = next) }
    }
    fun undo() {
        auto.onUndo(clock())
        updateSession { it.undo(clock()) }
    }

    suspend fun finish() {
        val session = ui.session ?: return
        val done = session.finish(clock() / 1000)
        publish(ui.copy(screen = Screen.Done, session = done, syncNote = "Sending…", paused = false, edit = EditField.None))
        onWorkout(false)
        auto.resetLive()
        val token = store.token()
        push(done, forceServer = true)
        if (token == null || done.result.isBlank()) {
            publish(ui.copy(syncNote = "Saved on watch"))
            return
        }
        val code = try { api.postResult(token, done.result).code } catch (e: Exception) { 0 }
        when (code) {
            200 -> publish(ui.copy(syncNote = "Sent to My Bench Pad"))
            400 -> publish(ui.copy(syncNote = "Not accepted"))
            401 -> unpair()
            else -> {
                store.setPending(done.result)
                publish(ui.copy(syncNote = "Saved on watch"))
            }
        }
    }

    fun toggleAuto(on: Boolean) {
        settings = settings.copy(autoDetectSets = on)
        store.setAuto(on, clock())
        auto.enabled = on
        publish(ui.copy(autoOn = on))
        queuedSettings = settings
        if (ui.session != null) pushSoon()
    }

    fun showSettings() = publish(ui.copy(screen = Screen.Settings))
    fun showPlans() = publish(ui.copy(screen = Screen.Plans))
    fun backFromSettings() {
        val screen = when {
            ui.session?.finished == true -> Screen.Done
            ui.session != null -> Screen.Workout
            else -> Screen.Plans
        }
        publish(ui.copy(screen = screen))
    }

    fun unpair() {
        store.clearToken()
        previewing = false
        wantsPair = true
        pairing = false
        onWorkout(false)
        publish(ui.copy(screen = Screen.Pair, pairCode = null, session = null, days = emptyList(), pairNote = "Not paired"))
    }

    fun onMotion(milliG: Double) {
        val session = ui.session ?: return
        if (!auto.enabled || session.mode != CheckMode.Set || session.finished || ui.screen != Screen.Workout) return
        val nowSec = clock() / 1000
        val open = session.openSet()
        val world = AutoSession.World(
            modeSet = true,
            resting = session.resting(nowSec),
            setOpen = open >= 0,
            finished = session.finished,
            plannedReps = if (open >= 0) session.exercises[session.index].sets[open].reps else 0,
            restSpentSec = if (session.restTotal > 0) session.restTotal - session.restLeft(nowSec) else 0
        )
        var next = session
        for (effect in auto.feed(listOf(milliG), world)) {
            next = when (effect) {
                is AutoSession.Effect.Log -> if (open >= 0) next.logDetected(session.index, open, effect.detected, effect.useDetected, nowSec, clock()) else next
                AutoSession.Effect.EndRest -> next.copy(restUntil = 0, restTotal = 0)
                else -> next
            }
        }
        if (next != session) {
            publish(ui.copy(session = next))
            if (!next.finished) pushSoon()
        }
    }

    fun onWear(raw: String) {
        when (val msg = Payloads.message(raw)) {
            is Incoming.Settings -> applySettings(msg.settings)
            is Incoming.Snap -> applySnap(msg.snap)
            Incoming.Hello -> publish(ui.copy(phoneNear = !store.token().isNullOrBlank()))
            else -> {}
        }
    }

    suspend fun replyHello() {
        val decision = LinkSession.onNode(true, store.token())
        publish(ui.copy(phoneNear = decision.connected))
        if (decision.offerCode) {
            val code = ui.pairCode
            if (code != null) link.send("""{"t":"pair","code":"$code","src":"w"}""")
            else if (!previewing) wantsPair = true
            return
        }
        link.send(settings.text())
        ui.session?.let { push(it, forceServer = false) }
    }

    fun bpm(value: Int?) {
        if (ui.bpm == value) return
        publish(ui.copy(bpm = value))
    }

    fun preview(which: String) {
        previewing = true
        val next = PreviewStates.state(which, clock() / 1000, ui).copy(autoOn = store.autoOn())
        publish(next)
        if (next.screen == Screen.Workout) onWorkout(true)
    }

    private var queuedSettings: WatchSettings? = null

    private suspend fun tick() {
        refreshLink()
        val nowSec = clock() / 1000
        if (nowSec % 15L == 0L) {
            val token = store.token()
            if (token != null) pullSettings(token)
        }
        flushSettings()
        val nowMs = clock()
        if (ui.screen == Screen.Incoming && ui.incomingAtMs in 1..nowMs) openIncoming()
        val session = ui.session ?: return
        if (session.finished) return
        val cleared = session.clearRestIfEnded(nowSec).dropUndo(nowMs)
        if (cleared != session) {
            publish(ui.copy(session = cleared, nowSec = nowSec, nowMs = nowMs))
            pushSoon()
        } else if (ui.nowSec != nowSec) {
            publish(ui.copy(nowSec = nowSec, nowMs = nowMs))
        }
        if (nowSec % 3L == 0L) {
            val token = store.token()
            if (token != null) pullLive(token)
            ui.session?.takeIf { !it.finished }?.let { push(it, forceServer = !link.phoneNear) }
        }
    }

    private fun updateSession(stay: Screen = Screen.Workout, block: (Session) -> Session) {
        val session = ui.session ?: return
        val next = block(session)
        if (next === session) return
        publish(ui.copy(session = next, screen = if (next.finished) Screen.Done else stay))
        if (!next.finished) pushSoon()
    }

    private fun pushSoon() { queued = ui.session }

    suspend fun flushQueued() {
        val session = queued ?: return
        queued = null
        push(session, forceServer = !link.phoneNear)
    }

    private suspend fun push(session: Session, forceServer: Boolean) {
        if (applying) return
        val snap = session.toWire(clock() / 1000, store.autoOn()).text()
        val sent = try { link.send(snap) } catch (e: Exception) { false }
        val token = store.token() ?: return
        if (sent && !forceServer) return
        try {
            val res = api.pushLive(token, snap)
            if (res.code == 401) unpair() else if (res.code == 200) applyLive(res)
        } catch (e: Exception) {
            publish(ui.copy(syncNote = "Saved on watch"))
        }
    }

    private suspend fun flushSettings() {
        val pending = queuedSettings ?: return
        if (pending.rev < settings.rev) {
            queuedSettings = null
            return
        }
        try { link.send(pending.text()) } catch (e: Exception) { }
        val token = store.token()
        if (token == null) {
            queuedSettings = null
            return
        }
        try {
            val res = api.postSettings(token, pending.autoPatch())
            when (res.code) {
                200 -> if (queuedSettings === pending) {
                    queuedSettings = null
                    Payloads.settingsOf(res.body)?.let { applySettings(it) }
                }
                401 -> {
                    queuedSettings = null
                    unpair()
                }
                404, 405 -> if (queuedSettings === pending) queuedSettings = null
            }
        } catch (e: Exception) { }
    }

    private suspend fun pullSettings(token: String) {
        try {
            val res = api.workout(token)
            if (res.code == 401) unpair()
            else if (res.code == 200) Payloads.settingsOf(res.body)?.let { applySettings(it) }
        } catch (e: Exception) { }
    }

    private suspend fun pullLive(token: String) {
        if (applying) return
        try {
            val res = api.pullLive(token)
            if (res.code == 401) unpair() else if (res.code == 200) applyLive(res)
        } catch (e: Exception) { }
    }

    private fun applyLive(res: HttpResult) {
        val body = Payloads.live(res.body)
        noteAuto(body.autoDetect, 0)
        body.snap?.let { applySnap(it) }
    }

    private fun applySnap(snap: WireSnap) {
        if (snap.drop == 1) {
            if (ui.session?.id == snap.id) {
                onWorkout(false)
                publish(ui.copy(session = null, screen = Screen.Plans))
            }
            return
        }
        if (snap.auto != null) noteAuto(snap.auto != 0, snap.at)
        val local = ui.session
        val fresh = local == null || local.finished || snap.id != local.id
        if (fresh) {
            // A workout this watch is not showing yet: started on the phone (or another device).
            if (snap.code.isBlank() || snap.fin != 0) return
            if (local != null && !Session.wins(local, snap, "w")) return
            val parsed = Codes.parse(snap.code) ?: return
            val started = Session.fromParsed(parsed, snap.plan, snap.day, snap.id, snap.at, CheckMode.norm(snap.mode))
            val applied = started.copy(rev = 0).applyWire(snap, "w", clock() / 1000) ?: return
            applying = true
            val fromPhone = snap.src == "p"
            publish(
                ui.copy(
                    screen = if (fromPhone) Screen.Incoming else Screen.Workout,
                    incomingAtMs = if (fromPhone) clock() + INCOMING_MS else 0,
                    session = applied, selSet = null, edit = EditField.None, paused = false
                )
            )
            if (!fromPhone) onWorkout(true)
            applying = false
            return
        }
        val next = local!!.applyWire(snap, "w", clock() / 1000) ?: return
        applying = true
        val sel = ui.selSet?.takeIf { s -> next.current()?.sets?.let { s in it.indices } == true }
        val screen = when {
            next.finished -> Screen.Done
            else -> ui.screen
        }
        publish(ui.copy(screen = screen, session = next, selSet = sel))
        applying = false
    }

    private fun noteAuto(value: Boolean?, at: Long) {
        if (value == null) return
        if (at != 0L && at < store.autoAt()) return
        if (at == 0L && store.autoAt() != 0L) return
        if (value == store.autoOn() && at <= store.autoAt()) return
        store.setAuto(value, if (at == 0L) store.autoAt() else at)
        auto.enabled = value
        publish(ui.copy(autoOn = value))
    }

    private suspend fun flushPending(token: String) {
        val code = store.pending() ?: return
        try {
            val res = api.postResult(token, code)
            if (res.code == 200 || res.code == 400) store.setPending(null)
        } catch (e: Exception) { }
    }

    private suspend fun refreshLink() {
        if (previewing) return
        val near = try { link.nearby() } catch (e: Exception) { false }
        val decision = LinkSession.onNode(near, store.token())
        if (ui.phoneNear != decision.connected) publish(ui.copy(phoneNear = decision.connected))
        if (decision.hello && near && !greeted) {
            greeted = true
            try { link.send("""{"t":"hello","src":"w"}""") } catch (e: Exception) { greeted = false }
        }
        if (!near) greeted = false
    }

    private fun applySettings(remote: WatchSettings) {
        val next = settings.apply(remote)
        if (next == settings) return
        settings = next
        val pending = queuedSettings
        if (pending != null && pending.rev <= next.rev) queuedSettings = null
        store.setAuto(next.autoDetectSets, next.rev)
        auto.enabled = next.autoDetectSets
        publish(ui.copy(autoOn = next.autoDetectSets, showHr = next.showHr))
    }

    private fun linkNote(fallback: String) = fallback

    private fun publish(next: UiState) {
        ui = next
        val want = next.autoOn && next.screen == Screen.Workout && next.session?.mode == CheckMode.Set && next.session?.finished == false
        onMotionWanted(want)
        onChange()
    }

    companion object {
        const val INCOMING_MS = 3000L
        const val PREVIEW = "SL1~Push~Skullcrushers or Overhead Rope Extensions,3,8/10/12,75,60~#set"
        fun modelName(): String {
            val model = Build.MODEL ?: ""
            return if (model.isBlank() || model.contains("sdk", true) || model.contains("generic", true)) "Galaxy Watch" else model
        }
    }
}
