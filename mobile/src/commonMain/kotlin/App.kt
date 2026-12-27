package crew

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import kotlin.time.TimeSource

private val cream = Color(0xFFFFF4DB)
private val gold = Color(0xFFFFDC94)
private val pine = Color(0xFF102E24)
private val palette = darkColorScheme(primary = gold, onPrimary = pine,
    background = pine, onBackground = cream, surface = pine, onSurface = cream,
    surfaceVariant = Color(0xFF204638), onSurfaceVariant = cream)

@Composable
fun Panel(content: @Composable ColumnScope.() -> Unit) {
    Surface(color = palette.surfaceVariant, shape = MaterialTheme.shapes.large) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp),
            content = content)
    }
}

@Composable
fun Title(text: String) = Text(text, style = MaterialTheme.typography.headlineSmall,
    fontFamily = FontFamily.Serif, color = gold)

@Composable
fun Action(label: String, enabled: Boolean = true, click: () -> Unit) {
    Button(click, Modifier.fillMaxWidth(), enabled = enabled) { Text(label) }
}

@Composable
fun Choices(labels: List<String>, selected: String, choose: (String) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        labels.forEach { FilterChip(selected == it, { choose(it) }, { Text(it) }) }
    }
}

typealias Submit = (suspend Session.() -> Unit) -> Unit

@Composable
fun CrewApp(staging: StagingLogin? = null) {
    val api = remember(staging) { if (staging == null) Preview() else null }
    val clock = remember { TimeSource.Monotonic.markNow() }
    fun now() = 1L + clock.elapsedNow().inWholeSeconds
    var session by remember { mutableStateOf<Session?>(null) }
    var portal by remember { mutableStateOf(Portal.Staff) }
    var screen by remember { mutableStateOf("Orders") }
    var board by remember { mutableStateOf<Board?>(null) }
    var site by remember { mutableStateOf<Site?>(null) }
    var team by remember { mutableStateOf(listOf<JsonObject>()) }
    var report by remember { mutableStateOf<JsonObject?>(null) }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var offline by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun exit(message: String = "") {
        session?.close()
        session = null; board = null; site = null; team = emptyList(); report = null
        offline = false; error = message
    }
    fun run(open: suspend () -> Session, operation: suspend Session.() -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            var opened: Session? = null
            try {
                error = ""
                val s = open()
                opened = s
                s.operation()
                if (portal == Portal.Admin) site = s.site()
                else {
                    val latest = s.board()
                    board = latest
                    if (screen == "Team") team = s.team()
                    if (screen == "Sales") report = s.report(latest.day)
                }
                s.validate()
                session = s; offline = false
            } catch (e: CancellationException) { throw e }
              catch (e: Denied) { exit(e.detail) }
              catch (e: Conflict) {
                offline = session != null
                error = "Request rejected or stale. Refresh and check the current record."
              } catch (e: Offline) {
                offline = session != null
                error = "Connection lost. Refresh before making changes. Nothing is queued."
              } catch (e: Exception) {
                println("Crew • request failed • " + e::class.simpleName)
                exit("Could not verify the response. Sign in again.")
              } finally {
                if (opened !== session) opened?.close()
                busy = false
            }
        }
    }
    DisposableEffect(staging) {
        onDispose { session?.close() }
    }
    val active = session
    LaunchedEffect(active) {
        if (active != null) while (true) {
            delay(1000)
            try { active.validate() } catch (e: Denied) { exit(e.detail); break }
        }
    }
    MaterialTheme(colorScheme = palette) {
        Surface(Modifier.fillMaxSize(), color = pine) {
            Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Title("Wht D Fork")
                        Text((if (staging == null) "PREVIEW   /   " else "STAGING   /   ") + (board?.role?.name ?: portal.name).uppercase(),
                            style = MaterialTheme.typography.labelMedium)
                    }
                    if (active != null) TextButton({ exit() }, enabled = !busy) { Text("Sign out") }
                }
                HorizontalDivider()
                if (error.isNotEmpty()) Text(error, color = palette.error)
                when {
                    busy -> LinearProgressIndicator(Modifier.fillMaxWidth())
                    active == null -> Column(Modifier.verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        Spacer(Modifier.height(12.dp))
                        Title("Start your shift")
                        Text(if (staging == null) "Practice with sample accounts. Changes stay here until you close the app."
                            else "Authorized staging accounts only. Use synthetic data.")
                        Choices(listOf("Staff","Admin"),portal.name) { portal = Portal.valueOf(it); error = "" }
                        Panel {
                            Text(if (portal == Portal.Admin) "Website access" else "Staff login")
                            if (staging != null) {
                                var email by remember(portal) { mutableStateOf("") }
                                var password by remember(portal) { mutableStateOf("") }
                                OutlinedTextField(email,{ email = it },singleLine = true,label = { Text("Email") })
                                OutlinedTextField(password,{ password = it },singleLine = true,
                                    visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                                        keyboardType = androidx.compose.ui.text.input.KeyboardType.Password),
                                    label = { Text("Password") })
                                Action("Sign in",email.isNotBlank() && password.isNotBlank()) {
                                    val secret = password
                                    password = ""
                                    screen = if (portal == Portal.Admin) "Overview" else "Orders"
                                    run({ staging.login(portal,email.trim(),secret) }) {}
                                }
                                return@Panel
                            }
                            val people = if (portal == Portal.Admin) listOf("editor","owner")
                                else listOf("cook","cashier","display","owner","pending")
                            people.forEach { user ->
                                Action("Sign in as " + user) {
                                    screen = if (portal == Portal.Admin) "Overview" else "Orders"
                                    val auth = Identity("demo-$user","fixture",true,now(),user=="editor",user=="owner")
                                    run({ Session(checkNotNull(api), api, auth, now = ::now) }) { start(portal) }
                                }
                            }
                        }
                        Text("Owner access alone cannot edit the website.")
                    }
                    offline -> Action("Reconnect") { api?.online = true; run({ active }) {} }
                    else -> {
                        val submit: Submit = { run({ active },it) }
                        val sections = when (board?.role) {
                            Role.owner -> listOf("Orders","History","Sales","Team")
                            Role.cashier -> listOf("Orders","History","Sales")
                            Role.cook,Role.display -> listOf("Orders")
                            null -> listOf("Overview","Offer","Restaurant","Menu","Moments")
                        }
                        Choices(sections,screen) { screen = it; submit {} }
                        key(screen) {
                            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()),
                                verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                when (screen) {
                                    "Orders","History" -> Tickets(board!!,screen=="History",submit)
                                    "Team" -> Team(team,submit)
                                    "Sales" -> Sales(report!!,board!!,submit)
                                    else -> Editor(screen,site!!,submit)
                                }
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            TextButton({ submit {} }) { Text("Refresh") }
                            if (api != null) TextButton({ api.online = false; submit {} }) { Text("Test offline") }
                        }
                    }
                }
            }
        }
    }
}
