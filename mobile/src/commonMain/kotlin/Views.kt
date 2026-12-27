package crew

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.*

@Composable
private fun Field(label: String, value: String, change: (String) -> Unit) =
    OutlinedTextField(value,change,Modifier.fillMaxWidth(),label = { Text(label) })

private fun money(n: Int) = "₹" + n / 100 + "." + (n % 100).toString().padStart(2,'0')
private val labels = mapOf("accept" to "Accept", "review" to "Request change", "reject" to "Reject",
    "prepare" to "Start cooking", "ready" to "Ready", "cash" to "Cash received",
    "upi" to "Verify UPI", "decline" to "Decline payment", "restore" to "Keep original",
    "cancel" to "Cancel order", "complete" to "Handed over")

@Composable
fun Tickets(board: Board, history: Boolean, submit: Submit) {
    val tickets = board.tickets.filter { (it.status in listOf("completed","rejected")) == history }
    Text(board.day + "   •   " + tickets.size + " tickets")
    if (tickets.isEmpty()) Title("All clear")
    tickets.forEach { ticket -> key(ticket) {
        Panel {
            Title("#" + ticket.number + "  ·  " + ticket.status)
            Text(ticket.notes)
            ticket.lines.forEach { Text(it,style = MaterialTheme.typography.titleMedium) }
            if (board.role in listOf(Role.cashier,Role.owner)) {
                HorizontalDivider()
                Text(money(ticket.paise) + if (ticket.paid) "  ·  Paid" else "  ·  Unpaid")
                var contact by remember { mutableStateOf("") }
                if (contact.isBlank()) TextButton({ submit { contact = this.contact(ticket.id) } }) { Text("Show contact") }
                else Text(contact)
            }
            if (board.role != Role.display) {
                val choices = buildList {
                    if (ticket.status !in listOf("pending","review","rejected")) add("KOT")
                    if (board.role != Role.cook && ticket.status != "rejected")
                        add(if (ticket.paid) "Receipt" else "Slip")
                }
                var paper by remember { mutableStateOf("") }
                if (choices.isNotEmpty()) {
                    Choices(choices,paper) { paper = if (it == paper) "" else it }
                    if (paper.isNotBlank()) {
                        Text("WHT D FORK · $paper preview")
                        Text(ticket.number + " · " + ticket.notes)
                        ticket.lines.forEachIndexed { i,line ->
                            Text(if (paper=="KOT") line else line + "   " + money(ticket.amounts[i]))
                        }
                        if (paper!="KOT") Text(money(ticket.paise) +
                            if (ticket.paid) " paid by " + ticket.method else " due at counter")
                    }
                }
            }
            var selected by remember { mutableStateOf("") }
            var value by remember { mutableStateOf("") }
            if (selected.isEmpty()) {
                ticket.options(board.role).forEach { action ->
                    Action(labels.getValue(action)) { selected = action; value = "" }
                }
            } else {
                val reason = selected in listOf("reject","review","decline")
                Text(when (selected) {
                    "restore","cancel" -> "Did the customer agree?"
                    "upi" -> "Confirm credit in merchant history."
                    else -> labels.getValue(selected) + "?"
                })
                if (reason || selected=="upi") Field(if (reason) "Reason" else "Merchant transaction ID",value) { value = it }
                val valid = when {
                    reason -> value.trim().length in 1..160
                    selected=="upi" -> value.matches(Regex("[A-Za-z0-9]{6,40}"))
                    else -> true
                }
                Action("Confirm",valid) {
                    val action = selected
                    selected = ""
                    submit { change(ticket,action,value.trim()) }
                }
                TextButton({ selected = "" }) { Text("Go back") }
            }
        }
    } }
}

@Composable
fun Team(members: List<JsonObject>, submit: Submit) {
    members.forEach { member ->
        Panel {
            val state = member.field("status")
            Title(member.field("email"))
            Text(member.field("role") + " · " + state)
            if (state in listOf("pending","suspended")) {
                Role.entries.filter { it != Role.owner }.forEach { role ->
                    Action("Approve as $role") { submit { manage(member,"approve",role) } }
                }
            }
            if (state=="active") Action("Pause") { submit { manage(member,"pause",null) } }
            if (state=="paused") Action("Resume") { submit { manage(member,"resume",null) } }
            if (state!="suspended") Action("Suspend") { submit { manage(member,"suspend",null) } }
        }
    }
}

