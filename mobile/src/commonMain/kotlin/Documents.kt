package crew

import kotlinx.serialization.json.*

/** Default database merge payload. A native adapter must supply FieldValue.serverTimestamp
 * for lastUpdated and preserve the document ID returned by the moments query. */
data class Merge(val path: String, val fields: JsonObject, val stampUpdated: Boolean = false)
private val networks = setOf("Instagram","Facebook","YouTube")

fun Edit.merge(momentId: String? = null): Merge = when (this) {
    is Edit.Settings -> Merge("settings/site_settings", buildJsonObject {
        guard(fields.keys.all { it == "announcement" || it in restaurant })
        fields.filterKeys { it !in networks }.forEach { (key,value) -> put(key,value) }
        val social = fields.filterKeys { it in networks }
        if (social.isNotEmpty()) putJsonObject("socials") {
            social.forEach { (key,value) -> put(key,value) }
        }
    }, stampUpdated = true)
    is Edit.Pages -> Merge("menu/dynamic_cards", buildJsonObject {
        guard(pages.size <= 10 && pages.distinctBy { it.id }.size == pages.size)
        putJsonArray("pages") {
            pages.forEachIndexed { index,page ->
                addJsonObject {
                    put("id",page.id); put("order",index)
                    put("title",page.title); put("url",page.url)
                    put("storagePath",page.storagePath); put("uploadedBy",page.uploadedBy)
                    put("uploadedAt",page.uploadedAt)
                }
            }
        }
    })
    is Edit.Moment -> {
        val id = momentId ?: "everyday-welcome"
        guard(id.isNotBlank() && '/' !in id)
        Merge("moments/$id", buildJsonObject {
            if (momentId == null) put("momentId",id)
            fields.forEach { (key,value) ->
                when (key) {
                    "duration" -> put(key,value.toInt())
                    "appliedToAllPages","isActive" -> put(key,value.toBooleanStrict())
                    "appliedPages" -> putJsonArray(key) {
                        value.split(',').map { it.trim() }.filter { it.isNotEmpty() }.distinct().forEach { add(it) }
                    }
                    else -> { guard(key in momentKeys); put(key,value) }
                }
            }
            if ("title" in fields) put("buttonText","View Menu")
        })
    }
}

fun JsonObject.form(): Map<String,String> = buildMap {
    for ((k,v) in this@form) when (k) {
        "socials" -> v.jsonObject.forEach { (name,value) -> put(name,value.jsonPrimitive.content) }
        "appliedPages" -> put(k,v.jsonArray.joinToString(", ") { it.jsonPrimitive.content })
        else -> put(k,v.jsonPrimitive.content)
    }
}
