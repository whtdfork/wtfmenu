package crew

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import org.junit.Rule
import org.junit.Test

class EntryTest {
    @get:Rule val ui = createComposeRule()
    private fun click(label: String) {
        ui.onNodeWithText(label).performClick()
        ui.waitForIdle()
    }
    @Test fun shift() {
        ui.setContent { CrewApp() }
        click("Sign in as cook")
        ui.onNodeWithText("Team").assertDoesNotExist()
        click("Accept")
        click("Confirm")
        ui.onNodeWithText("#D-100  ·  accepted").assertExists()
        click("Test offline")
        click("Reconnect")
        click("Sign out")
        click("Admin")
        click("Sign in as owner")
        ui.onNodeWithText("Overview").assertDoesNotExist()
        click("Sign in as editor")
        click("Offer")
        ui.onNode(hasSetTextAction()).performTextReplacement("Soup today")
        click("Save preview")
        click("Overview")
        ui.onNodeWithText("Soup today").assertExists()
    }
}
