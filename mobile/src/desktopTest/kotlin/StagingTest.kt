package crew

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Rule
import org.junit.Test
import kotlin.test.*

private const val projectId = "demo-crew-staging"
private const val nativeId = "1:42:android:abc123"
private const val root = "projects/$projectId/databases/(default)/documents"
private const val host = "https://firestore.googleapis.com/v1/$root"
private const val cafe = "https://asia-south1-$projectId.cloudfunctions.net/cafe/staff"

private class TestAuth : NativeAuth {
    override val project = projectId
    override val appId = nativeId
    var signed = false
    var editor = true
    var uid = "sample"
    var expires = 2000L
    var refreshed = 0
    var missing = false
    override suspend fun signIn(email: String, password: String) {
        guard(email == "staff@example.invalid" && password == "sample")
        signed = true
    }
    override fun signOut() { signed = false }
    override suspend fun token(forceRefresh: Boolean): NativeToken? {
        if (!signed || missing) return null
        if (forceRefresh) { refreshed++; expires = 50000L }
        return NativeToken(uid,project,"id-$refreshed",100,expires,true,editor,false)
    }
}
private class Proof : Attestation {
    override val appId = nativeId
    var value: String? = "app"
    override suspend fun token(forceRefresh: Boolean) = value
}

class StagingTest {
    @get:Rule val ui = createComposeRule()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1",0),0)
    private val seen = CopyOnWriteArrayList<String>()
    private val requests = CopyOnWriteArrayList<JsonObject>()
    private val auth = TestAuth()
    private val check = Proof()
    private var time = 100L
    private var role = "cook"
    private var code = 200
    private var protectedCode = 200
    private var commitCode = 200
    private var validId = "id-0"
    private var validApp = "app"
    private val config = Staging(projectId,nativeId,true)
    private val http = OkExchange(OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val url = request.url.toString()
        seen.add(url)
        // Redirect only in the test process, before DNS or TLS. No external requests.
        chain.proceed(request.newBuilder().url("http://127.0.0.1:" + server.address.port +
            request.url.encodedPath + (request.url.encodedQuery?.let { "?$it" } ?: "")).build())
    })
    private val login = StagingLogin(config,auth,check,http) { time }
    private suspend fun enter(portal: Portal = Portal.Staff) = login.login(portal,"staff@example.invalid","sample")

    init {
        server.createContext("/") { exchange ->
            exchange.use {
                val path = it.requestURI.path
                val text = it.requestBody.reader().readText()
                val body = Json.parseToJsonElement(text.ifBlank { "{}" }).jsonObject
                requests.add(body)
                var status = code
                val data = when {
                    it.requestHeaders.getFirst("Authorization") != "Bearer $validId" ||
                        it.requestHeaders.getFirst("X-Firebase-AppCheck") != validApp -> {
                        status = 403; "{}"
                    }
                    path == "/cafe/staff" -> when (body.field("action")) {
                        "access" -> """{"status":"active","role":"$role"}"""
                        "board" -> """{"day":"2026-12-26","role":"$role","orders":[{"id":"sample","orderId":"S1","status":"pending","items":[]}]}"""
                        "accept" -> """{"ok":true}"""
                        else -> { status = 403; "{}" }
                    }
                    path.endsWith("/customerEvents") -> { status = protectedCode; "{}" }
                    path.endsWith("/site_settings") ->
                        """{"name":"$root/settings/site_settings","updateTime":"2026-01-01T00:00:00Z","fields":{"announcement":{"stringValue":"Soup"}}}"""
                    path.endsWith("/dynamic_cards") ->
                        """{"name":"$root/menu/dynamic_cards","updateTime":"2026-01-01T00:00:01Z","fields":{"pages":{"arrayValue":{"values":[{"mapValue":{"fields":{"id":{"stringValue":"p"},"title":{"stringValue":"Tea"}}}}]}}}}"""
                    path.endsWith("/moments") ->
                        """{"documents":[{"name":"$root/moments/greeting","updateTime":"2026-01-01T00:00:02Z","fields":{"isActive":{"booleanValue":true}}}]}"""
                    path.endsWith(":commit") -> {
                        status = commitCode
                        """{"commitTime":"2026-01-01T00:00:03Z","writeResults":[{}]}"""
                    }
                    else -> { status = 404; "{}" }
                }
                if (status == 307) it.responseHeaders.add("Location","/unexpected")
                if (status == 503) it.responseHeaders.add("Retry-After","0")
                it.sendResponseHeaders(status,data.toByteArray().size.toLong())
                it.responseBody.write(data.toByteArray())
            }
        }
        server.start()
    }
    @After fun stop() = server.stop(0)

    @Test fun configurationAndCredentials() = runBlocking {
        assertFailsWith<Denied> { Staging("demo-prod",nativeId) }
        assertFailsWith<Denied> { Staging(projectId,"1:42:web:abcd") }
        for (disabled in listOf(null,Staging(projectId,nativeId),Staging("other-staging",nativeId,true))) {
            assertFailsWith<Denied> {
                StagingLogin(disabled,auth,check,http) { time }.login(Portal.Staff,"staff@example.invalid","sample")
            }
        }
        assertFailsWith<Denied> { login.login(Portal.Staff,"staff@example.invalid","wrong") }
        auth.missing = true
        assertFailsWith<Denied> { enter() }
        auth.missing = false
        check.value = null
        assertFailsWith<Denied> { enter() }
        assertTrue(seen.isEmpty())
    }

    @Test fun refreshAndRevocation() = runBlocking {
        val s = enter()
        auth.expires = 130
        validId = "id-1"
        validApp = "renewed"
        check.value = "renewed"
        val ticket = s.board().tickets.single()
        assertEquals(1,auth.refreshed)
        s.change(ticket,"accept","")
        assertEquals("sample",requests.last().field("id"))
        assertEquals(listOf("access","board","accept"),requests.map { it.field("action") })
        assertTrue(seen.all { it == cafe })
        code = 401
        assertFailsWith<Denied> { s.board() }
        code = 200
        assertFailsWith<Denied> { s.board() }
        assertFalse(auth.signed)
        assertEquals(4,seen.size)
    }

    @Test fun shiftAndIdentity() = runBlocking {
        val s = enter()
        time += 43200
        assertFailsWith<Denied> { s.board() }
        time = 100
        val other = enter()
        auth.uid = "changed"
        assertFailsWith<Denied> { other.board() }
        assertEquals(2,seen.size)
    }

    @Test fun roleAndAttestation() = runBlocking {
        role = "owner"
        assertFailsWith<Denied> { enter() }
        role = "display"
        val s = enter()
        assertFailsWith<Denied> { s.team() }
        role = "cook"
        assertFailsWith<Denied> { s.board() }
        assertFalse(auth.signed)
        check.value = "invalid"
        assertFailsWith<Denied> { enter() }
        assertFalse(auth.signed)
    }

    @Test fun noReplay() = runBlocking {
        val s = enter()
        val t = s.board().tickets.single()
        for (status in listOf(307,503,409)) {
            code = status
            val n = requests.size
            if (code == 409) assertFailsWith<Conflict> { s.change(t,"accept","") }
            else assertFailsWith<Offline> { s.change(t,"accept","") }
            assertEquals(n+1,requests.size)
        }
    }

    @Test fun editorProtection() = runBlocking {
        auth.editor = false
        assertFailsWith<Denied> { enter(Portal.Admin) }
        assertTrue(seen.isEmpty())
        auth.editor = true
        protectedCode = 403
        assertFailsWith<Denied> { enter(Portal.Admin) }
        assertEquals(1,seen.size)
        assertTrue(seen.single().startsWith("$host/customerEvents?"))
    }

    @Test fun documentsAndStaleWrites() = runBlocking {
        val s = enter(Portal.Admin)
        val site = s.site()
        assertEquals("Soup",site.settings["announcement"])
        assertEquals("Tea",site.pages.single().title)
        assertEquals("true",site.moment["isActive"])
        val edit = Edit.Settings(mapOf("announcement" to "New"))
        s.edit(edit)
        val write = requests.last().rows("writes").single()
        assertEquals("$host:commit",seen.last())
        assertEquals("2026-01-01T00:00:00Z",write.getValue("currentDocument").jsonObject.field("updateTime"))
        assertEquals("REQUEST_TIME",write.rows("updateTransforms").single().field("setToServerValue"))
        val update = write.getValue("update").jsonObject
        assertEquals("$root/settings/site_settings",update.field("name"))
        assertEquals("New",update.getValue("fields").jsonObject.getValue("announcement").jsonObject.field("stringValue"))
        s.site()
        s.edit(Edit.Pages(site.pages))
        assertEquals("$root/menu/dynamic_cards",requests.last().rows("writes").single().getValue("update").jsonObject.field("name"))
        s.site()
        commitCode = 412
        assertFailsWith<Conflict> { s.edit(Edit.Moment(mapOf("isActive" to "false"))) }
        assertEquals("$root/moments/greeting",requests.last().rows("writes").single().getValue("update").jsonObject.field("name"))
        val n = seen.size
        assertFailsWith<Conflict> { s.edit(edit) }
        assertEquals(n,seen.size)
        s.site()
        commitCode = 403
        assertFailsWith<Denied> { s.edit(edit) }
        assertFalse(auth.signed)
    }

    @Test fun stagedEntry() {
        ui.setContent { CrewApp(login) }
        ui.onNodeWithText("Sign in as owner").assertDoesNotExist()
        ui.onAllNodes(hasSetTextAction())[0].performTextInput("staff@example.invalid")
        ui.onAllNodes(hasSetTextAction())[1].performTextInput("sample")
        ui.onNodeWithText("Sign in").performClick()
        ui.waitUntil(10000) { ui.onAllNodesWithText("Accept").fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithText("Sign out").performClick()
        ui.waitForIdle()
        assertFalse(auth.signed)
    }
}
