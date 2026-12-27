package crew

import com.sun.net.httpserver.HttpServer
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.URI
import kotlinx.coroutines.runBlocking
import kotlin.test.*

class HttpTest {
    @Test fun loopbackAuthorization() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val preview = Preview()
        server.createContext("/staff") { exchange ->
            exchange.use {
                val headers = listOf("Authorization","X-Firebase-AppCheck").associateWith {
                    exchange.requestHeaders.getFirst(it).orEmpty()
                }
                val payload = exchange.requestBody.reader().readText()
                val (code,body) = runBlocking { preview.post(exchange.requestURI.path,headers,payload) }
                val response = body.toByteArray()
                exchange.sendResponseHeaders(code,response.size.toLong())
                exchange.responseBody.write(response)
            }
        }
        server.start()
        try {
            val http = object : StaffTransport {
                override suspend fun post(path: String, headers: Map<String,String>, body: String): Pair<Int,String> {
                    val url = URI("http://127.0.0.1:" + server.address.port + path).toURL()
                    val c = url.openConnection() as HttpURLConnection
                    try {
                        c.doOutput = true
                        c.connectTimeout = 3000
                        c.readTimeout = 3000
                        headers.forEach { (name,value) -> c.setRequestProperty(name,value) }
                        c.outputStream.use { it.write(body.toByteArray()) }
                        return c.responseCode to (if (c.responseCode==200) c.inputStream.reader().readText() else "")
                    } finally { c.disconnect() }
                }
            }
            runBlocking {
                val s = Session(http,preview,Identity("demo-cook","fixture",true,1,false,false)) { 1L }
                s.start(Portal.Staff)
                s.change(s.board().tickets.first(),"accept","")
                assertEquals("accepted",s.board().tickets.first().status)
                preview.revoked = true
                assertFailsWith<Denied> { s.board() }
            }
        } finally { server.stop(0) }
    }
}
