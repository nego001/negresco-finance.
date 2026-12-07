# R00.34F — Real binary qualification (partial)

Base bc61a8382553326aad1df9a48df279f51e488fd0. Independently fetched base64 content of both Wrapper JARs from official Gradle repository tags v8.10.2 and v8.11.1, decoded the bytes, computed SHA-256 using a standalone JavaScript implementation in the restricted execution isolate, and compared to https://gradle.org/release-checksums/. Four known-answer vectors passed (empty, abc, 56-byte standard vector, one million a). Both JARs are 43583 bytes and match the official checksum; identical content/blob, not two distinct binaries. No JAR execution. R00.34E Python engine was not run over these bytes.

The same retrieval and hashing process inventoried the four upstream launcher script references; two distinct script contents. These are reference observations, not independently published script checksums, not an audit of generated Expo/project launchers and not execution approval.

Direct curl requests for both Gradle ZIPs and both raw GitHub JARs in the local execution container failed with exit 6 (DNS resolution). Neither ZIP was retrieved or hashed. No archive extraction, cache qualification, Java execution, dependency resolution, Python regression or live CI performed. Both Gradle releases are EOL; retained only for compatibility qualification. No dependency upgrades, workflow changes or production approval.

## Reproduce the missing ZIP checks on a network-enabled Linux host

The following command is Bash (invoke bash from fish). It creates a new private directory, downloads only, checks the pinned hashes and prints the staging path. Do not execute/extract downloaded artifacts. HTTPS redirects are restricted to HTTPS; no checksum is downloaded from the same request. A PASS verifies ZIP bytes only, not installed tools or runtime integrity.

```bash
set -euo pipefail
umask 077
stage=$(mktemp -d)
cd "$stage"
curl --fail --location --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 15 --max-time 900 -o gradle-8.10.2-bin.zip https://downloads.gradle.org/distributions/gradle-8.10.2-bin.zip
printf '%s  %s\n' '31c55713e40233a8303827ceb42ca48a47267a0ad4bab9177123121e71524c26' gradle-8.10.2-bin.zip | sha256sum --check --strict
curl --fail --location --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 15 --max-time 900 -o gradle-8.11.1-bin.zip https://downloads.gradle.org/distributions/gradle-8.11.1-bin.zip
printf '%s  %s\n' 'f397b287023acdba1e9f6fc5ea72d22dd63669d59ed4a289a29b1a76eee151c6' gradle-8.11.1-bin.zip | sha256sum --check --strict
printf 'STAGING=%s\n' "$stage"
```

Record output from real checks before advancing. Next: qualify actual generated wrappers/properties/launchers, immutable staging and isolated cache before any runtime invocation; resolve transitive dependencies with verified metadata and locks. R00 remains IN_PROGRESS, R01–R16 LOCKED, CI and production HOLD.
