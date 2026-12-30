plugins {
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
}

// Maven Central-ready publishing for every module. Nothing is published from here: see PUBLISHING.md.
// - `./gradlew publishToMavenLocal`: unsigned, for local use.
// - `./gradlew centralBundle`: signs every module (signingInMemoryKey / signingInMemoryKeyPassword
//   Gradle properties, or ORG_GRADLE_PROJECT_signingInMemoryKey / …Password env vars) and zips them as a
//   Central Portal bundle in build/central/. Uploading it is a manual step at central.sonatype.com.
val centralStaging = layout.buildDirectory.dir("central-staging")
val releaseVersion = property("VERSION_NAME") as String

subprojects {
    group = property("GROUP") as String
    version = property("VERSION_NAME") as String

    plugins.withId("maven-publish") {
        apply(plugin = "signing")
        afterEvaluate {
            extensions.configure<PublishingExtension> {
                publications.withType<MavenPublication>().configureEach {
                    pom {
                        name.set("IAUTI Platform ${project.name}")
                        description.set(project.description ?: "IAUTI Platform SDK for Android and the JVM")
                        url.set("https://github.com/iauti/platform")
                        licenses {
                            license {
                                name.set("MIT License")
                                url.set("https://opensource.org/licenses/MIT")
                            }
                        }
                        developers {
                            developer {
                                id.set("gugell")
                                name.set("Ilia Gutu")
                            }
                        }
                        scm {
                            url.set("https://github.com/iauti/platform")
                            connection.set("scm:git:https://github.com/iauti/platform.git")
                        }
                    }
                }
            }
            extensions.configure<PublishingExtension> {
                repositories {
                    maven {
                        name = "centralStaging"
                        url = uri(centralStaging)
                    }
                }
            }
            tasks.withType<PublishToMavenRepository>()
                .matching { it.name.endsWith("ToCentralStagingRepository") }
                .configureEach {
                    doFirst {
                        if (project.findProperty("signingInMemoryKey") == null) {
                            throw GradleException(
                                "Maven Central needs signed artifacts: set signingInMemoryKey and " +
                                    "signingInMemoryKeyPassword (see sdks/android/PUBLISHING.md).",
                            )
                        }
                    }
                }
            extensions.configure<SigningExtension> {
                val key = findProperty("signingInMemoryKey") as String?
                if (key != null) {
                    useInMemoryPgpKeys(key, findProperty("signingInMemoryKeyPassword") as String?)
                    sign(extensions.getByType<PublishingExtension>().publications)
                }
            }
        }
    }
}

// A Central Portal bundle: every module's jars/AARs, sources, javadoc, POM, .asc signatures and
// checksums in the Maven repository layout. Upload it by hand (PUBLISHING.md); no credentials here.
tasks.register<Zip>("centralBundle") {
    group = "publishing"
    description = "Signs every module and zips them for upload to the Maven Central Portal."
    dependsOn(subprojects.map { "${it.path}:publishAllPublicationsToCentralStagingRepository" })
    from(centralStaging) {
        include("**/$releaseVersion/**")
        exclude("**/maven-metadata*")
    }
    archiveFileName.set("iauti-platform-android-$releaseVersion-bundle.zip")
    destinationDirectory.set(layout.buildDirectory.dir("central"))
}
