# Publishing the Android SDK to Maven Central

Nothing in this repository publishes by itself. The build creates a **signed bundle**. You upload it
to the Maven Central Portal by hand. No credentials or keys are stored in the repository.

The modules are published under group `com.iautilabs.platform` (`GROUP` in `gradle.properties`), with
version `VERSION_NAME` (it follows the npm version): `core`, `cloud`, `android`, `review`, `update`, `sentry`, `ui`. Each one
has a POM (name, description, URL, MIT licence, developer, SCM), a sources jar, a javadoc jar and an
`.asc` signature for every file.

## One-time setup

1. **Central Portal account.** Sign up at <https://central.sonatype.com> (GitHub sign-in works).
   The legacy OSSRH (`s01.oss.sonatype.org`) is closed. Use the Portal only.

2. **Verify the namespace `com.iautilabs`.** In the Portal, open *Namespaces* → *Add Namespace* and enter
   `com.iautilabs`. This one namespace covers `com.iautilabs.platform`. The Portal shows a
   verification key. Add it as a DNS **TXT** record on the apex `iautilabs.com`:

   ```
   iautilabs.com.  TXT  "<verification key from the Portal>"
   ```

   Then click *Verify Namespace*. DNS can take a few minutes to propagate. You can remove the record
   once the namespace shows *Verified*.

3. **GPG key.** Create a signing key and publish its public half to a key server. Central checks
   signatures against public key servers.

   ```sh
   gpg --full-generate-key                      # RSA 4096 (or ed25519), with a passphrase
   gpg --list-secret-keys --keyid-format=long   # note the key id after "sec   rsa4096/"
   gpg --keyserver keyserver.ubuntu.com --send-keys <KEY_ID>
   gpg --keyserver keys.openpgp.org --send-keys <KEY_ID>
   ```

   Keep a backup of the secret key outside the repository.

4. **Portal user token** (only for the optional upload from the command line). In the Portal, open
   *Account* → *Generate User Token*. You get a username and a password.

## Signing properties

The build reads two Gradle properties. Never commit them:

| Gradle property | Environment variable (Gradle maps it) | Value |
|---|---|---|
| `signingInMemoryKey` | `ORG_GRADLE_PROJECT_signingInMemoryKey` | The ASCII-armoured secret key: `gpg --armor --export-secret-keys <KEY_ID>` |
| `signingInMemoryKeyPassword` | `ORG_GRADLE_PROJECT_signingInMemoryKeyPassword` | Its passphrase |

Put them in `~/.gradle/gradle.properties` (outside the repo; a multi-line key needs the newlines
written as `\n`) or export them in the shell or CI secrets:

```sh
export ORG_GRADLE_PROJECT_signingInMemoryKey="$(gpg --armor --export-secret-keys <KEY_ID>)"
export ORG_GRADLE_PROJECT_signingInMemoryKeyPassword='…'
```

Without them, `publishToMavenLocal` still works unsigned. `centralBundle` stops with an error.

## Each release

1. Set `VERSION_NAME` in `gradle.properties` (Central never accepts the same version twice) and
   update the version in `docs/android.md`.
2. Build, test and bundle. Use JDK 17 and an Android SDK (`local.properties` with `sdk.dir`):

   ```sh
   cd sdks/android
   ./gradlew clean test centralBundle
   ```

   The bundle is `build/central/iauti-platform-android-<version>-bundle.zip`: all seven modules in
   Maven layout, with POMs, sources, javadoc, `.asc` signatures and checksums.

3. Upload the bundle in the Portal: *Publish Component* → choose the zip → *Publish Component*.
   Or upload it from the command line with the user token:

   ```sh
   TOKEN=$(printf '%s:%s' "$PORTAL_USER" "$PORTAL_PASSWORD" | base64)
   curl --fail -H "Authorization: Bearer $TOKEN" \
     -F bundle=@build/central/iauti-platform-android-<version>-bundle.zip \
     'https://central.sonatype.com/api/v1/publisher/upload?publishingType=USER_MANAGED'
   ```

4. In the Portal, under *Deployments*, wait for *Validated*, check the file list, and click
   *Publish*. Artifacts show up on `repo1.maven.org` within about 30 minutes. Search can take
   longer.

5. Update the Install section of `docs/android.md`: drop the clone step, and keep only
   `mavenCentral()` and the `implementation("com.iautilabs.platform:…")` lines.
