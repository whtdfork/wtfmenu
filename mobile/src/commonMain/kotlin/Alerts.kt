package crew

interface Alerts {
    fun request(result: (Boolean) -> Unit)
    fun post(sample: Boolean): Boolean
    fun clear()
}

val alertRoles = setOf(Role.cook, Role.display, Role.cashier)

class TicketTracker {
    private val seen = mutableSetOf<String>()
    private var role: Role? = null
    fun reset() { seen.clear(); role = null }
    fun update(board: Board): Boolean {
        val baseline = role != board.role
        if (baseline) { reset(); role = board.role }
        var notify = false
        for (ticket in board.tickets) {
            if (ticket.id.isBlank() || !seen.add(ticket.id) || baseline) continue
            val eligible = when (board.role) {
                Role.cook, Role.display -> ticket.status == "pending"
                Role.cashier -> ticket.status in listOf("accepted","review","ready")
                Role.owner -> false
            }
            if (eligible) notify = true
        }
        return notify
    }
}
