package app.simplelift.wear

import org.junit.Assert.assertEquals
import org.junit.Test

class UiStateTest {
    private val now = 1_700_000_000L

    @Test
    fun currentSetFollowsFirstOpenUnlessChosen() {
        val ui = PreviewStates.state("workout", now) // set 1 done
        assertEquals(1, ui.currentSet())
        assertEquals(0, ui.copy(selSet = 0).currentSet())
        assertEquals(1, ui.copy(selSet = 9).currentSet())
    }

    @Test
    fun allDoneShowsLastSet() {
        val ui = PreviewStates.state("workout", now)
        var s = ui.session!!
        for (k in s.exercises[0].sets.indices) if (!s.exercises[0].sets[k].done) s = s.toggleSet(0, k, now)
        assertEquals(2, ui.copy(session = s).currentSet())
    }

    @Test
    fun everyPreviewStateBuilds() {
        for (name in PreviewStates.NAMES) PreviewStates.state(name, now)
        assertEquals(EditField.Weight, PreviewStates.state("kg", now).edit)
    }
}
