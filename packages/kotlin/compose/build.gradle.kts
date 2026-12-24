import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
    `maven-publish`
}

android {
    namespace = "io.github.rafli1709.plaidgrid.compose"
    // Jetpack Compose 1.13 asks for 37.1; minSdk 26 is Android 8.0, the first with java.time.
    compileSdk {
        version = release(37) {
            minorApiLevel = 1
        }
    }
    defaultConfig {
        minSdk = 26
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildFeatures {
        compose = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    // The core's shared cases run on the phone too, where the regex engine, the Unicode tables and the time zones are Android's own.
    sourceSets.getByName("androidTest") {
        kotlin.directories.add("../core/src/test/kotlin")
        resources.directories.add("../core/src/test/resources")
        resources.directories.add("../../../spec")
    }
    packaging {
        resources.excludes += "META-INF/{AL2.0,LGPL2.1}"
    }
    publishing {
        singleVariant("release") { withSourcesJar() }
    }
}

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget = JvmTarget.JVM_11
    }
}

dependencies {
    api(project(":plaidgrid-core"))
    api(platform("androidx.compose:compose-bom:2026.12.00"))
    api("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.0")

    androidTestImplementation(kotlin("test-junit"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test:runner:1.7.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}

afterEvaluate {
    publishing {
        publications.create<MavenPublication>("release") { from(components["release"]) }
        repositories.maven {
            name = "folder"
            url = uri(rootProject.layout.buildDirectory.dir("maven"))
        }
    }
}
