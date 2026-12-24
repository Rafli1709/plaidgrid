// A small Android app with plaidgrid. Open this folder in Android Studio, or run ./gradlew installDebug.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "plaidgrid-example"
include(":app")

// plaidgrid straight from this repository: Gradle builds it with the app and takes it wherever the app asks for
// io.github.rafli1709.plaidgrid. An app of your own does the same with the path of its copy.
includeBuild("../../packages/kotlin")
