package app.simplelift.wear.ui

import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import app.simplelift.wear.PreviewStates
import com.android.resources.Density
import com.android.resources.ScreenRound
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

/** Renders every watch screen at Galaxy Watch size (450 px round, xhdpi) with the real composables. */
@RunWith(Parameterized::class)
class ScreensSnapshotTest(private val name: String) {
    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig.WEAR_OS_SMALL_ROUND.copy(
            screenWidth = 450, screenHeight = 450, xdpi = 320, ydpi = 320,
            density = Density.XHIGH, screenRound = ScreenRound.ROUND
        ),
        theme = "android:Theme.DeviceDefault.NoActionBar",
        showSystemUi = false
    )

    @Test
    fun screen() {
        val ui = PreviewStates.state(name, NOW)
        paparazzi.snapshot(name) { WatchApp(ui, AppActions()) }
    }

    companion object {
        private const val NOW = 1_700_000_000L

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun names(): List<Array<Any>> = PreviewStates.NAMES.map { arrayOf<Any>(it) }
    }
}
