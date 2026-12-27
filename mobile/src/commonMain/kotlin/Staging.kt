package crew

import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*

/** Construct only from reviewed build settings, never from a form, URL or remote data. */
class Staging(val project: String, val nativeAppId: String, val staffEnabled: Boolean = false) {
    init {
        guard(project.matches(Regex("[a-z][a-z0-9-]{0,20}-staging")))
        guard(nativeAppId.matches(Regex("1:[0-9]+:(android|ios):[a-f0-9]+")))
    }
}

class NativeToken(val uid: String, val project: String, val value: String,
                val issuedLogin: Long, val expiry: Long, val verified: Boolean,
                val editor: Boolean, val mfa: Boolean)

interface NativeAuth {
    val project: String
    val appId: String
    suspend fun signIn(email: String, password: String)
    suspend fun token(forceRefresh: Boolean): NativeToken?
    fun signOut()
}
interface Attestation {
    val appId: String
    suspend fun token(forceRefresh: Boolean): String?
}

class Response(val status: Int, val body: String)
fun interface Exchange {
    /** Null body means GET. One HTTP attempt, no redirects, persistence or logging. */
    suspend fun send(url: String, headers: Map<String,String>, body: String?): Response
}
class Conflict : Exception("Record changed or request rejected. Refresh before editing.")

/** Per-login binding. The site and staff clients share revocation and expiry. */
internal class Gateway(
    val stage: Staging, private val auth: NativeAuth, private val check: Attestation,
    private val wire: Exchange, private val now: () -> Long, private val portal: Portal
) : StaffTransport {
    private var active = true
    private var account: NativeToken? = null

    fun close() {
        if (!active) return
        active = false
        account = null
        auth.signOut()
    }
    fun validate() {
        guard(active && auth.project == stage.project && auth.appId == stage.nativeAppId &&
            check.appId == stage.nativeAppId)
        account?.let { guard(now() - it.issuedLogin in 0L until 43200L, "Shift ended. Sign in again.") }
    }
    suspend fun credentials(): Identity {
        validate()
        var token = auth.token(false) ?: throw Denied()
        val first = account ?: token
        if (token.expiry <= now() + 60) token = auth.token(true) ?: throw Denied()
        guard(token.project == stage.project && token.uid.isNotBlank() && token.uid == first.uid &&
            first.issuedLogin == token.issuedLogin && first.mfa == token.mfa &&
            (portal != Portal.Admin || token.editor))
        val proof = check.token(false) ?: throw Denied()
        validate()
        guard(token.expiry > now() && listOf(proof,token.value).all { value ->
            value.isNotEmpty() && value.all { it.code in 33..126 }
        })
        val identity = Identity(token.value, proof, token.verified, token.issuedLogin, token.editor, token.mfa)
        identity.validate(now())
        account = token
        return identity
    }

    private suspend fun request(url: String, body: String?): Response {
        try {
            val id = credentials()
            val result = wire.send(url, mapOf(
                "Authorization" to "Bearer " + id.token,
                "X-Firebase-AppCheck" to id.check,
                "Content-Type" to "application/json",
                "Cache-Control" to "no-store"
            ),body)
            validate()
            when (result.status) {
                401,403 -> throw Denied()
                400,409,412 -> throw Conflict()
                200,404 -> return result
                else -> throw Offline()
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Offline) {
            throw e
        } catch (e: Conflict) {
            throw e
        } catch (e: Exception) {
            close()
            throw Denied()
        }
    }
    override suspend fun post(path: String, headers: Map<String,String>, body: String): Pair<Int,String> {
        // Ignore the initial Session snapshot. Only a fresh native pair may cross the wire.
        guard(portal == Portal.Staff && stage.staffEnabled && path == "/staff")
        val response = request("https://asia-south1-" + stage.project + ".cloudfunctions.net/cafe/staff",body)
        if (response.status != 200) throw Offline()
        return response.status to response.body
    }
    val root = "projects/" + stage.project + "/databases/(default)/documents"
    suspend fun document(suffix: String, body: String? = null): Response {
        guard(portal == Portal.Admin)
        return request("https://firestore.googleapis.com/v1/" + root + suffix,body)
    }
}

class StagingLogin(
    private val stage: Staging?, private val auth: NativeAuth, private val check: Attestation,
    private val http: Exchange, private val now: () -> Long
) {
    private var current: Gateway? = null
    private var connecting = false
    suspend fun login(portal: Portal, email: String, password: String): Session {
        val config = stage ?: throw Denied("Staging is disabled.")
        guard(!connecting && email.isNotBlank() && password.isNotBlank())
        guard(portal != Portal.Staff || config.staffEnabled, "Native staff access is disabled.")
        val gateway = Gateway(config,auth,check,http,now,portal)
        gateway.validate()
        connecting = true
        try {
            current?.close()
            current = gateway
            auth.signIn(email,password)
            val session = Session(gateway, FirestoreSite(gateway),gateway.credentials(),now = now,
                onClose = gateway::close, checkActive = gateway::validate)
            session.start(portal)
            return session
        } catch (e: CancellationException) {
            gateway.close()
            throw e
        } catch (e: Exception) {
            gateway.close()
            throw when (e) {
                is Denied, is Offline, is Conflict -> e
                else -> Denied("Could not verify sign-in.")
            }
        } finally { connecting = false }
    }
}
