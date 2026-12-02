package app.simplelift.wear.model

import kotlin.math.roundToInt

/** Weight shown and edited in the set's own unit. A set without `u` is whole pounds from the SL1 code. */
object Weights {
    private const val KG_PER_LB = 0.45359237

    fun unit(set: LiftSet): String = if (set.unit == "kg") "kg" else "lb"

    fun value(set: LiftSet): Double = set.exact ?: set.weightLb.toDouble()

    fun stepOf(unit: String): Double = if (unit == "kg") 2.5 else 5.0

    fun step(set: LiftSet, dir: Int): LiftSet {
        val u = unit(set)
        val next = (Math.round((value(set) + dir * stepOf(u)) * 100.0) / 100.0).coerceAtLeast(0.0)
        val lb = if (u == "kg") (next / KG_PER_LB).roundToInt() else next.roundToInt()
        return if (set.unit == null) set.copy(weightLb = lb) else set.copy(weightLb = lb, exact = next)
    }

    /** 75, 61.25, 62.5. Never a trailing ".0". */
    fun number(v: Double): String {
        val r = Math.round(v * 100.0) / 100.0
        return if (r == Math.floor(r)) r.toLong().toString() else r.toString().trimEnd('0').trimEnd('.')
    }

    /** "75 lb × 10", the phone's order. */
    fun line(set: LiftSet): String = "${number(value(set))} ${unit(set)} × ${set.reps}"
}
