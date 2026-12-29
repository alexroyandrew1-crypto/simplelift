package app.simplelift.wear.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.ScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Text
import app.simplelift.wear.DrainBorder
import app.simplelift.wear.EditField
import app.simplelift.wear.model.CheckMode
import app.simplelift.wear.model.Codes
import app.simplelift.wear.model.LiftSet
import app.simplelift.wear.model.PlanDay
import app.simplelift.wear.model.Session
import app.simplelift.wear.model.Weights
import kotlin.math.abs
import kotlinx.coroutines.launch

// ---------- building blocks ----------

@Composable
fun LimeButton(label: String, modifier: Modifier = Modifier, height: Dp = 26.dp, size: TextUnit = 11.5.sp, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Box(
        modifier
            .height(height)
            .shadow(if (enabled) 5.dp else 0.dp, shape, ambientColor = Color(0xFF080628), spotColor = Color(0xFF080628))
            .clip(shape)
            .then(if (enabled) Modifier.lime(shape) else Modifier.glass(shape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(label, fontSize = size, fontWeight = FontWeight.ExtraBold, color = if (enabled) Ink else Mut, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun GlassButton(label: String, modifier: Modifier = Modifier, height: Dp = 26.dp, size: TextUnit = 11.5.sp, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Box(
        modifier.height(height).clip(shape).glass(shape, 0.75.dp).clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(label, fontSize = size, fontWeight = FontWeight.SemiBold, color = Txt, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun Label(text: String, modifier: Modifier = Modifier, size: TextUnit = 8.5.sp) {
    Text(text.uppercase(), modifier, fontSize = size, fontWeight = FontWeight.Bold, color = Acc, letterSpacing = 0.06.em, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
}

@Composable
fun Pill(text: String, dot: Boolean = false) {
    Row(
        Modifier.clip(CircleShape).background(Color(0x247CF5A8)).padding(horizontal = 6.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (dot) Box(Modifier.padding(end = 3.dp).size(5.dp).clip(CircleShape).background(Acc))
        Text(text, fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = AccSoft, maxLines = 1)
    }
}

@Composable
fun HeartChip(bpm: Int, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Canvas(Modifier.padding(end = 2.dp).size(width = 9.dp, height = 8.dp)) {
            val w = size.width
            val h = size.height
            val path = Path().apply {
                moveTo(w / 2f, h * 0.92f)
                cubicTo(-w * 0.05f, h * 0.35f, w * 0.18f, 0f, w / 2f, h * 0.38f)
                cubicTo(w * 0.82f, 0f, w * 1.05f, h * 0.35f, w / 2f, h * 0.92f)
                close()
            }
            drawPath(path, Heart, style = Fill)
        }
        Text("$bpm", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = Txt)
    }
}

/** Centered list screen that scrolls with touch and the bezel. */
@Composable
private fun Page(gap: Dp = 4.dp, horizontal: Dp = 23.dp, content: @Composable () -> Unit) {
    val scroll = rememberScrollState()
    val focus = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    Box(Modifier.fillMaxSize()) {
        Column(
            Modifier
                .fillMaxSize()
                .onRotaryScrollEvent { e -> scope.launch { scroll.scrollBy(e.verticalScrollPixels) }; true }
                .focusRequester(focus)
                .focusable()
                .verticalScroll(scroll)
                .padding(horizontal = horizontal, vertical = 18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(gap, Alignment.CenterVertically)
        ) { content() }
        if (scroll.maxValue > 0) PositionIndicator(scroll)
    }
    LaunchedEffect(Unit) { try { focus.requestFocus() } catch (e: Exception) { } }
}

// ---------- screens ----------

@Composable
fun PairScreen(code: String?, note: String, onRetry: () -> Unit, onSkip: () -> Unit) {
    Page(gap = 5.dp, horizontal = 22.dp) {
        Label("Confirm on phone", size = 9.sp)
        val shown = if (code != null && code.length == 6) code.take(3) + " " + code.drop(3) else "··· ···"
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).glass(RoundedCornerShape(11.dp)).padding(vertical = 5.dp), contentAlignment = Alignment.Center) {
            Text(shown, fontSize = 26.sp, fontWeight = FontWeight.Bold, color = Txt, letterSpacing = 0.08.em)
        }
        Text("Phone: Settings › Watch ›\nSamsung Galaxy Watch", fontSize = 9.5.sp, color = Mut, textAlign = TextAlign.Center, lineHeight = 12.sp)
        if (note.isNotBlank()) Text(note, fontSize = 9.sp, color = Mut, textAlign = TextAlign.Center)
        GlassButton(if (code == null) "Retry" else "Not now", Modifier.fillMaxWidth(0.7f), onClick = if (code == null) onRetry else onSkip)
    }
}

@Composable
fun PlansScreen(
    days: List<PlanDay>,
    note: String,
    phoneNear: Boolean,
    paused: Session?,
    onResume: () -> Unit,
    onOpen: (Int) -> Unit,
    onSettings: () -> Unit
) {
    Page {
        Label("My Bench Pad", size = 9.5.sp)
        if (paused != null) LimeButton("Resume · " + paused.title, Modifier.fillMaxWidth(), onClick = onResume)
        if (days.isEmpty() && paused == null) {
            Text("No workout yet", color = Txt, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            Text("Sign in on your phone, then pair this watch.", color = Mut, fontSize = 9.5.sp, textAlign = TextAlign.Center)
        }
        days.forEachIndexed { index, day ->
            if (day.rest) return@forEachIndexed
            val label = (if (day.today) "Today · " else "") + day.name
            if (day.today && paused == null) LimeButton(label, Modifier.fillMaxWidth()) { onOpen(index) }
            else GlassButton(label, Modifier.fillMaxWidth()) { onOpen(index) }
        }
        if (phoneNear) Pill("Live with phone", dot = true)
        else if (note.isNotBlank()) Text(note, fontSize = 9.sp, color = Mut, textAlign = TextAlign.Center)
        GlassButton("Settings", Modifier.fillMaxWidth(0.7f), onClick = onSettings)
    }
}

/** Everything the workout screen can do. One object keeps the call sites readable. */
class WorkoutActions(
    val onMode: () -> Unit = {},
    val onCheck: () -> Unit = {},
    val onSelect: (Int) -> Unit = {},
    val onEdit: (EditField) -> Unit = {},
    val onStep: (Int) -> Unit = {},
    val onEndEdit: () -> Unit = {},
    val onSetOptions: () -> Unit = {},
    val onSkipRest: () -> Unit = {},
    val onPrev: () -> Unit = {},
    val onNext: () -> Unit = {},
    val onFinish: () -> Unit = {},
    val onUndo: () -> Unit = {}
)

private const val DETENT_PX = 30f

@Composable
fun WorkoutScreen(session: Session, nowSec: Long, setIndex: Int, edit: EditField, act: WorkoutActions) {
    val ex = session.current()
    val left = session.restLeft(nowSec)
    val resting = left > 0
    val scroll = rememberScrollState()
    val focus = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    val acc = remember { floatArrayOf(0f) }
    Box(Modifier.fillMaxSize()) {
        DrainBorder(left, session.restTotal)
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val pageH = maxHeight
            Column(
                Modifier
                    .fillMaxSize()
                    .onRotaryScrollEvent { e ->
                        if (edit != EditField.None) {
                            // Bezel / crown: one step per detent, clockwise = more.
                            acc[0] += e.verticalScrollPixels
                            if (abs(acc[0]) >= DETENT_PX) {
                                act.onStep(if (acc[0] > 0) 1 else -1)
                                acc[0] = 0f
                            }
                        } else {
                            scope.launch { scroll.scrollBy(e.verticalScrollPixels) }
                        }
                        true
                    }
                    .focusRequester(focus)
                    .focusable()
                    .verticalScroll(scroll, enabled = edit == EditField.None),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Box(Modifier.height(pageH).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
                    when {
                        ex == null -> Text(session.title, Modifier.padding(top = 90.dp), color = Txt)
                        resting -> RestPage(session, ex.sets, left, act)
                        edit != EditField.None && setIndex >= 0 -> EditPage(session, setIndex, edit, act)
                        else -> MainPage(session, setIndex, act)
                    }
                }
                if (edit == EditField.None) {
                    Column(
                        Modifier.padding(horizontal = 30.dp).padding(bottom = 34.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                            GlassButton("‹ Prev", Modifier.weight(1f), onClick = act.onPrev)
                            GlassButton("Next ›", Modifier.weight(1f), onClick = act.onNext)
                        }
                        LimeButton("Finish", Modifier.fillMaxWidth(0.86f), onClick = act.onFinish)
                    }
                }
            }
        }
        if (edit == EditField.None && scroll.maxValue > 0) PositionIndicator(scroll)
        if (session.undo != null) {
            LimeButton("Undo", Modifier.align(Alignment.BottomCenter).padding(bottom = 10.dp).fillMaxWidth(0.42f), height = 24.dp, onClick = act.onUndo)
        }
    }
    LaunchedEffect(edit) {
        acc[0] = 0f
        try { focus.requestFocus() } catch (e: Exception) { }
    }
}

@Composable
private fun Header(session: Session, label: String, onMode: (() -> Unit)?) {
    Spacer(Modifier.height(30.dp))
    Label(label, if (onMode != null) Modifier.clickable(onClick = onMode).padding(horizontal = 8.dp, vertical = 2.dp) else Modifier.padding(vertical = 2.dp), size = 8.sp)
    Text(
        session.current()?.name ?: session.title,
        Modifier.widthIn(max = 128.dp),
        fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Txt, textAlign = TextAlign.Center,
        maxLines = 2, overflow = TextOverflow.Ellipsis, lineHeight = 14.sp
    )
}

private fun modeLabel(mode: CheckMode) = mode.label() + " ›"

@Composable
private fun MainPage(session: Session, setIndex: Int, act: WorkoutActions) {
    val ex = session.current() ?: return
    val set = ex.sets.getOrNull(setIndex)
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Header(session, modeLabel(session.mode), act.onMode)
        Text(
            if (set != null) "Set ${setIndex + 1} of ${ex.sets.size}  ⋯" else "No sets  ⋯",
            Modifier.clip(CircleShape).clickable(onClick = act.onSetOptions).padding(horizontal = 8.dp, vertical = 2.dp),
            fontSize = 10.sp, color = Mut
        )
        if (set != null) {
            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Field(selected = false, onClick = { act.onEdit(EditField.Weight) }) { WeightText(set, 25.sp, Txt) }
                Text("×", Modifier.padding(horizontal = 3.dp), fontSize = 17.sp, color = Mut, fontWeight = FontWeight.SemiBold)
                Field(selected = false, onClick = { act.onEdit(EditField.Reps) }) {
                    Text("${set.reps}", fontSize = 25.sp, fontWeight = FontWeight.ExtraBold, color = Txt)
                }
            }
        }
        CheckButton(session.mode, set?.done == true, ex.sets.isNotEmpty() && ex.sets.all { it.done }, act.onCheck)
        Dots(ex.sets, setIndex, act.onSelect, Modifier.padding(top = 7.dp))
    }
}

@Composable
private fun EditPage(session: Session, setIndex: Int, edit: EditField, act: WorkoutActions) {
    val ex = session.current() ?: return
    val set = ex.sets.getOrNull(setIndex) ?: return
    val weight = edit == EditField.Weight
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Header(session, if (weight) "Edit weight" else "Edit reps", null)
        Text("Set ${setIndex + 1} of ${ex.sets.size}", fontSize = 10.sp, color = Mut)
        if (!weight) Text(Weights.number(Weights.value(set)) + " " + Weights.unit(set) + " ×", Modifier.padding(top = 4.dp), fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Mut)
        Row(Modifier.padding(top = if (weight) 7.dp else 0.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            StepChip("−") { act.onStep(-1) }
            Field(selected = true, onClick = act.onEndEdit) {
                if (weight) WeightText(set, 25.sp, Ink, Color(0xFF0B3B22))
                else Text("${set.reps}", Modifier.padding(horizontal = 8.dp), fontSize = 25.sp, fontWeight = FontWeight.ExtraBold, color = Ink)
            }
            StepChip("+") { act.onStep(1) }
        }
        if (weight) Text("× ${set.reps}", Modifier.padding(top = 3.dp), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Mut)
        val step = if (weight) Weights.number(Weights.stepOf(Weights.unit(set))) + " " + Weights.unit(set) + " steps" else "1 rep steps"
        Text("Turn bezel · $step", Modifier.padding(top = 4.dp), fontSize = 9.sp, color = Mut)
        LimeButton("Done", Modifier.padding(top = 5.dp).width(96.dp), height = 23.dp, size = 11.sp, onClick = act.onEndEdit)
    }
}

@Composable
private fun RestPage(session: Session, sets: List<LiftSet>, left: Int, act: WorkoutActions) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(30.dp))
        Label(modeLabel(session.mode), size = 8.sp)
        Text("Rest", Modifier.padding(top = 4.dp), fontSize = 10.sp, color = Mut)
        Text(Codes.clock(left), fontSize = 39.sp, fontWeight = FontWeight.ExtraBold, color = if (left <= 10) Warn else Txt, lineHeight = 42.sp)
        val next = session.nextUp()
        if (next != null) {
            val row = session.exercises[next.first].sets[next.second]
            val other = next.first != session.index
            Box(Modifier.padding(top = 4.dp).widthIn(max = 160.dp)) {
                Pill("Next: " + Weights.line(row) + if (other) " · " + session.exercises[next.first].name else "")
            }
        }
        val shown = sets.indexOfLast { it.done }
        Dots(sets, shown, {}, Modifier.padding(top = 10.dp))
        GlassButton("Skip rest", Modifier.padding(top = 8.dp).width(84.dp), height = 22.dp, size = 10.sp, onClick = act.onSkipRest)
    }
}

@Composable
private fun WeightText(set: LiftSet, size: TextUnit, color: Color, unitColor: Color = Mut) {
    Text(
        buildAnnotatedString {
            append(Weights.number(Weights.value(set)))
            withStyle(SpanStyle(fontSize = size * 0.48f, fontWeight = FontWeight.SemiBold, color = unitColor)) { append(" " + Weights.unit(set)) }
        },
        fontSize = size, fontWeight = FontWeight.ExtraBold, color = color, maxLines = 1
    )
}

@Composable
private fun Field(selected: Boolean, onClick: () -> Unit, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(9.dp)
    Box(
        Modifier
            .clip(shape)
            .then(if (selected) Modifier.border(1.5.dp, Color(0xD9FFFFFF), shape).lime(shape) else Modifier)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 7.dp, vertical = 1.dp),
        contentAlignment = Alignment.Center
    ) { content() }
}

@Composable
private fun StepChip(sign: String, onClick: () -> Unit) {
    Box(
        Modifier.size(30.dp).clip(CircleShape).glass(CircleShape, 0.75.dp).clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center
    ) { Text(sign, fontSize = 19.sp, fontWeight = FontWeight.Bold, color = Txt) }
}

@Composable
private fun CheckButton(mode: CheckMode, setDone: Boolean, allDone: Boolean, onClick: () -> Unit) {
    val on = when (mode) {
        CheckMode.Set -> !setDone
        CheckMode.Exercise -> !allDone
        CheckMode.None -> true
    }
    val label = if (mode == CheckMode.None) "Rest" else "✓"
    Box(
        Modifier
            .padding(top = 7.dp)
            .size(42.dp)
            .shadow(if (on) 6.dp else 0.dp, CircleShape)
            .clip(CircleShape)
            .then(if (on) Modifier.lime(CircleShape) else Modifier.background(Color(0x297CF5A8)).border(1.dp, Color(0x8C7CF5A8), CircleShape))
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(label, fontSize = if (mode == CheckMode.None) 12.sp else 24.sp, fontWeight = FontWeight.ExtraBold, color = if (on) Ink else Acc)
    }
}

@Composable
private fun Dots(sets: List<LiftSet>, current: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val small = sets.size > 6
    val box = if (small) 11.dp else 15.dp
    val dot = if (small) 6.dp else 8.dp
    Row(modifier, horizontalArrangement = Arrangement.Center) {
        sets.forEachIndexed { k, set ->
            Box(Modifier.size(box).clip(CircleShape).clickable { onSelect(k) }, contentAlignment = Alignment.Center) {
                val color = when {
                    k == current -> Color.White
                    set.done -> Acc
                    else -> Color(0x47FFFFFF)
                }
                Box(
                    Modifier.size(dot)
                        .then(if (k == current) Modifier.border(2.dp, Color(0x47FFFFFF), CircleShape) else Modifier)
                        .clip(CircleShape).background(color)
                )
            }
        }
    }
}

@Composable
fun SetOptionsScreen(session: Session, onAdd: () -> Unit, onRemove: () -> Unit, onBack: () -> Unit) {
    val ex = session.current()
    val n = ex?.sets?.size ?: 0
    Page(gap = 5.dp, horizontal = 26.dp) {
        Label((ex?.name ?: session.title).substringBefore(" or ") + " · $n sets", size = 8.5.sp)
        LimeButton("＋ Add set", Modifier.fillMaxWidth(), enabled = n < Session.MAX_SETS, onClick = onAdd)
        if (n > 1) GlassButton("− Remove set $n", Modifier.fillMaxWidth(), onClick = onRemove)
        Text(
            if (n < Session.MAX_SETS) "Add copies the last set.\nRemove drops the last set." else "12 sets is the most.\nRemove drops the last set.",
            fontSize = 9.5.sp, color = Mut, textAlign = TextAlign.Center, lineHeight = 12.sp
        )
        GlassButton("Back", Modifier.fillMaxWidth(0.62f), onClick = onBack)
    }
}

@Composable
fun FinishMenuScreen(onSave: () -> Unit, onKeep: () -> Unit, onExit: () -> Unit) {
    Page(gap = 5.dp, horizontal = 25.dp) {
        Label("Finish workout?", size = 9.5.sp)
        LimeButton("Finish & save", Modifier.fillMaxWidth(), onClick = onSave)
        GlassButton("Keep lifting", Modifier.fillMaxWidth(), onClick = onKeep)
        GlassButton("Exit, save later", Modifier.fillMaxWidth(), size = 10.sp, onClick = onExit)
    }
}

@Composable
fun IncomingScreen(session: Session, secondsLeft: Int, onOpen: () -> Unit) {
    val sets = session.exercises.sumOf { it.sets.size }
    Page(gap = 4.dp, horizontal = 22.dp) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.size(width = 26.dp, height = 40.dp).border(1.5.dp, Mut, RoundedCornerShape(6.dp)))
            Text("→", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Acc)
            Box(Modifier.size(34.dp).border(1.5.dp, Acc, CircleShape), contentAlignment = Alignment.Center) {
                Text("Lift", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Acc)
            }
        }
        Label("Started on your phone", Modifier.padding(top = 3.dp))
        Text(session.title, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, color = Txt, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text("${session.exercises.size} exercises · $sets sets", fontSize = 10.sp, color = Mut)
        LimeButton("Open", Modifier.fillMaxWidth(0.8f), onClick = onOpen)
        Text(if (secondsLeft > 0) "Opens by itself in $secondsLeft s" else "Opening…", fontSize = 9.sp, color = Mut)
    }
}

