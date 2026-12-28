import androidx.compose.ui.window.ComposeUIViewController
import crew.CrewApp

fun controller(alerts: crew.Alerts) = ComposeUIViewController { CrewApp(alerts = alerts) }
