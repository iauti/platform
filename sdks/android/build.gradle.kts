plugins {
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
}

// Maven Central-ready publishing for every module. Nothing is published from here yet:
// `./gradlew publishToMavenLocal` works; Central needs credentials and a signing key
// (signingInMemoryKey / signingInMemoryKeyPassword Gradle properties).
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
                        url.set("https://github.com/gugell/app-ops")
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
                            url.set("https://github.com/gugell/app-ops")
                            connection.set("scm:git:https://github.com/gugell/app-ops.git")
                        }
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
