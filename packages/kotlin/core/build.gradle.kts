import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("org.jetbrains.kotlin.jvm")
    `maven-publish`
}

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget = JvmTarget.JVM_11
        // Only what Java 11 has, so nothing newer than a phone knows gets in by mistake.
        freeCompilerArgs.add("-Xjdk-release=11")
    }
}

java {
    sourceCompatibility = JavaVersion.VERSION_11
    targetCompatibility = JavaVersion.VERSION_11
    withSourcesJar()
}

dependencies {
    // For rows from a server; every app with Jetpack Compose has it already.
    api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
    testImplementation(kotlin("test-junit"))
}

// The shared cases are read from the spec folder itself, never from a copy.
sourceSets.test {
    resources.srcDir("../../../spec")
}

publishing {
    publications.create<MavenPublication>("release") { from(components["java"]) }
    repositories.maven {
        name = "folder"
        url = uri(rootProject.layout.buildDirectory.dir("maven"))
    }
}
