"""Test-only permit issuer; never a production authority."""
import json
import secrets
import subprocess
import tempfile
from pathlib import Path

import r00_artifact_journal as j
import r00_artifact_recovery_authority as a


def permit_args(state, pin, generation, *, expected_consumed=False, now, **changes):
    raw = j.custody.read_bounded(state / j.p.JOURNAL, j.MAX_JOURNAL)
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        key, der, message, sig = [root / n for n in ('key.pem', 'key.der', 'message', 'sig')]
        def openssl(*args):
            subprocess.run([j.signed.OPENSSL, *args], check=True, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=15)
        openssl('genpkey', '-algorithm', 'ED25519', '-out', str(key))
        openssl('pkey', '-in', str(key), '-pubout', '-outform', 'DER', '-out', str(der))
        public = der.read_bytes()
        key_pin, state_id, challenge = j.signed.sha(public), secrets.token_hex(32), secrets.token_hex(32)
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
