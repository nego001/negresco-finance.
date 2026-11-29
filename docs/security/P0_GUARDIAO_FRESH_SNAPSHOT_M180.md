# M180 — fresh private accessibility snapshot gate

M177 runtime 46207694634 failed before initial Home. M174 telemetry found no-app-owned-node, no-allowlisted-error-marker, process alive, coarse foreground negresco-app. The common legacy snapshot reuses /sdcard/negresco_ui.xml and does not check dump completion text; stale XML is a possible confounder, not a confirmed cause.

M180 scopes a fresh capture implementation to the M157 API35 wrapper. Unique hex filename in /data/local/tmp, require absence before dump, exact successful completion message, bounded XML size/depth/node count, preserve nearest-clickable ancestor geometry. Cleanup and absence confirmed even on failure. Explicitly pass fresh function to M169/M174 because their defaults bind at import. Restore base function in finally. No raw XML output, no new taps, no launch/restart, no timing extension or relaxed proof. Tests simulate failure and cleanup. Actual Android shell path compatibility and result remain pending. No mobile source, lock, production changes. M179 independent distribution CI in progress.

M180 follow-up: use direct shell test exit status to avoid nested shell quoting; update older static contracts to assert explicit fresh snapshot injection and preserve their behavior tests. Supersedes initial M180 commit before runtime homologation.
