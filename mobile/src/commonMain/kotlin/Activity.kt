package crew

// The adapter supplies calendar membership in the site's reporting timezone.
// Session identifiers are only needed during aggregation, never on the dashboard.
data class Visit(val eventType: String, val sessionId: String, val pageViewed: String,
                 val deviceType: String, val deviceOS: String, val periods: Set<String>)

val periods = listOf("Today","Last 7 days","Month","Year","All time")

fun summarize(visits: List<Visit>) = periods.associateWith { period ->
    val rows = visits.filter { period == "All time" || period in it.periods }
    val views = rows.filter { it.eventType == "MENU_PAGE_VIEW" }
    val opens = rows.count { it.eventType == "MENU_OPEN" }
    buildMap {
        put("Menu opens",opens)
        put("Unique sessions",rows.map { it.sessionId }.filter { it.isNotBlank() }.distinct().size)
        put("Page views",views.size)
        put("Other events",rows.size - opens - views.size)
        views.groupingBy { it.pageViewed.ifBlank { "Unknown" } }.eachCount().forEach { (page,n) ->
            put("Page · $page",n)
        }
        rows.groupingBy { it.deviceType + " · " + it.deviceOS }.eachCount().forEach { (device,n) ->
            put("Events · $device",n)
        }
    }
}
