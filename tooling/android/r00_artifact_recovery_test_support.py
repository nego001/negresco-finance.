"""Test-only permit issuer; never a production authority."""
import json
import secrets
import subprocess
import tempfile
from pathlib import Path

import r00_artifact_journal as j
import r00_artifact_recovery_authority as a
import r00_artifact_recovery_policy as enrollment


def openssl(*args):
    subprocess.run([j.signed.OPENSSL, *args], check=True, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, timeout=15)


def enroll(state, pin, generation, *, now):
    root = state.parent / (state.name + '-test-authority')
    root.mkdir(mode=0o700)
    key, der = root / 'key.pem', root / 'key.der'
    openssl('genpkey', '-algorithm', 'ED25519', '-out', str(key))
    openssl('pkey', '-in', str(key), '-pubout', '-outform', 'DER', '-out', str(der))
    enrollment.provision(state, pin, generation, secrets.token_hex(32), j.signed.sha(der.read_bytes()), now=now)


def permit_args(state, pin, generation, *, expected_consumed=False, now, **changes):
    raw = j.custody.read_bounded(state / j.p.JOURNAL, j.MAX_JOURNAL)
    _, policy = enrollment.read_policy(state)
    root = state.parent / (state.name + '-test-authority')
    key, der = root / 'key.pem', root / 'key.der'
    with tempfile.TemporaryDirectory() as temp:
        message, sig = Path(temp) / 'message', Path(temp) / 'sig'
        public = der.read_bytes()
        key_pin, state_id, challenge = j.signed.sha(public), policy['stateId'], secrets.token_hex(32)
        doc = dict(version=1, scope='R00_RECOVERY_PERMIT_ONLY', repository=j.custody.REPOSITORY,
                   stateId=state_id, journalSha256=j.signed.sha(raw), registrySha256=pin,
                   generation=generation, expectedConsumed=expected_consumed, challenge=challenge,
                   keySha256=key_pin, issuedAt=now-1, expiresAt=now+60, releaseAuthorization=False)
        doc.update(changes)
        permit = json.dumps(doc, sort_keys=True).encode()
        message.write_bytes(j.signed.DOMAIN + a.DOMAIN + permit)
        openssl('pkeyutl', '-sign', '-inkey', str(key), '-rawin', '-in', str(message), '-out', str(sig))
        return dict(permit=permit, signature=sig.read_bytes(), public_der=public,
                    trusted_authority_pin=key_pin, state_id=state_id, challenge=challenge,
                    expected_consumed=expected_consumed, now=now)


def authorized_reconcile(state, pin, generation, *, expected_consumed=None, now):
    args = permit_args(state, pin, generation, expected_consumed=expected_consumed is True, now=now)
    return j.reconcile(state, pin, generation, **args)