@Composable
fun DoneScreen(title: String, note: String, onPlans: () -> Unit) {
    Page(gap = 4.dp, horizontal = 23.dp) {
        Box(Modifier.size(32.dp).clip(CircleShape).lime(CircleShape), contentAlignment = Alignment.Center) {
            Text("✓", fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = Ink)
        }
        Label("Workout done", size = 9.5.sp)
        Text(title, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Txt, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (note.isNotBlank()) Pill(note)
        LimeButton("Plans", Modifier.padding(top = 2.dp).fillMaxWidth(0.8f), onClick = onPlans)
    }
}

@Composable
fun SettingsScreen(autoOn: Boolean, onToggle: (Boolean) -> Unit, onUnpair: () -> Unit, onBack: () -> Unit) {
    Page(gap = 4.dp, horizontal = 22.dp) {
        Label("Settings", size = 9.5.sp)
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).glass(RoundedCornerShape(11.dp))
                .clickable(role = Role.Switch) { onToggle(!autoOn) }.padding(horizontal = 7.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text("Auto-detect sets", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Txt)
            Box(
                Modifier.size(width = 26.dp, height = 15.dp).clip(CircleShape)
                    .then(if (autoOn) Modifier.lime(CircleShape) else Modifier.background(Color(0x2EFFFFFF))),
                contentAlignment = if (autoOn) Alignment.CenterEnd else Alignment.CenterStart
            ) {
                Box(Modifier.padding(2.dp).size(11.dp).clip(CircleShape).background(if (autoOn) Ink else Color(0xFFE6E9FF)))
            }
        }
        Text("Logs a set after 3 reps and a short stillness.", fontSize = 8.5.sp, color = Mut, textAlign = TextAlign.Center, lineHeight = 10.5.sp)
        GlassButton("Unpair", Modifier.fillMaxWidth(0.82f), onClick = onUnpair)
        LimeButton("Back", Modifier.fillMaxWidth(0.82f), onClick = onBack)
    }
}