@Composable
private fun fields(keys: List<String>, initial: Map<String,String> = emptyMap()): Map<String,String> {
    var data by remember(keys,initial) { mutableStateOf(keys.associateWith { initial[it].orEmpty() }) }
    keys.forEach { name -> Field(name,data.getValue(name)) { data = data + (name to it) } }
    return data
}

@Composable
fun Sales(report: JsonObject, board: Board, submit: Submit) {
    Panel {
        Title("Verified sales")
        Text(board.day + " · IST")
        val totals = report.getValue("totals").jsonObject
        for (method in listOf("cash","upi")) Text(method.uppercase() + "   " + money(totals.field(method).toInt()))
        report.rows("payments").forEach {
            Text(it.field("orderId") + " · " + it.field("method") + " " + money(it.field("paise").toInt()) + " " + it.field("ref"))
        }
    }
    if (board.role != Role.owner) return
    Panel {
        Title("Stock")
        report.rows("usage").forEach { Text(it.field("sku") + " · used " + it.field("units")) }
        report.rows("counts").forEach {
            Text(it.field("sku") + " · closing " + it.field("closing") + " · expected " +
                it.field("expected") + " · variance " + it.field("variance"))
        }
        report.getValue("recipes").jsonObject.forEach { (product, recipe) -> Text("$product · $recipe") }
        var mode by remember { mutableStateOf("Count") }
        Choices(listOf("Count","Recipe"),mode) { mode = it }
        val numbers = if (mode=="Count") listOf("opening","received","waste","closing") else listOf("units")
        val data = fields((if (mode=="Count") listOf("sku") else listOf("sku","product")) + numbers)
        val valid = data.values.none(String::isBlank) && numbers.all {
            (data.getValue(it).toIntOrNull() ?: -1) in 0..1000000
        }
        Action("Save " + mode.lowercase(), valid) {
            submit { stock(data.getValue("sku"),numbers.associateWith { data.getValue(it).toInt() },data["product"]) }
        }
    }
}

@Composable
fun Editor(screen: String, site: Site, submit: Submit) {
    when (screen) {
        "Overview" -> {
            Panel {
                Title("Website overview")
                Text(site.pages.size.toString() + " menu pages")
                Text(if (site.moment["isActive"]=="true") "Moment active" else "Moment off")
                Text(site.settings["announcement"].orEmpty())
            }
            Panel {
                if (site.events.isEmpty()) { Text("Activity unavailable"); return@Panel }
                Title("Sample activity")
                var period by remember { mutableStateOf("Today") }
                Choices(periods,period) { period = it }
                site.events.getValue(period).forEach { (name,n) -> Text("$name   $n") }
            }
        }
        "Offer","Restaurant" -> Panel {
            Title(if (screen=="Offer") "Today’s offer" else "Restaurant details")
            val data = fields(if (screen=="Offer") listOf("announcement") else restaurant,site.settings)
            Action("Save preview") { submit { edit(Edit.Settings(data)) } }
        }
        "Menu" -> {
            var pages by remember(site.pages) { mutableStateOf(site.pages) }
            pages.forEachIndexed { index, page -> key(page.id) {
                Panel {
                    Title("Page " + (index+1))
                    fun replace(p: Page) { pages = pages.map { if (it.id == p.id) p else it } }
                    Field("Title",page.title) { replace(page.copy(title = it)) }
                    Field("Image URL",page.url) { replace(page.copy(url = it)) }
                    Row {
                        if (index > 0) TextButton({ pages = pages.toMutableList().apply { add(index-1,removeAt(index)) } }) { Text("Move up") }
                        TextButton({ pages = pages - page }) { Text("Remove") }
                    }
                }
            } }
            Action("Add page",pages.size < 10) {
                val id = (1..10).first { n -> pages.none { it.id == n.toString() } }
                pages = pages + Page(id.toString(),"","")
            }
            Action("Save menu") { submit { edit(Edit.Pages(pages)) } }
        }
        "Moments" -> Panel {
            Title("Welcome moment")
            val data = fields(momentKeys,site.moment)
            var all by remember { mutableStateOf(site.moment["appliedToAllPages"]=="true") }
            Row { Checkbox(all,{ all = it }); Text("All pages") }
            Text(data["title"].orEmpty(), style = MaterialTheme.typography.titleLarge)
            Text(data["subtitle"].orEmpty())
            Action("Save and activate",(data["duration"]?.toIntOrNull() ?: 0)>0) {
                submit { edit(Edit.Moment(data + mapOf("isActive" to "true","appliedToAllPages" to all.toString()))) }
            }
            Action("Deactivate") { submit { edit(Edit.Moment(mapOf("isActive" to "false"))) } }
        }
    }
}
