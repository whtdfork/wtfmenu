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
    private fun login(user: String, secret: String = "demo1234") {
        ui.onAllNodes(hasSetTextAction())[0].performTextReplacement("$user@example.invalid")
        ui.onAllNodes(hasSetTextAction())[1].performTextReplacement(secret)
        click("Sign in to preview")
        ui.mainClock.advanceTimeBy(500)
        ui.waitForIdle()
    }
    @Test fun ownerAndDisplay() {
        ui.setContent { CrewApp() }
        login("display")
        ui.onNodeWithText("Accept").assertDoesNotExist()
        ui.onNodeWithText("Sales").assertDoesNotExist()
        click("Sign out")
        login("owner")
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
        login("cook","wrong")
        ui.onNodeWithText("Incorrect sample email or password.").assertExists()
        login("cook")
        ui.onNodeWithText("Team").assertDoesNotExist()
        click("Accept")
        click("Confirm")
        ui.onNodeWithText("#D-100  ·  accepted").assertExists()
        click("Test offline")
        click("Reconnect")
        click("Sign out")
        click("Admin")
        login("owner")
        ui.onNodeWithText("Overview").assertDoesNotExist()
        login("editor")
        click("Offer")
        ui.onNode(hasSetTextAction()).performTextReplacement("Soup today")
        click("Save preview")
        click("Overview")
        ui.onNodeWithText("Soup today").assertExists()
    }
}
