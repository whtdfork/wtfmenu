package crew

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okio.BufferedSink

/** Shared JVM/Android sender. A one-shot body also blocks HTTP follow-up replays. */
class OkExchange internal constructor(builder: OkHttpClient.Builder) : Exchange {
    constructor() : this(OkHttpClient.Builder())
    private val client = builder.retryOnConnectionFailure(false)
        .followRedirects(false).followSslRedirects(false)
        .callTimeout(12,TimeUnit.SECONDS).build()

    override suspend fun send(url: String, headers: Map<String,String>, body: String?): Response =
        runInterruptible(Dispatchers.IO) {
            guard(url.startsWith("https://"))
            val request = Request.Builder().url(url)
            headers.forEach { (k,v) -> request.header(k,v) }
            if (body != null) request.post(object : RequestBody() {
                override fun contentType() = "application/json".toMediaType()
                override fun isOneShot() = true
                override fun writeTo(sink: BufferedSink) { sink.writeUtf8(body) }
            })
            try {
                client.newCall(request.build()).execute().use {
                    Response(it.code,it.body?.string().orEmpty())
                }
            } catch (e: IOException) { throw Offline() }
        }
}
