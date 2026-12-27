plugins {
    id("com.android.application") version "8.9.1"
    kotlin("android")
    kotlin("plugin.compose")
}
android {
    namespace = "in.whtdfork.crew"
    compileSdk = 35
    defaultConfig {
        applicationId = "in.whtdfork.crew.preview"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1"
    }
    sourceSets["main"].java.srcDir("../src/commonMain/kotlin")
    buildFeatures { compose = true }
}
dependencies {
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.material3:material3:1.3.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.0")
}
