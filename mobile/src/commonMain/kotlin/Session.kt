package crew

import kotlinx.serialization.json.*

enum class Role { cook, cashier, display, owner }
enum class Portal { Staff, Admin }
class Denied(val detail: String = "Access denied. Sign in again.") : Exception(detail)
class Offline : Exception()
fun guard(ok: Boolean, why: String = "Access denied. Sign in again.") {
    if (!ok) throw Denied(why)
}

// Identity adapters must source these fields from Firebase, never from a chosen portal.
class Identity(val token: String, val check: String, val verified: Boolean,
               val authTime: Long, val editor: Boolean, val secondFactor: Boolean) {
    fun validate(now: Long) {
        guard(token.isNotBlank() && check.isNotBlank() && verified)
        guard(authTime > 0 && now - authTime in 0L until 43200L, "Shift ended. Sign in again.")
    }
}

interface StaffTransport {
    suspend fun post(path: String, headers: Map<String, String>, body: String): Pair<Int, String>
}

data class Page(val id: String, val title: String, val url: String,
                val storagePath: String = "", val uploadedBy: String = "", val uploadedAt: String = "")
data class Site(val settings: Map<String, String>, val pages: List<Page>,
                val moment: Map<String, String>, val events: Map<String, Map<String, Int>>)
sealed interface Edit {
    data class Settings(val fields: Map<String, String>) : Edit
    data class Pages(val pages: List<Page>) : Edit
    data class Moment(val fields: Map<String, String>) : Edit
}
interface Website {
    // A protected read must succeed before showing the editor. Public settings are insufficient.
    suspend fun read(identity: Identity): Site
    suspend fun save(identity: Identity, edit: Edit)
}

fun JsonObject.field(name: String) = get(name)?.jsonPrimitive?.contentOrNull.orEmpty()
fun JsonObject.rows(name: String) = getValue(name).jsonArray.map { it.jsonObject }
data class Ticket(val id: String, val number: String, val status: String, val paid: Boolean,
                  val paise: Int, val lines: List<String>, val notes: String,
                  val method: String, val amounts: List<Int>) {
    fun options(role: Role) = buildList {
        if (role == Role.display) return@buildList
        if (role != Role.cashier) when (status) {
            "pending" -> addAll(listOf("accept", "review", "reject"))
            "accepted" -> add("prepare")
            "preparing" -> add("ready")
        }
        if (role != Role.cook) {
            if (status == "review") addAll(listOf("restore", "cancel"))
            if (!paid && status in listOf("accepted","preparing","ready"))
                addAll(listOf("cash", "upi", "decline"))
            if (paid && status == "ready") add("complete")
        }
    }
}
data class Board(val day: String, val role: Role, val tickets: List<Ticket>)

class Session(private val staff: StaffTransport, private val web: Website,
              private val identity: Identity,
              private val onClose: () -> Unit = {}, private val checkActive: () -> Unit = {}, private val now: () -> Long) {
    private var closed = false
    private var role: Role? = null
    private var admin = false
    fun close() {
        if (closed) return
        closed = true; role = null; admin = false
        onClose()
    }
    fun validate() {
        guard(!closed)
        try {
            checkActive()
            identity.validate(now())
        } catch (e: Denied) {
            close()
            throw e
        }
    }
    private suspend fun call(action: String, fields: JsonObjectBuilder.() -> Unit = {}): JsonObject {
        validate()
        val request = buildJsonObject { put("action", action); fields() }
        val (status, body) = staff.post("/staff", mapOf(
            "Authorization" to "Bearer " + identity.token,
            "X-Firebase-AppCheck" to identity.check,
            "Content-Type" to "application/json"
        ), request.toString())
        validate()
        if (status == 401 || status == 403) { close(); throw Denied() }
        if (status != 200) throw Offline()
        return Json.parseToJsonElement(body).jsonObject
    }
    suspend fun start(portal: Portal) {
        validate()
        guard(role == null && !admin)
        if (portal == Portal.Admin) {
            guard(identity.editor)
            web.read(identity)
            validate()
            admin = true
        } else {
            val access = call("access")
            val state = access.field("status")
            guard(state == "active", when (state) {
                "pending" -> "Awaiting owner approval."
                "paused", "suspended" -> "Access paused or suspended. Contact the owner."
                "enroll" -> "Complete authenticator setup on the staff website."
                else -> "Restricted account."
            })
            val granted = Role.entries.singleOrNull { it.name == access.field("role") } ?: throw Denied()
            guard(granted != Role.owner || identity.secondFactor)
            role = granted
        }
    }
    suspend fun site(): Site {
        validate(); guard(admin)
        return web.read(identity).also { validate() }
    }
    suspend fun edit(change: Edit) {
        validate(); guard(admin)
        web.save(identity, change)
    }
    suspend fun board(): Board {
        val current = role ?: throw Denied()
        val result = call("board")
        if (result.field("role") != current.name) { close(); throw Denied() }
        val sales = current == Role.owner || current == Role.cashier
        return Board(result.field("day"), current, result.rows("orders").map { o ->
            Ticket(o.field("id"), o.field("orderId"), o.field("status"),
                sales && o.field("paid") == "true", if (sales) o.field("paise").toInt() else 0,
                o.rows("items").map { it.field("quantity") + " × " + it.field("category") + " · " + it.field("name") },
                listOf("mode","table","notes","reason","paymentIssue").map(o::field).filter(String::isNotBlank).joinToString(" · "),
                if (sales) o.field("method") else "",
                if (sales) o.rows("items").map { it.field("unitPaise").toInt() * it.field("quantity").toInt() } else emptyList())
        })
    }
    suspend fun change(ticket: Ticket, option: String, value: String) {
        guard(option in ticket.options(role ?: throw Denied()))
        val payment = option in listOf("cash","upi")
        val result = call(if (payment) "verify" else option) {
            put("id", ticket.id)
            if (payment) putJsonObject("payment") {
                put("method", option); put("paise", ticket.paise)
                if (option == "upi") put("ref", value)
            }
            if (option in listOf("reject","review","decline")) put("reason", value)
        }
        guard(result.field("ok") == "true")
    }
    // Only use with an authorized native FCM registration. The backend has one slot per user.
    suspend fun registerAlerts(token: String?) {
        guard(role in alertRoles && (token == null || token.length in 32..4096))
        guard(call("alerts") { put("token", token) }.field("ok") == "true")
    }

    suspend fun contact(id: String): String {
        guard(role == Role.owner || role == Role.cashier)
        return call("contact") { put("id", id) }.field("phone")
    }
    suspend fun report(day: String): JsonObject {
        guard(role == Role.owner || role == Role.cashier)
        return call("report") { put("day", day) }
    }
    suspend fun team(): List<JsonObject> {
        guard(role == Role.owner)
        return call("team").rows("members")
    }
    suspend fun manage(member: JsonObject, action: String, assign: Role?) {
        guard(role == Role.owner && action in listOf("approve","resume","pause","suspend"))
        guard(assign != Role.owner && (action == "approve") == (assign != null))
        guard(call(action) {
            put("uid", member.field("uid")); put("revision", member.field("revision").toInt())
            assign?.let { put("role", it.name) }
        }.field("ok") == "true")
    }
    suspend fun stock(sku: String, values: Map<String, Int>, product: String?) {
        guard(role == Role.owner)
        val recipe = product != null
        guard(values.keys == if (recipe) setOf("units") else setOf("opening","received","waste","closing"))
        call(if (recipe) "recipe" else "count") {
            put("sku", sku)
            if (product != null) put("product", product)
            values.forEach { (k,v) -> put(k,v) }
        }
    }
}
