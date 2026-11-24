package com.madpix.api.drawing

import java.time.Instant

/**
 * Emoji reactions to finished drawings. Each emoji means something different, and they all
 * count the same for now (a fantastically bad drawing deserves to rank too).
 */
object Reactions {
    /** Good, love or cute, funny, impressive, confused, bad. The app shows them in this order. */
    val EMOJIS = listOf("🔥", "🥰", "😂", "👏", "🤔", "💩")

    /** The most taps stored per player per emoji. Spamming past this still floats on screen. */
    const val MAX_TAPS = 30

    /** The most taps one request can add per emoji (the app sends a batch every second or so). */
    const val MAX_BATCH = 100

    /**
     * A top emoji with more than this many times the taps of the second counts alone (both
     * votes): 100 🔥 and one stray 💩 is a 🔥 vote, but 3 🔥 and 1 💩 is still mixed.
     */
    const val DOMINANT_RATIO = 3.0

    /** How many floating emojis each person adds to the replay, at most. */
    const val REPLAY_PER_PERSON = 5

    /** The longest replay, so a popular drawing doesn't flood the screen. */
    const val REPLAY_MAX = 40
}

data class ReactionRow(
    val drawingId: String,
    val playerId: String,
    val emoji: String,
    val taps: Int,
    val createdAt: Instant,
    val updatedAt: Instant = createdAt,
)

/**
 * A person's reaction is their top two emojis by taps, so mixed feelings count but everyone
 * weighs the same. It's just the top one when that's all they used, or when it has more than
 * [Reactions.DOMINANT_RATIO] times the taps of the second. Ties are broken by a pick that looks
 * random but never changes for that person and emoji (the app breaks them the same way), so chips
 * don't shuffle between loads.
 */
fun topTwo(mine: List<ReactionRow>): List<String> {
    val top = mine.sortedWith(compareByDescending<ReactionRow> { it.taps }.thenBy { tieBreak(it.playerId, it.emoji) })
        .take(2)
    val dominant = top.size == 2 && top[0].taps > Reactions.DOMINANT_RATIO * top[1].taps
    return (if (dominant) top.take(1) else top).map { it.emoji }
}

/** Java's String.hashCode, which the app repeats exactly (see tieBreak in reactions.tsx). */
fun tieBreak(playerId: String, emoji: String): Int = (playerId + emoji).hashCode()

/**
 * Points per emoji for ranking: every person is worth 2, one to each of their top two, or both to
 * their only one. All emojis count the same for now.
 */
fun scoreOf(rows: List<ReactionRow>): Map<String, Int> {
    val points = mutableMapOf<String, Int>()
    rows.groupBy { it.playerId }.values.forEach { mine ->
        val top = topTwo(mine)
        top.forEach { points.merge(it, if (top.size == 1) 2 else 1, Int::plus) }
    }
    return points
}

/** One chip: how many people have [emoji] in their top two, and whether I'm one of them. */
data class ReactionCount(val emoji: String, val people: Int, val mine: Boolean)

/** A drawing's reactions as one player sees them. */
data class ReactionSummary(
    val counts: List<ReactionCount>,
    /** The latest first reaction from another artist in the drawing. The app's Your move uses it. */
    val artistsReactedAt: Instant?,
) {
    companion object {
        fun of(rows: List<ReactionRow>, me: String, artistIds: Set<String>): ReactionSummary {
            val tops = rows.groupBy { it.playerId }.mapValues { (_, mine) -> topTwo(mine) }
            val counts = Reactions.EMOJIS.mapNotNull { e ->
                val who = tops.filterValues { e in it }.keys
                if (who.isEmpty()) null else ReactionCount(e, who.size, me in who)
            }
            val artistsReactedAt = rows.filter { it.playerId != me && it.playerId in artistIds }
                .groupBy { it.playerId }
                .values.maxOfOrNull { r -> r.minOf { it.createdAt } }
            return ReactionSummary(counts, artistsReactedAt)
        }
    }
}

/**
 * The emojis to float up when a drawing is opened: each person adds up to
 * [Reactions.REPLAY_PER_PERSON], in their own mix, so ten people make a bigger storm than one
 * person spamming. People take turns so everyone shows up before the cap cuts it off.
 */
fun replayOf(rows: List<ReactionRow>): List<String> {
    val perPerson = rows.groupBy { it.playerId }.values.map { mine ->
        val total = mine.sumOf { it.taps }
        val n = minOf(total, Reactions.REPLAY_PER_PERSON)
        // One of each emoji they used (most-tapped first), then the rest spread evenly across their
        // taps, so their favorite shows most but nothing they tapped goes missing.
        val each = mine.sortedByDescending { it.taps }.map { it.emoji }.take(n)
        val taps = mine.sortedBy { Reactions.EMOJIS.indexOf(it.emoji) }.flatMap { r -> List(r.taps) { r.emoji } }
        val rest = n - each.size
        each + List(rest) { i -> taps[(i * total) / rest] }
    }
    val out = mutableListOf<String>()
    var round = 0
    while (out.size < Reactions.REPLAY_MAX && perPerson.any { it.size > round }) {
        perPerson.forEach { if (round < it.size && out.size < Reactions.REPLAY_MAX) out += it[round] }
        round++
    }
    return out
}
