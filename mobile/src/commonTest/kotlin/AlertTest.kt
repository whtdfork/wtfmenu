package crew

import kotlin.test.*

class AlertTest {
    @Test fun baselineAndRoles() {
        val tracker = TicketTracker()
        fun update(role: Role, id: String, status: String = "pending") =
            tracker.update(Board("today",role,listOf(Ticket(id,id,status,false,0,emptyList(),"","",emptyList()))))
        for (role in Role.entries) {
            assertFalse(update(role,"old"))
            assertEquals(role == Role.cook || role == Role.display,update(role,"new"))
            assertFalse(update(role,"new"))
            assertEquals(role == Role.cashier,update(role,"cash","accepted"))
            assertFalse(update(role,"cash","ready"))
            assertFalse(update(role,"past","completed"))
            tracker.reset()
            assertFalse(update(role,"new"))
        }
    }
}
