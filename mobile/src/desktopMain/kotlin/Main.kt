import androidx.compose.ui.window.*
import androidx.compose.ui.unit.dp
import crew.CrewApp

fun main() = application {
    Window(onCloseRequest = ::exitApplication, title = "Wht D Fork",
        state = rememberWindowState(width = 410.dp, height = 820.dp)) { CrewApp() }
}
