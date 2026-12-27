package crew

import kotlinx.coroutines.test.runTest
import kotlin.test.*
import kotlinx.serialization.json.*

class SessionTest {
    private val api = Preview()
    private var time = 100L
    private fun login(name: String, check: String = "fixture", verified: Boolean = true,
                      factor: Boolean = true, editor: Boolean = false) =
        Session(api, api, Identity("demo-$name",check,verified,100,editor,factor)) { time }

    @Test fun websiteContracts() {
        val settings = Edit.Settings(mapOf("Instagram" to "sample","phone" to "demo")).merge()
        assertTrue(settings.stampUpdated)
        assertEquals("sample",settings.fields.getValue("socials").jsonObject.field("Instagram"))
        val pages = Edit.Pages(listOf(Page("a","Tea","url","menu/a.png"))).merge().fields.rows("pages")
        assertEquals("menu/a.png",pages.single().field("storagePath"))
        assertEquals(JsonPrimitive(0),pages.single()["order"])
        val moment = Edit.Moment(mapOf("appliedPages" to "a, b","isActive" to "false","duration" to "500")).merge("current")
        assertEquals("moments/current",moment.path)
        assertEquals(JsonPrimitive(false),moment.fields["isActive"])
        assertEquals(JsonPrimitive(500),moment.fields["duration"])
        assertEquals(2,moment.fields.getValue("appliedPages").jsonArray.size)
        assertFailsWith<Denied> { Edit.Settings(mapOf("menuEditor" to "true")).merge() }
    }

    @Test fun deniedIdentities() = runTest {
        for (s in listOf(login("cook",""), login("cook",verified=false), login("unknown"),
            login("owner",factor=false),login("pending"))) {
            assertFailsWith<Denied> { s.start(Portal.Staff) }
            assertFailsWith<Denied> { s.board() }
        }
    }

    @Test fun editorRequiresProtectedRead() = runTest {
        assertFailsWith<Denied> { login("owner").start(Portal.Admin) }
        assertFailsWith<Denied> { login("owner", editor=true).start(Portal.Admin) }
        assertFailsWith<Denied> { login("editor").start(Portal.Admin) }
        val editor = login("editor",editor=true)
        editor.start(Portal.Admin)
        editor.edit(Edit.Settings(mapOf("announcement" to "Lunch")))
        assertEquals("Lunch",editor.site().settings["announcement"])
        assertFailsWith<Denied> { editor.board() }
        api.revoked = true
        assertFailsWith<Denied> { editor.edit(Edit.Pages(emptyList())) }
    }

    @Test fun shiftAndRevocation() = runTest {
        val s = login("owner")
        s.start(Portal.Staff)
        time += 43199
        assertEquals(Role.owner,s.board().role)
        time++
        assertFailsWith<Denied> { s.board() }
        time = 100
        val next = login("cook")
        next.start(Portal.Staff)
        api.revoked = true
        assertFailsWith<Denied> { next.board() }
        api.revoked = false
        assertFailsWith<Denied> { next.board() }
    }

    @Test fun kitchenAndCashier() = runTest {
        val cook = login("cook")
        val cashier = login("cashier")
        val display = login("display")
        for (s in listOf(cook,cashier,display)) s.start(Portal.Staff)
        val first = cook.board().tickets.first()
        assertEquals(0,first.paise)
        assertFailsWith<Denied> { display.change(first,"accept","") }
        assertFailsWith<Denied> { cook.contact(first.id) }
        assertFailsWith<Denied> { cashier.team() }
        assertFailsWith<Denied> { cashier.change(first,"accept","") }
        assertTrue(cashier.board().tickets.none { it.id==first.id })
        for (action in listOf("accept","prepare","ready")) cook.change(cook.board().tickets.first(),action,"")
        val ready = cashier.board().tickets.first()
        assertFailsWith<Denied> { cashier.change(ready,"complete","") }
        api.online = false
        assertFailsWith<Offline> { cashier.change(ready,"cash","") }
        api.online = true
        assertFalse(cashier.board().tickets.first().paid)
        cashier.change(ready,"upi","ABC123")
        cashier.change(cashier.board().tickets.first(),"complete","")
        assertEquals("completed",cashier.board().tickets.first().status)
        assertEquals("ABC123",cashier.report(cashier.board().day).rows("payments").single().field("ref"))
    }

    @Test fun revisionAndStock() = runTest {
        val owner = login("owner")
        owner.start(Portal.Staff)
        val member = owner.team().single()
        assertFailsWith<Denied> { owner.manage(member,"approve",Role.owner) }
        owner.manage(member,"approve",Role.cook)
        assertEquals("active",owner.team().single().field("status"))
        owner.stock("rice",mapOf("opening" to 4,"received" to 2,"waste" to 1,"closing" to 3),null)
        assertEquals("-2",owner.report(owner.board().day).rows("counts").single().field("variance"))
        assertFailsWith<Denied> { owner.manage(member,"approve",Role.display) }
    }

    @Test fun bypassingUiStillDenied() = runTest {
        val headers = mapOf("Authorization" to "Bearer demo-display","X-Firebase-AppCheck" to "fixture")
        for (action in listOf("team","report","recipe","approve","accept","verify","contact"))
            assertEquals(403,api.post("/staff",headers,"""{"action":"$action","id":"demo-0"}""").first)
        assertEquals(403,api.post("/staff",emptyMap(),"""{"action":"access"}""").first)
    }
}
