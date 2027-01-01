plugins {
    id("com.android.library") version "9.5.3" apply false
    id("org.jetbrains.kotlin.jvm") version "2.5.0" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.5.0" apply false
}

allprojects {
    group = "io.github.rafli1709.plaidgrid"
    version = "0.1.0"
}

// ----- Maven Central -----
// ./gradlew centralBundle writes one signed zip with both packages, to upload by hand at central.sonatype.com: see RELEASING.md.
// Nothing here sends anything, and no key or password belongs in this repository: gpg asks for the passphrase itself.

val centralFolder = layout.buildDirectory.dir("central")
val forCentral = gradle.startParameter.taskNames.any { it.substringAfterLast(':') == "centralBundle" }

// An older version left in the folder would go into the zip.
val cleanCentral = tasks.register<Delete>("cleanCentral") { delete(centralFolder) }

val centralBundle = tasks.register<Zip>("centralBundle") {
    description = "Writes the signed zip for Maven Central to build/distributions."
    from(centralFolder) { exclude("**/maven-metadata*") }
    archiveFileName = "plaidgrid-kotlin-$version-central.zip"
    destinationDirectory = layout.buildDirectory.dir("distributions")
}

val about = mapOf(
    "plaidgrid-core" to "Tables from one shared definition: search, sorting, filters, paging, selection, editing, CSV and Excel in plain Kotlin.",
    "plaidgrid-compose" to "The plaidgrid table for Jetpack Compose with Material 3: cards on a phone, a table where there is room.",
)

subprojects {
    plugins.withId("maven-publish") {
        // Maven Central asks for a javadoc jar and takes one that says where the documentation is.
        val docs = tasks.register<Jar>("docsJar") {
            archiveClassifier = "javadoc"
            from(rootProject.file("README.md"), rootProject.file("LICENSE"))
        }
        extensions.configure<PublishingExtension> {
            repositories.maven {
                name = "central"
                url = uri(centralFolder)
            }
            publications.withType<MavenPublication>().configureEach {
                artifact(docs)
                pom {
                    name = project.name
                    description = about.getValue(project.name)
                    url = "https://github.com/Rafli1709/plaidgrid"
                    licenses {
                        license {
                            name = "MIT License"
                            url = "https://opensource.org/license/mit"
                        }
                    }
                    developers {
                        developer {
                            id = "Rafli1709"
                            name = "Rafli1709"
                            url = "https://github.com/Rafli1709"
                        }
                    }
                    scm {
                        connection = "scm:git:https://github.com/Rafli1709/plaidgrid.git"
                        developerConnection = "scm:git:ssh://git@github.com/Rafli1709/plaidgrid.git"
                        url = "https://github.com/Rafli1709/plaidgrid"
                    }
                }
            }
        }
        // Only the zip for Maven Central is signed: building, testing and the folder for an app need no key.
        if (forCentral) {
            apply(plugin = "signing")
            extensions.configure<SigningExtension> {
                useGpgCmd()
                sign(extensions.getByType<PublishingExtension>().publications)
            }
        }
        val toCentral = tasks.withType<PublishToMavenRepository>().matching { it.name.endsWith("ToCentralRepository") }
        toCentral.configureEach { dependsOn(cleanCentral) }
        centralBundle.configure { dependsOn(toCentral) }
    }
}
