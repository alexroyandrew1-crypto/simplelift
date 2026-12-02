package app.simplelift.wear.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class EditLogicTest {
    private val now = 1_700_000_000L

    private fun lb(): Session {
        val parsed = Codes.parse("SL1~Push~Bench,3,8/10/12,75,60~Row,2,10,40,60~#set")!!
        return Session.fromParsed(parsed, "p", 0, "s1", now)
    }

    private fun kg(): Session {
        val s = lb()
        val ex = s.exercises[0].copy(sets = s.exercises[0].sets.map { it.copy(unit = "kg", exact = 61.25, weightLb = 135) })
        return s.copy(exercises = listOf(ex) + s.exercises.drop(1))
    }

    @Test
    fun lineIsWeightThenReps() {
        val set = lb().exercises[0].sets[1]
        assertEquals("75 lb × 10", Weights.line(set))
        assertEquals("61.25 kg × 8", Weights.line(kg().exercises[0].sets[0]))
        assertEquals("62.5", Weights.number(62.5))
    }

    @Test
    fun poundStepIsFiveAndCopiesDownToOpenSets() {
        val s = lb().toggleSet(0, 2, now) // set 3 done: must not change
        val next = s.stepWeight(0, 0, 1)
        assertEquals(80, next.exercises[0].sets[0].weightLb)
        assertEquals(80, next.exercises[0].sets[1].weightLb)
        assertEquals(75, next.exercises[0].sets[2].weightLb)
        assertEquals(40, next.exercises[1].sets[0].weightLb)
        assertEquals(s.rev + 1, next.rev)
        assertNull(next.exercises[0].sets[0].exact)
    }

    @Test
    fun kiloStepIsTwoPointFiveExact() {
        val up = kg().stepWeight(0, 1, 1)
        assertEquals(61.25, up.exercises[0].sets[0].exact!!, 0.0)
        assertEquals(63.75, up.exercises[0].sets[1].exact!!, 0.0)
        assertEquals(63.75, up.exercises[0].sets[2].exact!!, 0.0)
        assertEquals("kg", up.exercises[0].sets[1].unit)
        assertEquals(141, up.exercises[0].sets[1].weightLb)
        val wire = up.toWire(now, false).ex[0].s[1]
        assertEquals("kg", wire.u)
        assertEquals(63.75, wire.v!!, 0.0)
    }

    @Test
    fun weightNeverGoesBelowZero() {
        var s = lb()
        repeat(20) { s = s.stepWeight(0, 0, -1) }
        assertEquals(0, s.exercises[0].sets[0].weightLb)
    }

    @Test
    fun repsStepOnlyThisSetAndStayInRange() {
        val s = lb().stepReps(0, 0, 1)
        assertEquals(9, s.exercises[0].sets[0].reps)
        assertEquals(10, s.exercises[0].sets[1].reps)
        var low = lb()
        repeat(20) { low = low.stepReps(0, 0, -1) }
        assertEquals(1, low.exercises[0].sets[0].reps)
        assertSame(low, low.stepReps(0, 0, -1))
    }

    @Test
    fun addSetCopiesTheLastSetNotDone() {
        val s = lb().toggleSet(0, 2, now).stepReps(0, 2, 1)
        val added = s.addSet(0)
        assertEquals(4, added.exercises[0].sets.size)
        val last = added.exercises[0].sets[3]
        assertEquals(75, last.weightLb)
        assertEquals(13, last.reps)
        assertFalse(last.done)
        var many = lb()
        repeat(20) { many = many.addSet(1) }
        assertEquals(Session.MAX_SETS, many.exercises[1].sets.size)
    }

    @Test
    fun removeSetDropsTheLastAndKeepsOne() {
        val s = lb().removeSet(0)
        assertEquals(2, s.exercises[0].sets.size)
        assertEquals(10, s.exercises[0].sets.last().reps)
        val one = s.removeSet(0).removeSet(0).removeSet(0)
        assertEquals(1, one.exercises[0].sets.size)
        assertEquals(2, one.toWire(now, false).ex[0].s.size + 1)
    }

    @Test
    fun phoneSnapshotAddsAndRemovesSetsOnTheWatch() {
        val local = lb()
        val fromPhone = local.addSet(0).removeSet(1).toWire(now, false).copy(src = "p", rev = local.rev + 5)
        val applied = local.applyWire(fromPhone, "w", now)!!
        assertEquals(4, applied.exercises[0].sets.size)
        assertEquals(1, applied.exercises[1].sets.size)
    }

    @Test
    fun skipRestAndNextUp() {
        val s = lb().toggleSet(0, 0, now)
        assertTrue(s.resting(now))
        assertEquals(0 to 1, s.nextUp())
        val skipped = s.skipRest()
        assertFalse(skipped.resting(now))
        var all = lb()
        for (k in 0..2) all = all.toggleSet(0, k, now)
        assertEquals(1 to 0, all.nextUp(0))
    }
}
