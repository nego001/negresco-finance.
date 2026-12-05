"""Integrated synthetic Ed25519 checkpoint and recovery permit verification."""
import json
import unittest
import r00_artifact_audit_checkpoint as c
import r00_artifact_audit_verifier_test as fixtures


class AuditCheckpointTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.AuditVerifierTests('test_valid_read_only')
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.state = self.f.args['state_id']
        self.tx = self.f.args['transaction_id']
        self.records = {self.tx: self.f.audit}
        self.contexts = {self.tx: dict(policy=self.f.policy, registry=self.f.registry, args=dict(self.f.args))}
        self.previous = c.chain.build(self.state, [], {})
        self.current = c.chain.build(self.state, [self.tx], self.records)
        self.prior = self.cp(self.previous)
        self.prior_context = c.context_digest([], {})
        self.now = self.f.f.now
        root = self.f.f.f.root
        self.key, pub = root / 'checkpoint.pem', root / 'checkpoint.der'
        self.f.f.f.openssl('genpkey', '-algorithm', 'ED25519', '-out', str(self.key))
        self.f.f.f.openssl('pkey', '-in', str(self.key), '-pubout', '-outform', 'DER', '-out', str(pub))
        self.der = pub.read_bytes()
        self.pin = c.signed.sha(self.der)
        self.challenge = 'e'*64

    @staticmethod
    def cp(raw):
        doc = json.loads(raw)
        return dict(manifest_pin=c.signed.sha(raw), count=doc['count'], head_pin=doc['headSha256'])

    def sign(self, **changes):
        doc = dict(version=1, scope='R00_SIGNED_AUDIT_CHECKPOINT_ONLY', repository=c.custody.REPOSITORY,
                   stateId=self.state, keySha256=self.pin, challenge=self.challenge, issuedAt=self.now,
                   expiresAt=self.now+60, previous=self.prior, current=self.cp(self.current),
                   contextsSha256=c.context_digest(list(self.records), self.contexts),
                   previousContextsSha256=self.prior_context, releaseAuthorization=False)
        doc.update(changes)
        raw = c.chain.canonical(doc)
        root = self.f.f.f.root
        msg, sig = root / 'checkpoint-msg', root / 'checkpoint-sig'
        msg.write_bytes(c.signed.DOMAIN+c.DOMAIN+raw)
        self.f.f.f.openssl('pkeyutl', '-sign', '-inkey', str(self.key), '-rawin', '-in', str(msg), '-out', str(sig))
        return raw, sig.read_bytes()

    def verify(self, signed_pair=None, **changes):
        raw, sig = self.sign() if signed_pair is None else signed_pair
        args = dict(previous=self.previous, current=self.current, records=self.records, contexts=self.contexts,
                    permit=raw, signature=sig, public_der=self.der, state_id=self.state, trusted_key_pin=self.pin,
                    challenge=self.challenge, previous_checkpoint=self.prior, previous_contexts_pin=self.prior_context,
                    now=self.now)
        return c.verify(**dict(args, **changes))

    def test_valid(self):
        r = self.verify()
        self.assertEqual(r['individualPermitsVerified'], 1)
        self.assertTrue(r['checkpointSignatureVerified'])
        self.assertFalse(r['releaseAuthorization'] or r['ledgerCompletenessVerified'])

    def test_bad_signature(self):
        with self.assertRaises(ValueError): self.verify(signature=b'x'*64)

    def test_wrong_key(self):
        with self.assertRaises(ValueError): self.verify(trusted_key_pin='0'*64)

    def test_wrong_challenge(self):
        with self.assertRaises(ValueError): self.verify(challenge='0'*64)

    def test_expired(self):
        with self.assertRaises(ValueError): self.verify(now=self.now+60)

    def test_release_claim(self):
        with self.assertRaises(ValueError): self.verify(self.sign(releaseAuthorization=True))

    def test_prior_pin(self):
        with self.assertRaises(ValueError): self.verify(previous_contexts_pin='0'*64)

    def test_missing_context(self):
        with self.assertRaises(ValueError): self.verify(contexts={})

    def test_context_substitution(self):
        item = dict(self.contexts[self.tx], args=dict(self.f.args, observed_at=self.now-1))
        with self.assertRaises(ValueError): self.verify(contexts={self.tx:item})

    def test_signed_bad_individual_permit(self):
        doc = json.loads(self.records[self.tx])
        doc['signatureHex'] = '00'*64
        raw = c.chain.canonical(doc)
        self.records[self.tx] = raw
        self.contexts[self.tx]['args']['audit_pin'] = c.signed.sha(raw)
        self.current = c.chain.build(self.state, [self.tx], self.records)
        with self.assertRaises(ValueError): self.verify()

    def test_no_extension(self):
        self.previous = self.current
        self.prior = self.cp(self.previous)
        self.prior_context = c.context_digest([self.tx], self.contexts)
        with self.assertRaises(ValueError): self.verify()

    def test_bad_context_digest(self):
        with self.assertRaises(ValueError): self.verify(self.sign(contextsSha256='0'*64))


if __name__ == '__main__':
    unittest.main()
