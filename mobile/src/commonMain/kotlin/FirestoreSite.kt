package crew

import kotlinx.serialization.json.*

private fun JsonElement.encodeValue(): JsonObject = buildJsonObject {
    when (val v = this@encodeValue) {
        is JsonObject -> putJsonObject("mapValue") { put("fields",v.encodeFields()) }
        is JsonArray -> putJsonObject("arrayValue") { put("values",JsonArray(v.map { it.encodeValue() })) }
        is JsonPrimitive -> when {
            v.isString -> put("stringValue",v.content)
            v.booleanOrNull != null -> put("booleanValue",v.boolean)
            else -> put("integerValue",v.long.toString())
        }
    }
}
private fun JsonObject.encodeFields() = JsonObject(mapValues { it.value.encodeValue() })
private fun JsonObject.decodeFields(): JsonObject = JsonObject(mapValues { (_,entry) ->
    val (type,value) = entry.jsonObject.entries.single()
    when (type) {
        "mapValue" -> value.jsonObject["fields"]?.jsonObject?.decodeFields() ?: buildJsonObject {}
        "arrayValue" -> JsonArray(value.jsonObject["values"]?.jsonArray.orEmpty().map {
            buildJsonObject { put("v",it) }.decodeFields().getValue("v")
        })
        "stringValue","timestampValue","integerValue","booleanValue","doubleValue" -> value.jsonPrimitive
        "nullValue" -> JsonNull
        else -> throw Denied("Unsupported website data. Refresh before editing.")
    }
})

private class Snapshot(val path: String, val version: String?, val fields: JsonObject)

/** One editor per login. Consume the loaded revision before any attempt, including timeout. */
internal class FirestoreSite(private val gateway: Gateway) : Website {
    private var loaded = emptyMap<String,Snapshot>()
    private var moment: String? = null
    private val menu = "menu/dynamic_cards"
    private val settings = "settings/site_settings"
    private fun snapshot(path: String, doc: JsonObject?): Snapshot {
        if (doc == null) return Snapshot(path,null,buildJsonObject {})
        guard(doc.field("name") == gateway.root + "/" + path && doc.field("updateTime").isNotBlank())
        return Snapshot(path,doc.field("updateTime"),doc["fields"]?.jsonObject?.decodeFields() ?: buildJsonObject {})
    }
    private suspend fun get(path: String): Snapshot {
        val r = gateway.document("/$path")
        if (r.status == 404) {
            guard(Json.parseToJsonElement(r.body).jsonObject["error"]?.jsonObject?.field("status") == "NOT_FOUND")
            return snapshot(path,null)
        }
        return snapshot(path,Json.parseToJsonElement(r.body).jsonObject)
    }
    private suspend fun list(path: String): List<JsonObject> {
        val r = gateway.document("/$path")
        guard(r.status == 200)
        val value = Json.parseToJsonElement(r.body).jsonObject
        guard(value.keys.all { it == "documents" || it == "nextPageToken" })
        return value["documents"]?.jsonArray.orEmpty().map { it.jsonObject }
    }
    override suspend fun read(identity: Identity): Site {
        loaded = emptyMap()
        // Protected list, not a public menu get. Minimize fields and never log guest activity.
        list("customerEvents?pageSize=1&mask.fieldPaths=eventType")
        val prefs = get(settings)
        val cards = get(menu)
        val first = list("moments?pageSize=1").firstOrNull()
        val id = first?.field("name")?.substringAfterLast('/')
        if (id != null) guard(id.matches(Regex("[a-zA-Z0-9_-]{1,128}")))
        val greeting = snapshot("moments/" + (id ?: "everyday-welcome"),first)
        val pages = cards.fields["pages"]?.jsonArray.orEmpty().map { it.jsonObject }.map {
            guard(it.field("id").isNotBlank())
            Page(it.field("id"),it.field("title"),it.field("url"),it.field("storagePath"),
                it.field("uploadedBy"),it.field("uploadedAt"))
        }
        val result = Site(prefs.fields.form(),pages,greeting.fields.form(),emptyMap())
        loaded = listOf(prefs,cards,greeting).associateBy { it.path }
        moment = id
        return result
    }

    override suspend fun save(identity: Identity, edit: Edit) {
        val patch = edit.merge(moment)
        val before = loaded[patch.path] ?: throw Conflict()
        guard(patch.fields.isNotEmpty())
        val write = buildJsonObject {
            putJsonObject("update") {
                put("name",gateway.root + "/" + before.path)
                put("fields",patch.fields.encodeFields())
            }
            putJsonObject("updateMask") {
                putJsonArray("fieldPaths") {
                    patch.fields.forEach { (key,value) ->
                        if (key == "socials") value.jsonObject.keys.forEach { add("socials.$it") }
                        else add(key)
                    }
                }
            }
            putJsonObject("currentDocument") {
                if (before.version == null) put("exists",false) else put("updateTime",before.version)
            }
            if (patch.stampUpdated) putJsonArray("updateTransforms") {
                addJsonObject { put("fieldPath","lastUpdated"); put("setToServerValue","REQUEST_TIME") }
            }
        }
        loaded = emptyMap()
        val result = gateway.document(":commit",buildJsonObject {
            putJsonArray("writes") { add(write) }
        }.toString())
        if (result.status != 200) throw Conflict()
        val response = Json.parseToJsonElement(result.body).jsonObject
        if (response.field("commitTime").isBlank() || response["writeResults"]?.jsonArray?.size != 1)
            throw Conflict()
    }
}
