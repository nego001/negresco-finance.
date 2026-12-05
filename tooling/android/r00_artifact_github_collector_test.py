"""Synthetic HTTP responses only; no real network, token or workflow execution."""
import copy
import io
import json
import time
import unittest
from unittest.mock import patch
import r00_artifact_github_provenance_test as fixtures
import r00_artifact_github_collector as c

class Response:
    def __init__(self, doc=None, *, status=200, headers=None, raw=None):
        self.status = status
        data = raw if raw is not None else json.dumps(doc).encode()
        self.buffer = io.BytesIO(data)
        self.headers = headers if headers is not None else [
            ("Content-Type", "application/json"), ("Content-Length", str(len(data)))
        ]
    def getheaders(self):
        return self.headers
    def read1(self, size):
        return self.buffer.read(size)
    def __enter__(self):
        return self
    def __exit__(self, *_):
        self.buffer.close()

class CollectorTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.GithubMetadataTests("test_valid")
        self.f.setUp()
        self.token = "synthetic_test_token_123456"
        self.paths = c.endpoint_paths(self.f.expected)
        self.responses = [self.f.run, self.f.attempt, self.f.listing]
        self.connection = patch.object(c.http.client, "HTTPSConnection").start()
        self.addCleanup(patch.stopall)
        self.conn = self.connection.return_value

    def prepare(self, responses):
        self.conn.getresponse.side_effect = responses

    def collect(self):
        return c.collect(self.f.expected, self.token, self.f.sha, 1234)

    def get(self, response):
        self.prepare([response])
        return c._get(self.paths["run"], frozenset(self.paths.values()), self.token,
                      time.monotonic()+10)

    def test_valid_two_passes(self):
        self.prepare([Response(d) for d in self.responses * 2])
        result = self.collect()
        self.assertEqual(result["observationPasses"], 2)
        self.assertFalse(result["githubProvenanceVerified"])
        self.assertFalse(result["releaseAuthorization"])
        self.assertEqual(self.conn.request.call_count, 6)
        for call, path in zip(self.conn.request.call_args_list, list(self.paths.values())*2):
            self.assertEqual(call.args, ("GET", path))
            self.assertEqual(call.kwargs["headers"]["Authorization"], "Bearer "+self.token)
        self.assertEqual(self.connection.call_args.args, (c.HOST,443))
        context = self.connection.call_args.kwargs["context"]
        self.assertTrue(context.check_hostname)
        self.assertEqual(context.verify_mode, c.ssl.CERT_REQUIRED)

    def test_changed_snapshot(self):
        changed = dict(self.f.listing, observation="changed")
        self.prepare([Response(d) for d in self.responses + self.responses[:2] + [changed]])
        with self.assertRaises(ValueError):
            self.collect()

    def test_rerun_early_rejection(self):
        self.f.expected["runAttempt"] = 2
        with self.assertRaises(ValueError):
            self.collect()
        self.connection.assert_not_called()

    def test_unqualified_run_stops_collection(self):
        self.prepare([Response(dict(self.f.run, event="push"))])
        with self.assertRaises(ValueError):
            self.collect()
        self.assertEqual(self.conn.request.call_count,1)

    def test_redirect(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, status=302, headers=[("Location","https://example.invalid/")]))
        self.assertEqual(self.conn.request.call_count,1)

    def test_location_header(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","application/json"),("Location","/elsewhere")]))

    def test_unauthorized(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, status=401))

    def test_rate_limit(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, status=429))

    def test_invalid_token(self):
        self.token += "\r\nX-Fake: test"
        with self.assertRaises(ValueError):
            self.collect()
        self.connection.assert_not_called()

    def test_unapproved_path(self):
        with self.assertRaises(ValueError):
            c._get("/other", frozenset(self.paths.values()), self.token, time.monotonic()+10)
        self.connection.assert_not_called()

    def test_compressed_response(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","application/json"),("Content-Encoding","gzip")]))

    def test_html(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","text/html")]))

    def test_pagination(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","application/json"),("Link","<next>; rel=next")]))

    def test_declared_oversize(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","application/json"),("Content-Length",str(c.provenance.MAX_METADATA+1))]))

    def test_actual_oversize(self):
        with self.assertRaises(ValueError):
            self.get(Response(headers=[("Content-Type","application/json")], raw=b"x"*(c.provenance.MAX_METADATA+1)))

    def test_truncated_length(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","application/json"),("Content-Length","999")]))

    def test_duplicate_header(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","application/json"),("Content-Type","text/html")]))

    def test_ambiguous_framing(self):
        with self.assertRaises(ValueError):
            self.get(Response({}, headers=[("Content-Type","application/json"),("Content-Length","2"),("Transfer-Encoding","chunked")]))

    def test_duplicate_json_key(self):
        with self.assertRaises(ValueError):
            self.get(Response(raw=b'{"id":1,"id":2}'))

    def test_deadline(self):
        with self.assertRaises(ValueError):
            c._get(self.paths["run"], frozenset(self.paths.values()), self.token, time.monotonic()-1)
        self.connection.assert_not_called()

if __name__ == "__main__":
    unittest.main()
