plugins {
    id("com.android.application") version "8.9.1" apply false
    id("com.android.library") version "8.9.1" apply false
    kotlin("multiplatform") version "2.1.20"
    kotlin("plugin.compose") version "2.1.20"
    id("org.jetbrains.compose") version "1.8.0"
}

val withAndroid = findProject(":android") != null
if (withAndroid) {
    apply(plugin = "com.android.library")
    extensions.configure<com.android.build.gradle.LibraryExtension> {
        namespace = "in.whtdfork.shared"
        compileSdk = 35
        defaultConfig { minSdk = 26 }
    }
}

kotlin {
    if (withAndroid) androidTarget()
    jvm("desktop")
    if (System.getProperty("os.name").startsWith("Mac")) {
        listOf(iosArm64(), iosSimulatorArm64(), iosX64()).forEach {
            it.binaries.framework { baseName = "Crew"; isStatic = true }
        }
    }
    sourceSets {
        val httpTargets = if (withAndroid) listOf("desktopMain", "androidMain") else listOf("desktopMain")
        httpTargets.forEach { target ->
            named(target) {
                kotlin.srcDir("src/jvmHttp/kotlin")
                dependencies { implementation("com.squareup.okhttp3:okhttp:4.12.0") }
            }
        }
        if (withAndroid && providers.gradleProperty("compileStagingProviders").orNull == "true") {
            named("androidMain") {
                kotlin.srcDir("src/androidStaging/kotlin")
                dependencies {
                    implementation(project.dependencies.platform("com.google.firebase:firebase-bom:33.12.0"))
                    implementation("com.google.firebase:firebase-auth")
                    implementation("com.google.firebase:firebase-appcheck-playintegrity")
                    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.1")
                }
            }
        }
        commonMain.dependencies {
            implementation(compose.material3)
            implementation(compose.foundation)
            implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.0")
        }
        commonTest.dependencies { implementation(kotlin("test")); implementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.1") }
        named("desktopTest") { dependencies { implementation(compose.desktop.uiTestJUnit4) } }
        named("desktopMain") { dependencies { implementation(compose.desktop.currentOs) } }
    }
}

compose.desktop { application { mainClass = "MainKt" } }
