"""Read-only GitHub metadata collector. No artifact download, write or release API."""
import http.client
import json
import re
import ssl
import time

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody
import r00_artifact_signed_custody as signed
import r00_artifact_github_provenance as provenance

HOST = "api.github.com"
API_VERSION = "2022-11-28"
BASE = "/repos/" + custody.REPOSITORY + "/actions/runs/"
SOCKET_TIMEOUT = 10
COLLECTION_BUDGET = 60
TOKEN = re.compile(r"[A-Za-z0-9_]{20,512}\Z")

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def endpoint_paths(expected):
    custody.check_identity(expected)
    require(expected["runAttempt"] == 1, "rerun collection not qualified")
    run = BASE + str(expected["runId"])
    return {"run": run, "attempt": run + "/attempts/1", "listing": run + "/artifacts?per_page=100"}

def check_token(token):
    require(isinstance(token, str) and TOKEN.fullmatch(token), "invalid GitHub token format")
    return token

def _remaining(deadline):
    left = deadline - time.monotonic()
    require(left > 0, "collection time budget exceeded")
    return min(SOCKET_TIMEOUT, left)

def _header(response, name):
    values = [value for key, value in response.getheaders() if key.lower() == name.lower()]
    require(len(values) <= 1, "ambiguous response header")
    return values[0] if values else None

def _get(path, allowed_paths, token, deadline):
    require(path in allowed_paths, "endpoint outside allowlist")
    check_token(token)
    context = ssl.create_default_context()
    require(context.check_hostname and context.verify_mode == ssl.CERT_REQUIRED,
            "TLS certificate validation required")
    # Direct fixed-host HTTPS connection; no proxy environment, redirects or URL
    # supplied by a response. Connection closes after every response.
    conn = http.client.HTTPSConnection(HOST, 443, timeout=_remaining(deadline), context=context)
    try:
        conn.request("GET", path, headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": API_VERSION,
            "User-Agent": "Negresco-Finance-R00-Metadata-Collector",
            "Accept-Encoding": "identity",
            "Connection": "close"
        })
        with conn.getresponse() as response:
            require(response.status == 200, "GitHub metadata request rejected")
            require(_header(response, "Location") is None, "unexpected redirect header")
            require(_header(response, "Link") is None, "paginated metadata not qualified")
            content_type = (_header(response, "Content-Type") or "").split(";", 1)[0].strip().lower()
            require(content_type in ("application/json", "application/vnd.github+json"), "unexpected response format")
            encoding = _header(response, "Content-Encoding")
            require(encoding is None or encoding.strip().lower() == "identity", "compressed metadata rejected")
            length = _header(response, "Content-Length")
            transfer = _header(response, "Transfer-Encoding")
            require(transfer is None or (transfer.lower().strip() == "chunked" and length is None),
                    "ambiguous HTTP framing")
            declared = None
            if length is not None:
                require(re.fullmatch(r"[0-9]{1,10}", length), "invalid response length")
                declared = int(length)
                require(0 < declared <= provenance.MAX_METADATA, "response size limit")
            chunks = []
            size = 0
            while True:
                _remaining(deadline)
                chunk = response.read1(min(65536, provenance.MAX_METADATA + 1 - size))
                if not chunk:
                    break
                chunks.append(chunk)
                size += len(chunk)
                require(size <= provenance.MAX_METADATA, "response size limit")
            _remaining(deadline)
            require(size > 0 and (declared is None or declared == size), "incomplete response")
            raw = b"".join(chunks)
            doc = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=policy.unique_pairs,
                             parse_constant=policy.nonfinite)
            require(isinstance(doc, dict), "invalid metadata object")
            return raw, doc
    finally:
        conn.close()

def collect(expected, token, archive_sha, archive_bytes):
    """Observe two consecutive complete metadata sets; reject any disagreement.

    TLS authenticates the host using the system trust store. It does not make
    a portable signed attestation. Token read-only scope is operator-provisioned,
    not established by this client. The observation is not atomic at GitHub.
    """
    paths = endpoint_paths(expected)
    check_token(token)
    custody.checked_digest(archive_sha)
    require(type(archive_bytes) is int and 0 < archive_bytes <= custody.MAX_ZIP, "invalid archive size")
    deadline = time.monotonic() + COLLECTION_BUDGET
    allowed = frozenset(paths.values())
    observed = []
    for _ in range(2):
        snapshot = {}
        for name, path in paths.items():
            snapshot[name] = _get(path, allowed, token, deadline)
            if name in ("run", "attempt"):
                provenance.check_run(snapshot[name][1], expected)
        validated = provenance.validate_metadata(
            snapshot["run"][1], snapshot["attempt"][1], snapshot["listing"][1],
            expected, archive_sha, archive_bytes)
        observed.append(snapshot)
    require(all(observed[0][name][1] == observed[1][name][1] for name in paths),
            "metadata changed during collection")
    _remaining(deadline)
    pins = {name: signed.sha(observed[1][name][0]) for name in paths}
    return dict(validated, metadataPins=pins, tlsHost=HOST, apiVersion=API_VERSION,
                observationPasses=2, trustSource="DIRECT_HTTPS_SYSTEM_TRUST_STORE",
                portableAttestationVerified=False, githubProvenanceVerified=False,
                releaseAuthorization=False, decision="HOLD")

def verify_collected(archive, anchor, trusted_anchor_sha, expected, token):
    raw = custody.read_bounded(archive, custody.MAX_ZIP)
    observed = collect(expected, token, signed.sha(raw), len(raw))
    verified = custody.verify_zip(archive, anchor, trusted_anchor_sha, expected)
    require(verified["archiveSha256"] == observed["archiveSha256"], "archive changed between checks")
    return dict(observed, manifestSha256=verified["manifestSha256"],
                verifiedFiles=verified["verifiedFiles"], totalBytes=verified["totalBytes"],
                releaseAuthorization=False, decision="HOLD")
