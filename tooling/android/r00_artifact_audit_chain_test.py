"""Synthetic inventory tests; individual permit authentication is a separate gate."""
import json
import unittest

import r00_artifact_audit_chain as c
import r00_artifact_audit_verifier as v


class AuditChainTests(unittest.TestCase):
    def setUp(self):
        self.state = 'a'*64
        self.ids = ['b'*64, 'c'*64, 'd'*64]
        self.records = {tx: self.record(tx) for tx in self.ids}
        self.raw = c.build(self.state, self.ids, self.records)
        self.cp = self.checkpoint(self.raw)

    @staticmethod
    def record(tx):
        doc = dict.fromkeys(v.FIELDS, '')
        doc.update(version=1, scope='R00_RECOVERY_PRE_CLEAR_AUDIT_ONLY', transactionId=tx,
                   journalClearConfirmed=False, releaseAuthorization=False, decision='HOLD')
        return c.canonical(doc)

    @staticmethod
    def checkpoint(raw):
        doc = json.loads(raw)
        return dict(manifest_pin=c.signed.sha(raw), count=doc['count'], head_pin=doc['headSha256'])

    def verify(self, raw=None, records=None, **changes):
        return c.verify(self.raw if raw is None else raw, self.records if records is None else records,
                        state_id=self.state, **dict(self.cp, **changes))

    def test_valid(self):
        result = self.verify()
        self.assertTrue(result['suppliedInventoryMatched'])
        self.assertFalse(result['ledgerCompletenessVerified'] or result['releaseAuthorization'])

    def test_empty_genesis(self):
        raw = c.build(self.state, [], {})
        self.assertEqual(self.verify(raw, {}, **self.checkpoint(raw))['count'], 0)

    def test_missing_record(self):
        with self.assertRaises(ValueError):
            self.verify(records={k:v for k,v in self.records.items() if k != self.ids[0]})

    def test_extra_record(self):
        with self.assertRaises(ValueError):
            self.verify(records=dict(self.records, **{'e'*64:self.record('e'*64)}))

    def test_changed_record(self):
        with self.assertRaises(ValueError):
            self.verify(records=dict(self.records, **{self.ids[0]:self.records[self.ids[0]]+b' '}))

    def test_duplicate_transaction(self):
        with self.assertRaises(ValueError):
            c.build(self.state, [self.ids[0]]*3, self.records)

    def test_wrong_checkpoint(self):
        with self.assertRaises(ValueError):
            self.verify(head_pin='0'*64)
        with self.assertRaises(ValueError):
            self.verify(count=2)
        with self.assertRaises(ValueError):
            self.verify(manifest_pin='0'*64)

    def test_reordered_against_pin(self):
        raw = c.build(self.state, self.ids[::-1], self.records)
        with self.assertRaises(ValueError):
            self.verify(raw)

    def test_modified_link_even_with_new_manifest_pin(self):
        doc = json.loads(self.raw)
        doc['entries'][1]['previousSha256'] = '0'*64
        raw = c.canonical(doc)
        with self.assertRaises(ValueError):
            self.verify(raw, **self.checkpoint(raw))

    def test_duplicate_json(self):
        raw = self.raw.replace(b'{', b'{"version":1,', 1)
        with self.assertRaises(ValueError):
            self.verify(raw, manifest_pin=c.signed.sha(raw))

    def test_release_claim(self):
        doc = json.loads(self.raw)
        doc['releaseAuthorization'] = True
        raw = c.canonical(doc)
        with self.assertRaises(ValueError):
            self.verify(raw, **self.checkpoint(raw))

    def test_state_binding(self):
        raw = c.build('e'*64, self.ids, self.records)
        with self.assertRaises(ValueError):
            self.verify(raw, **self.checkpoint(raw))

    def test_valid_extension(self):
        old = c.build(self.state, self.ids[:2], {k:self.records[k] for k in self.ids[:2]})
        result = c.verify_extension(old, self.raw, self.records, state_id=self.state,
                                    previous_checkpoint=self.checkpoint(old), current_checkpoint=self.cp)
        self.assertTrue(result['appendOnlyExtensionVerified'])

    def test_forked_prefix(self):
        old = c.build(self.state, self.ids[:2], {k:self.records[k] for k in self.ids[:2]})
        fork = c.build(self.state, self.ids[::-1], self.records)
        with self.assertRaises(ValueError):
            c.verify_extension(old, fork, self.records, state_id=self.state,
                               previous_checkpoint=self.checkpoint(old), current_checkpoint=self.checkpoint(fork))

    def test_rollback(self):
        old_records = {k:self.records[k] for k in self.ids[:2]}
        old = c.build(self.state, self.ids[:2], old_records)
        with self.assertRaises(ValueError):
            c.verify_extension(self.raw, old, old_records, state_id=self.state,
                               previous_checkpoint=self.cp, current_checkpoint=self.checkpoint(old))

    def test_noop_extension(self):
        with self.assertRaises(ValueError):
            c.verify_extension(self.raw, self.raw, self.records, state_id=self.state,
                               previous_checkpoint=self.cp, current_checkpoint=self.cp)


if __name__ == '__main__':
    unittest.main()
