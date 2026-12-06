# R00.34E — Offline runtime integrity verification engine

Base: e45def678f755911ba6823ac87e43de5126a1af4. Official reference: https://gradle.org/release-checksums/ . Gradle 8.10.2 and 8.11.1 bin ZIP digests rechecked; both wrapper JARs have the same published digest. These are EOL versions, retained for qualification only, not endorsed for production.

Linux/Python 3.9+ offline verifier reads actual bytes with SHA-256, rejects missing/empty/oversized/nonregular files and final-component symlinks, checks file identity during reading, and enforces a deliberately strict subset of wrapper properties (fixed HTTPS URL, binary-only distribution, checksum, cache paths, duplicate and unknown keys rejected). No downloads, extraction, subprocesses, dependency installation or execution. Trusted private staging directory and trusted interpreter/source required; parent-directory symlinks, post-verification replacement, launcher scripts, extracted caches and Java/Gradle runtime trust are not qualified. Exit 0 means these three local byte/config checks only; never execution or release authorization.

Local test execution: 11/11 unittest methods passed on Linux with synthetic inputs, including 11 wrapper property mutation subcases. Tested engine blob 9c89bb2b5fcd8c750dd2af129f7720a67255ac5c; test blob bedb29d575b4805e8276dc0ff650fbc0be256a6f. Real pins rejected synthetic inputs. No actual Gradle distribution or Wrapper JAR downloaded or verified. No live CI or full regression run.

From repository root: python3 -m unittest discover -s tooling/android -p test_r00_runtime_integrity.py -v

Offline verification: python3 tooling/android/r00_runtime_integrity.py --version 8.10.2 --archive /trusted/staging/gradle-8.10.2-bin.zip --jar /trusted/staging/gradle-wrapper.jar --properties /trusted/staging/gradle-wrapper.properties

Next: obtain real archives from official sources, record actual byte results for both versions, qualify generated wrapper launchers and isolated cache, pin other runtimes, and validate Gradle dependency verification and locks. Do not use this tool as an execution gate yet. CI and production HOLD; R01–R16 remain locked.
