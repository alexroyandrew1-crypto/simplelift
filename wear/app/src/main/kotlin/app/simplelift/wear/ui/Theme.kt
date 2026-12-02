package app.simplelift.wear.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material.Colors
import androidx.wear.compose.material.MaterialTheme

// Theme B, same tokens as the phone app (style.css): purple-blue gradient, dark glass, lime-mint primary.
val Ink = Color(0xFF0B0F14)          // text on lime-mint
val Txt = Color(0xFFF4F6FF)
val Mut = Color(0xFFC3C8EE)          // muted text, AA on the gradient
val Acc = Color(0xFF7CF5A8)          // labels, ring
val Acc2 = Color(0xFF4FE08A)
val AccSoft = Color(0xFF9DF8BE)
val Warn = Color(0xFFF5C16C)
val Heart = Color(0xFFFF8D8D)
val Bg = Color(0xFF0B0620)
val Glass = Color(0x1AFFFFFF)
val GlassLine = Color(0x2EFFFFFF)

val LimeBrush = Brush.verticalGradient(listOf(Acc, Acc2))
private val GlassBrush = Brush.verticalGradient(listOf(Color(0x1FFFFFFF), Color(0x0FFFFFFF)))

/** Background: the phone's gradient with the mint glow at the top. */
fun Modifier.themeBackground(): Modifier = this.drawBehind {
    val w = size.width
    val h = size.height
    drawRect(
        Brush.linearGradient(
            listOf(Color(0xFF0B0620), Color(0xFF16115C), Color(0xFF1D3FB0)),
            start = Offset(w * 0.35f, 0f), end = Offset(w * 0.65f, h)
        )
    )
    drawRect(Brush.radialGradient(listOf(Color(0x387CF5A8), Color.Transparent), Offset(w * 0.5f, -h * 0.06f), w * 0.55f))
    drawRect(Brush.radialGradient(listOf(Color(0x735066FF), Color.Transparent), Offset(w * 1.08f, h * 0.95f), w * 0.6f))
    drawRect(Brush.radialGradient(listOf(Color(0x666E32DC), Color.Transparent), Offset(-w * 0.08f, h * 0.82f), w * 0.5f))
}

fun Modifier.glass(shape: Shape = RoundedCornerShape(16.dp), line: Dp = 1.dp): Modifier =
    this.background(GlassBrush, shape).border(line, GlassLine, shape)

fun Modifier.lime(shape: Shape = RoundedCornerShape(16.dp)): Modifier = this.background(LimeBrush, shape)

@Composable
fun WearTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colors = Colors(
            primary = Acc,
            primaryVariant = Acc2,
            secondary = Acc,
            secondaryVariant = Acc2,
            background = Bg,
            surface = Color(0xFF1A1550),
            error = Color(0xFFFF8D8D),
            onPrimary = Ink,
            onSecondary = Ink,
            onBackground = Txt,
            onSurface = Txt,
            onSurfaceVariant = Mut,
            onError = Color(0xFF3A1D24)
        ),
        content = content
    )
}
