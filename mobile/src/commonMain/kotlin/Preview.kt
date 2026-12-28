package crew

import kotlinx.serialization.json.*

val restaurant = listOf("address","phone","email","whatsappNumber","mapUrl","Instagram","Facebook","YouTube")
val momentKeys = listOf("title","subtitle","theme","duration","imageUrl","audioUrl","lottieUrl","appliedPages")

// In-memory test double. Never issue these tokens to any network adapter.
class Preview : StaffTransport, Website {
    var online = true
    var revoked = false
    private var site = Site(mapOf("announcement" to "Fresh momos until 6 pm"),
        listOf(Page("1","Lunch",""),Page("2","Drinks","")),
        mapOf("title" to "Welcome to Wht D Fork", "duration" to "4000", "isActive" to "true"),
        summarize(listOf(
            Visit("MENU_OPEN","A","","Phone","Android",periods.toSet()),
            Visit("MENU_PAGE_VIEW","A","Lunch","Phone","Android",periods.toSet()),
            Visit("MENU_PAGE_VIEW","B","Drinks","Phone","iOS",periods.drop(1).toSet()),
            Visit("MENU_OPEN","C","","Computer","Linux",setOf("Year"))
        )))
    private val orders = mutableListOf("pending","accepted","ready").mapIndexed { i, status ->
        mutableMapOf("id" to "demo-$i", "orderId" to "D-10$i", "status" to status,
            "mode" to "Table", "table" to (i+1).toString())
    }.toMutableList()
    fun simulate(role: Role) {
        guard(role in alertRoles)
        val i = orders.size
        orders.add(0,mutableMapOf("id" to "demo-$i", "orderId" to "D-10$i",
            "status" to if (role == Role.cashier) "accepted" else "pending",
            "mode" to "Sample", "table" to "1"))
    }
    private var member = mapOf("uid" to "sample", "email" to "crew@example.invalid", "status" to "pending")
    private var revision = 0
    private val counts = mutableListOf<JsonObject>()
    private val recipes = mutableMapOf<String,Int>()
    private val payments = mutableListOf<JsonObject>()
    private fun available() { if (!online) throw Offline() }
    override suspend fun read(identity: Identity): Site {
        available()
        guard(!revoked && identity.token == "demo-editor" && identity.check == "fixture")
        return site
    }
    override suspend fun save(identity: Identity, edit: Edit) {
        read(identity)
        val patch = edit.merge("everyday-welcome").fields
        site = when (edit) {
            is Edit.Settings -> site.copy(settings = site.settings + patch.form())
            is Edit.Pages -> {
                site.copy(pages = patch.rows("pages").map {
                    Page(it.field("id"),it.field("title"),it.field("url"),it.field("storagePath"),
                        it.field("uploadedBy"),it.field("uploadedAt"))
                })
            }
            is Edit.Moment -> site.copy(moment = site.moment + patch.form())
        }
    }
    override suspend fun post(path: String, headers: Map<String,String>, body: String): Pair<Int,String> {
        available()
        val deny = 403 to "{}"
        if (path != "/staff" || revoked || headers["X-Firebase-AppCheck"] != "fixture") return deny
        val token = headers["Authorization"]
        val b = Json.parseToJsonElement(body).jsonObject
        val action = b.field("action")
        if (token == "Bearer demo-pending" && action == "access") return 200 to """{"status":"pending"}"""
        val role = Role.entries.singleOrNull { token == "Bearer demo-" + it.name } ?: return deny
        val sales = role == Role.owner || role == Role.cashier
        val kitchen = role == Role.owner || role == Role.cook
        val ok = 200 to """{"ok":true}"""
        val order = orders.find { it["id"] == b.field("id") }
        when (action) {
            "access" -> return 200 to """{"status":"active","role":"$role"}"""
            "board" -> return 200 to buildJsonObject {
                put("day","2026-12-26"); put("role",role.name); put("version","preview")
                putJsonArray("orders") {
                    for (o in orders) {
                        if (role == Role.cashier && o["status"] == "pending") continue
                        if (!sales && o["status"] in listOf("rejected","completed")) continue
                        addJsonObject {
                            o.forEach { (k,v) -> if (sales || k !in listOf("method","paymentIssue")) put(k,v) }
                            if (sales) { put("paise",15000); put("paid","method" in o) }
                            putJsonArray("items") {
                                addJsonObject { if (sales) put("unitPaise",7500)
                                put("name","Veg momos"); put("quantity",2); put("category","Steamed") }
                            }
                        }
                    }
                }
            }.toString()
            "contact" -> return if (sales && order != null) 200 to """{"phone":"Demo contact"}""" else deny
            "report" -> {
                if (!sales) return deny
                return 200 to buildJsonObject {
                    put("payments",JsonArray(payments))
                    putJsonObject("totals") {
                        for (m in listOf("cash","upi")) put(m, payments.count { it.field("method")==m } * 15000)
                    }
                    if (role == Role.owner) {
                        put("counts", JsonArray(counts)); put("usage", JsonArray(emptyList()))
                        putJsonObject("recipes") { recipes.forEach { (k,v) -> put(k,v) } }
                    }
                }.toString()
            }
            "team","approve","pause","resume","suspend","recipe","count" -> {
                if (role != Role.owner) return deny
                when (action) {
                    "team" -> return 200 to buildJsonObject {
                        putJsonArray("members") { addJsonObject {
                            member.forEach { (k,v) -> put(k,v) }; put("revision",revision)
                        } }
                    }.toString()
                    "recipe" -> {
                        val key = b.field("product") + " / " + b.field("sku")
                        val n = b.field("units").toInt()
                        if (n == 0) recipes.remove(key) else recipes[key] = n
                    }
                    "count" -> counts.add(buildJsonObject {
                        val expected = b.field("opening").toInt()+b.field("received").toInt()-b.field("waste").toInt()
                        put("sku",b.field("sku")); put("closing",b.field("closing").toInt())
                        put("expected",expected); put("variance",b.field("closing").toInt()-expected)
                    })
                    else -> {
                        if (b.field("revision") != revision.toString() || b.field("uid") != "sample") return deny
                        val state = member["status"]
                        val next = when {
                            action == "approve" && state in listOf("pending","suspended") &&
                                b.field("role") in listOf("cook","cashier","display") -> {
                                member = member + ("role" to b.field("role")); "active"
                            }
                            action == "pause" && state == "active" -> "paused"
                            action == "resume" && state == "paused" -> "active"
                            action == "suspend" && state != "suspended" -> "suspended"
                            else -> return deny
                        }
                        member = member + ("status" to next); revision++
                    }
                }
                return ok
            }
        }
        val o = order ?: return deny
        val status = o["status"]
        val reason = b.field("reason").trim()
        if (action in listOf("review","reject","decline") && reason.length !in 1..160) return deny
        when {
            kitchen && status == "pending" && action == "accept" -> o["status"]="accepted"
            kitchen && status == "pending" && action in listOf("review","reject") -> {
                o["reason"]=reason; o["status"]=if (action=="review") "review" else "rejected"
            }
            kitchen && status == "accepted" && action == "prepare" -> o["status"]="preparing"
            kitchen && status == "preparing" && action == "ready" -> o["status"]="ready"
            sales && status == "review" && action in listOf("restore","cancel") -> {
                o.remove("reason"); o["status"]=if (action=="restore") "pending" else "rejected"
            }
            sales && status == "ready" && "method" in o && action=="complete" -> o["status"]="completed"
            sales && status in listOf("accepted","preparing","ready") && "method" !in o -> {
                if (action == "decline") o["paymentIssue"]=reason
                else if (action == "verify") {
                    val p = b.getValue("payment").jsonObject
                    val method = p.field("method")
                    if (p.field("paise") != "15000" || method !in listOf("upi","cash")) return deny
                    if (method=="upi" && (!p.field("ref").matches(Regex("[A-Za-z0-9]{6,40}")) ||
                        payments.any { it.field("ref").equals(p.field("ref"),true) })) return deny
                    o["method"]=method; o.remove("paymentIssue")
                    payments.add(JsonObject(p + ("orderId" to JsonPrimitive(o["orderId"]))))
                } else return deny
            }
            else -> return deny
        }
        return ok
    }
}
