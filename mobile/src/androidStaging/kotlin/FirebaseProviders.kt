package crew

import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.tasks.await

/** Supply an already initialized dedicated staging app with Play Integrity installed. */
fun androidStagingLogin(stage: Staging, app: FirebaseApp): StagingLogin {
    val options = app.options
    guard(options.projectId == stage.project && options.applicationId == stage.nativeAppId)
    val auth = FirebaseAuth.getInstance(app)
    val attestation = FirebaseAppCheck.getInstance(app)
    val credentials = object : NativeAuth {
        override val project = stage.project
        override val appId = stage.nativeAppId
        override suspend fun signIn(email: String, password: String) {
            auth.signInWithEmailAndPassword(email,password).await()
        }
        override suspend fun token(forceRefresh: Boolean): NativeToken? {
            val user = auth.currentUser ?: return null
            val result = user.getIdToken(forceRefresh).await()
            val claims = result.claims
            guard(user.uid == auth.currentUser?.uid && claims["sub"] == user.uid && claims["aud"] == project)
            val firebase = claims["firebase"] as? Map<*,*>
            return NativeToken(user.uid,project,result.token ?: return null,result.authTimestamp,
                result.expirationTimestamp,claims["email_verified"] == true,claims["menuEditor"] == true,
                !(firebase?.get("sign_in_second_factor") as? String).isNullOrBlank())
        }
        override fun signOut() = auth.signOut()
    }
    val proof = object : Attestation {
        override val appId = stage.nativeAppId
        override suspend fun token(forceRefresh: Boolean) =
            attestation.getAppCheckToken(forceRefresh).await().token
    }
    return StagingLogin(stage,credentials,proof,OkExchange()) { System.currentTimeMillis()/1000L }
}
