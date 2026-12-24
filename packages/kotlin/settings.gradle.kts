// The Kotlin packages of plaidgrid: core (plain Kotlin, no dependencies) and compose (the table in Jetpack Compose).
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

rootProject.name = "plaidgrid-kotlin"

include(":plaidgrid-core", ":plaidgrid-compose")
project(":plaidgrid-core").projectDir = file("core")
project(":plaidgrid-compose").projectDir = file("compose")
