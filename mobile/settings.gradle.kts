pluginManagement { repositories { gradlePluginPortal(); mavenCentral(); google() } }
dependencyResolutionManagement { repositories { mavenCentral(); google() } }
rootProject.name = "Crew"
if (providers.gradleProperty("android").isPresent || System.getenv("ANDROID_HOME") != null) {
    include(":android")
}
