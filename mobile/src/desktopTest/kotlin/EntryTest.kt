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
    @Test fun ownerAndDisplay() {
        ui.setContent { CrewApp() }
        click("Sign in as display")
        ui.onNodeWithText("Accept").assertDoesNotExist()
        ui.onNodeWithText("Sales").assertDoesNotExist()
        click("Sign out")
        click("Sign in as owner")
        click("Team")
        click("Approve as cook")
        click("Pause")
        click("Resume")
        ui.onNodeWithText("cook · active").assertExists()
        click("Sales")
        ui.onNodeWithText("Stock").assertExists()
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
