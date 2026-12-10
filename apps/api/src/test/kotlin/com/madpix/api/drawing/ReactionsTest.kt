package com.madpix.api.drawing

import com.madpix.api.push.PushMessage
import com.madpix.api.push.PushSender
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.http.HttpMethod
import org.springframework.http.HttpMethod.GET
import org.springframework.http.HttpMethod.PATCH
import org.springframework.http.HttpMethod.POST
import org.springframework.http.MediaType
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.request
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import java.nio.file.Files
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Emoji reactions, the "someone reacted" push, and paging through my drawings. */
@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class ReactionsTest(
    @Autowired private val mvc: MockMvc,
    @Autowired private val json: ObjectMapper,
    @Autowired private val clock: FakeClock,
    @Autowired private val pushes: RecordingPushSender,
) {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun db(registry: DynamicPropertyRegistry) {
            val file = Files.createTempFile("madpix-reactions-test", ".db")
            Files.delete(file)
            registry.add("madpix.db-path") { file.toString() }
            registry.add("madpix.rate-limit.enabled") { "false" }
        }
    }

    @TestConfiguration
    class Config {
        @Bean
        @Primary
        fun fakeClock() = FakeClock()

        @Bean
        @Primary
        fun recordingPushSender() = RecordingPushSender()
    }

    class FakeClock(var now: Instant = Instant.parse("2026-11-24T12:00:00Z")) : Clock() {
        override fun getZone(): ZoneId = ZoneOffset.UTC
        override fun withZone(zone: ZoneId?): Clock = this
        override fun instant(): Instant = now
    }

    class RecordingPushSender : PushSender {
        val sent = CopyOnWriteArrayList<PushMessage>()
        override fun send(messages: List<PushMessage>) {
            sent += messages
        }
    }

    private val stroke = mapOf("color" to "#1B1B1B", "width" to 6, "points" to listOf(200, 300, 220, 490))

    @Test
    fun `artists react, chips count people, and the first reaction tells the others once`() {
        val ann = newPlayer("Ann", "ExponentPushToken[ann]")
        val ben = newPlayer("Ben", "ExponentPushToken[ben]")
        val cat = newPlayer("Cat", "ExponentPushToken[cat]")
        val id = finishedDrawing(ann, ben, cat, finish = false)

        // Not until it's finished.
        react(cat, id, mapOf("🔥" to 1)).andExpect { status { isConflict() } }
        Thread.sleep(200) // let the "your turn" pushes land, then start counting
        pushes.sent.clear()
        fold(cat, id)
        awaitPushes(2) // "the drawing is done" to Ann and Ben
        pushes.sent.clear()

        // Ann spams: stored capped, and counted as one person. Her 🔥 has more than three times her 😂,
        // so it's a 🔥 vote.
        val annSees = react(ann, id, mapOf("🔥" to 50, "😂" to 2)).andExpect { status { isOk() } }.json()
        assertEquals(listOf("🔥" to 1), annSees["counts"].items().map { it["emoji"].asString() to it["people"].asInt() })
        assertTrue(annSees["counts"].items().all { it["mine"].asBoolean() })

        // Ben and Cat each get one push about it; more taps from Ann don't send more.
        awaitPushes(2)
        assertEquals(setOf("ExponentPushToken[ben]", "ExponentPushToken[cat]"), pushes.sent.map { it.to }.toSet())
        assertEquals("Ann reacted 🔥", pushes.sent.first().title)
        assertEquals(id, pushes.sent.first().data["drawingId"])
        pushes.sent.clear()
        react(ann, id, mapOf("🔥" to 10)).andExpect { status { isOk() } }
        awaitPushes(0)

        // Ben sees the chips and that another artist reacted; his own reaction tells Ann (never
        // told yet) but not Cat, who was told an hour ago.
        clock.now += Duration.ofHours(1)
        val benView = call(ben, GET, "/drawings/$id").json()
        assertEquals(1, benView["reactions"]["counts"][0]["people"].asInt())
        assertFalse(benView["reactions"]["counts"][0]["mine"].asBoolean())
        assertEquals("2026-11-24T12:00:00Z", benView["reactions"]["artistsReactedAt"].asString())
        react(ben, id, mapOf("🔥" to 1, "💩" to 1)).andExpect { status { isOk() } }
        awaitPushes(1)
        assertEquals("ExponentPushToken[ann]", pushes.sent.single().to)
        pushes.sent.clear()

        // After the cooldown, Cat's first reaction reaches both of them again.
        clock.now += Duration.ofHours(4)
        react(cat, id, mapOf("🤔" to 3)).andExpect { status { isOk() } }
        awaitPushes(2)

        // Everyone sees the same chips; the replay has each person's mix, up to 5 each.
        val catView = call(cat, GET, "/drawings/$id").json()
        assertEquals(
            listOf("🔥" to 2, "🤔" to 1, "💩" to 1),
            catView["reactions"]["counts"].items().map { it["emoji"].asString() to it["people"].asInt() },
        )
        assertEquals(5 + 2 + 3, catView["replay"].size())
        // Lists carry the chips but not the replay.
        val listed = call(cat, GET, "/drawings").json().single()
        assertEquals(3, listed["reactions"]["counts"].size())
        assertTrue(listed["replay"].isNull)
    }

    @Test
    fun `each player reacts in one go`() {
        val ann = newPlayer("Ann")
        val ben = newPlayer("Ben")
        val id = finishedDrawing(ann, ben)
        react(ann, id, mapOf("🔥" to 3)).andExpect { status { isOk() } }
        // Still the same visit a few minutes later (full screen and back, a phone call)...
        clock.now += Duration.ofMinutes(5)
        react(ann, id, mapOf("😂" to 2)).andExpect { status { isOk() } }
        // ...but not once the window has passed.
        clock.now += Duration.ofMinutes(6)
        react(ann, id, mapOf("🔥" to 1)).andExpect { status { isConflict() } }
        // Ben hasn't reacted, so he still can, however late.
        clock.now += Duration.ofDays(30)
        react(ben, id, mapOf("👏" to 1)).andExpect { status { isOk() } }
    }

    @Test
    fun `opening a drawing floats up only what's new since I last opened it`() {
        val ann = newPlayer("Ann")
        val ben = newPlayer("Ben")
        val cat = newPlayer("Cat")
        val id = finishedDrawing(ann, ben, cat)
        react(ann, id, mapOf("🔥" to 4)).andExpect { status { isOk() } }
        val catOpened = clock.now
        clock.now += Duration.ofMinutes(1)
        react(ben, id, mapOf("😂" to 2)).andExpect { status { isOk() } }
        react(cat, id, mapOf("💩" to 1)).andExpect { status { isOk() } }

        val view = call(cat, GET, "/drawings/$id?since=$catOpened").json()
        // Ben's reaction is new to Cat; Ann's isn't, and Cat's own never floats up on its own.
        assertEquals(listOf("😂", "😂"), view["replayNew"].items().map { it.asString() })
        assertEquals(4 + 2 + 1, view["replay"].size(), "the replay button plays everyone")
        // Without since (older apps), there's no replayNew.
        assertTrue(call(cat, GET, "/drawings/$id").json()["replayNew"].isNull)
    }

    @Test
    fun `reactions are checked`() {
        val ann = newPlayer("Ann")
        val ben = newPlayer("Ben")
        val id = finishedDrawing(ann, ben)
        react(ann, id, mapOf("🍕" to 1)).andExpect { status { isBadRequest() } }
        react(ann, id, mapOf("🔥" to 101)).andExpect { status { isBadRequest() } }
        react(ann, id, emptyMap()).andExpect { status { isBadRequest() } }
        // Someone who isn't in the drawing can't see it or react (for now: public reactions come later).
        react(newPlayer("Eve"), id, mapOf("🔥" to 1)).andExpect { status { isNotFound() } }
        // An unfinished drawing has no chips.
        val open = call(ann, POST, "/drawings", mapOf("artistCount" to 2)).json()
        assertTrue(open["reactions"].isNull)
    }

    @Test
    fun `reaction chips for many drawings at once, only ones I'm in`() {
        val ann = newPlayer("Ann")
        val ben = newPlayer("Ben")
        val eve = newPlayer("Eve")
        val mine = finishedDrawing(ann, ben)
        val notMine = finishedDrawing(eve, ben)
        react(ben, mine, mapOf("👏" to 2)).andExpect { status { isOk() } }
        val res = call(ann, GET, "/drawings/reactions?ids=$mine,$notMine").json()
        assertEquals(setOf(mine), res.propertyNames().toSet())
        assertEquals("👏", res[mine]["counts"][0]["emoji"].asString())
        assertEquals("2026-11-24T12:00:00Z", res[mine]["artistsReactedAt"].asString())
    }

    @Test
    fun `my drawings come a page at a time, unfinished first`() {
        val ann = newPlayer("Ann")
        val ben = newPlayer("Ben")
        val finished = (1..3).map {
            clock.now += Duration.ofMinutes(1)
            finishedDrawing(ann, ben)
        }
        clock.now += Duration.ofMinutes(1)
        val open = call(ann, POST, "/drawings", mapOf("artistCount" to 2)).json()["id"].asString()

        val pages = mutableListOf<List<String>>()
        var after: String? = null
        do {
            val page = call(ann, GET, "/drawings?limit=2" + (after?.let { "&after=$it" } ?: "")).json().items().map { it["id"].asString() }
            if (page.isNotEmpty()) pages += page
            after = page.lastOrNull()
        } while (page.size == 2)
        assertEquals(listOf(listOf(open, finished[2]), listOf(finished[1], finished[0])), pages)
        // Without a limit, it's the old single list.
        assertEquals(4, call(ann, GET, "/drawings").json().size())
    }

    @Test
    fun `a person's reaction is their top two emojis, and everyone weighs the same`() {
        fun r(p: String, e: String, taps: Int) = ReactionRow("d", p, e, taps, Instant.EPOCH)
        // Ann's third emoji doesn't count; Ben used one emoji, so it gets both his points.
        val rows = listOf(r("ann", "🔥", 9), r("ann", "🤔", 5), r("ann", "😂", 1), r("ben", "💩", 2))
        assertEquals(listOf("🔥", "🤔"), topTwo(rows.filter { it.playerId == "ann" }))
        assertEquals(mapOf("🔥" to 1, "🤔" to 1, "💩" to 2), scoreOf(rows))
        val chips = ReactionSummary.of(rows, "ann", emptySet()).counts
        assertEquals(listOf("🔥" to 1, "🤔" to 1, "💩" to 1), chips.map { it.emoji to it.people })
        assertTrue(chips.filter { it.emoji != "💩" }.all { it.mine })

        // A top emoji with more than three times the second's taps counts alone: 100 🔥 and a stray 💩 is 🔥.
        assertEquals(listOf("🔥"), topTwo(listOf(r("dan", "🔥", 30), r("dan", "💩", 1))))
        assertEquals(mapOf("🔥" to 2), scoreOf(listOf(r("dan", "🔥", 30), r("dan", "💩", 1))))
        assertEquals(listOf("🔥", "💩"), topTwo(listOf(r("dan", "🔥", 3), r("dan", "💩", 1))), "exactly 3x is still mixed")
        assertEquals(listOf("🔥"), topTwo(listOf(r("dan", "🔥", 4), r("dan", "💩", 1))))

        // A three-way tie picks two, and always the same two.
        val tied = listOf(r("cat", "🔥", 3), r("cat", "😂", 3), r("cat", "👏", 3))
        val pick = topTwo(tied)
        assertEquals(2, pick.size)
        repeat(5) { assertEquals(pick, topTwo(tied.shuffled())) }
    }

    @Test
    fun `the replay gives each person up to five, in their own mix`() {
        fun r(p: String, e: String, taps: Int) = ReactionRow("d", p, e, taps, Instant.EPOCH)
        val replay = replayOf(listOf(r("ann", "🔥", 30), r("ann", "😂", 2), r("ben", "💩", 1)))
        assertEquals(6, replay.size)
        assertEquals(4, replay.count { it == "🔥" })
        assertEquals(1, replay.count { it == "😂" })
        assertEquals(1, replay.count { it == "💩" })
        assertNull(replayOf(emptyList()).firstOrNull())
        assertEquals(Reactions.REPLAY_MAX, replayOf((1..20).map { r("p$it", "🔥", 9) }).size)
    }

    private data class TestPlayer(val token: String)

    private fun newPlayer(name: String, push: String? = null): TestPlayer {
        val res = call(null, POST, "/players", mapOf("name" to name)).andExpect { status { isCreated() } }.json()
        val p = TestPlayer(res["token"].asString())
        if (push != null) call(p, PATCH, "/players/me", mapOf("pushToken" to push)).andExpect { status { isOk() } }
        return p
    }

    /** A drawing by [artists] in order, finished unless [finish] is false (then the last hasn't folded). */
    private fun finishedDrawing(vararg artists: TestPlayer, finish: Boolean = true): String {
        val created = call(artists[0], POST, "/drawings", mapOf("artistCount" to artists.size)).json()
        val id = created["id"].asString()
        val code = created["inviteCode"].asString()
        artists.drop(1).forEach { call(it, POST, "/drawings/join", mapOf("code" to code)).andExpect { status { isOk() } } }
        val folding = if (finish) artists.toList() else artists.dropLast(1)
        folding.forEach { fold(it, id) }
        return id
    }

    private fun fold(p: TestPlayer, id: String) {
        call(p, POST, "/drawings/$id/strip", mapOf("strokes" to listOf(stroke))).andExpect { status { isOk() } }
    }

    private fun react(p: TestPlayer, id: String, taps: Map<String, Int>) =
        call(p, POST, "/drawings/$id/reactions", mapOf("taps" to taps))

    private fun call(player: TestPlayer?, method: HttpMethod, path: String, body: Any? = null): ResultActionsDsl =
        mvc.request(method, path) {
            player?.let { header("Authorization", "Bearer ${it.token}") }
            body?.let {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(it)
            }
        }

    private fun ResultActionsDsl.json(): JsonNode = json.readTree(andReturn().response.contentAsString)

    private fun JsonNode.items(): List<JsonNode> = (0 until size()).map { get(it) }

    private fun awaitPushes(count: Int) {
        val deadline = System.currentTimeMillis() + 3_000
        while (pushes.sent.size < count && System.currentTimeMillis() < deadline) Thread.sleep(20)
        Thread.sleep(100)
        assertEquals(count, pushes.sent.size, "pushes: ${pushes.sent}")
    }
}
