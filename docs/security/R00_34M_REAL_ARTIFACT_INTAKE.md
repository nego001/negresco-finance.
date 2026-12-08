# R00.34M — Real artifact qualification intake (partial)

Base af8b8766bda19c5c874d9423e112400fb3070868. Added an offline four-artifact intake with exact pinned SHA-256, exact JAR size, bounded streaming ZIP reads, no final-component symlinks or FIFOs, descriptor-relative reads and file identity checks. Ten local Linux unit tests passed in 0.873s (including four false official pins rejected). Tested gate and test blob IDs in JSON report. Trusted staging parent required; no guarantee against same-UID modifications after verification. JARs are retained as the exact verified bytes, not reopened for integration.

Extended the R00.34L pipeline to accept only existing embedded artifact pins and exact matching bytes before sealing. Default fixture behavior retained. Added namespace mapping and private propagation prerequisite checks for real JARs; these are supplementary checks, not proof of confinement. This extension and the --integrated path have NOT been executed; local tests cover offline intake only. ZIPs are verified as archive bytes only; no extraction, execution or staged transfer. No official local input acquired.

Network probes (HTTPS HEAD to both Gradle ZIPs and v8.10.2 upstream raw JAR) failed with curl exit 6 (DNS). The alternate download tool failed too. R00.34F official JAR verification remains historical connector evidence. Local OpenSSL 3.5.5 executable SHA-256 observed, RFC 8032 Ed25519 test 2 valid signature accepted, modified one-byte message rejected. This is functional evidence, not independent provenance, package signature or vulnerability qualification. No production trust root, no real pipeline run, no CI or full regression. No release or execution authorization.

## Reproduce official byte checks on a trusted network-enabled Linux host

Use Bash, from repository root; new private staging directory; download only:
```bash
set -euo pipefail
umask 077
stage=$(mktemp -d)
for v in 8.10.2 8.11.1; do
  curl --fail --location --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 900 --retry 2 -o "$stage/gradle-$v-bin.zip" "https://downloads.gradle.org/distributions/gradle-$v-bin.zip"
  curl --fail --location --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 90 --retry 2 -o "$stage/gradle-wrapper-$v.jar" "https://raw.githubusercontent.com/gradle/gradle/v$v/gradle/wrapper/gradle-wrapper.jar"
done
python3 -I -B tooling/android/r00_real_artifact_gate.py "$stage"
printf 'STAGING=%s\n' "$stage"
```
Keep the verified files private; no extraction or execution. If network or byte verification fails, stop. Integrated probe is a separate unqualified step requiring disposable trusted Linux root supervisor, matching namespace mappings, private mounts and source readable by receiver; do not run on production or alter production permissions. Inside a disposable lab, use:
```bash
unshare --user --map-users=0:0:65535 --map-groups=0:0:65535 --mount --net --fork --propagation private /usr/bin/python3 -I -B tooling/android/r00_real_artifact_gate.py "$stage" --integrated
```
Record actual results before any advancement. R00 IN_PROGRESS; R01–R16 LOCKED; CI and production HOLD.
