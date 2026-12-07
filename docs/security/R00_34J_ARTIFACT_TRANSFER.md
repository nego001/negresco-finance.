# R00.34J — Secure artifact transfer laboratory

Base cc7af34ed5b66fa1cd230c170ffdd99c68ae7af0. Linux 6.18.64, outer UID 0. Exact tested blobs are listed in JSON report. 11/11 unittest methods passed (one cross-process positive case and ten rejection cases). Private Unix SOCK_SEQPACKET socketpair transfers SCM_RIGHTS; receiver checks packet marker, truncation flags, single descriptor, regular file and exact bounded size, four required seals, CLOEXEC and streamed SHA-256. Reject paths close received descriptors; leak counts checked in selected cases. Child creates sealed memfd and receiver confirms write denied EPERM. One integration probe passed: forked sender, verified descriptor, fixed fixture materialized in private tmpfs, remount ro/nosuid/nodev/noexec, write denied EROFS, SHA-256 preserved. No Gradle execution.

Reproduce from tooling/android in a disposable trusted Linux environment:
python3 -m unittest -v test_r00_artifact_transfer.py
unshare --user --map-root-user --mount --net --fork --propagation private /usr/bin/python3 -B r00_transfer_tmpfs_probe.py

Limitations: synthetic input; expected digest and size are trusted test values, not a production manifest. Integration probe retains mount privileges for cleanup; it does not prove malicious privileged process confinement. No peer authentication beyond inherited private socketpair, no cross-UID qualification, no full descriptor audit, no seccomp or chroot integration, no external runtime or actual ZIP checks, no full regression or live CI. Python emitted a warning about fork from a multithreaded process in unit tests; production design should use a dedicated single-threaded sender or spawn/exec boundary, bounded lifetime and independent privilege drop. The probe must only run inside a disposable private namespace. No execution/release approval. R00 IN_PROGRESS, R01–R16 LOCKED, production HOLD.

Next: integrate verified manifest, privilege-separated receiver, lifecycle bounds, immutable staging and full descriptor audit; qualify actual Gradle ZIPs.
