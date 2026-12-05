"""Synthetic API metadata controls; no API calls or artifact uploads."""
import copy
import unittest
import r00_artifact_github_provenance as p

class GithubMetadataTests(unittest.TestCase):
    def setUp(self):
        self.expected = dict(repository=p.custody.REPOSITORY, runId=123, runAttempt=1,
                             artifactId=456, headSha="a"*40, route="negresco-npm-lock-m221")
        repo = dict(id=p.REPOSITORY_ID, full_name=p.custody.REPOSITORY)
        self.run = dict(id=123, run_attempt=1, workflow_id=p.WORKFLOW_ID,
                        repository=repo, head_repository=copy.deepcopy(repo),
                        head_sha=self.expected["headSha"], head_branch=p.BRANCH,
                        path=p.WORKFLOW_PATH, event="workflow_dispatch",
                        status="completed", conclusion="success")
        self.attempt = copy.deepcopy(self.run)
        self.sha = "b"*64
        self.artifact = dict(id=456, name=self.expected["route"], expired=False,
                             size_in_bytes=1234, digest="sha256:"+self.sha,
                             workflow_run=dict(id=123, repository_id=p.REPOSITORY_ID,
                                               head_repository_id=p.REPOSITORY_ID,
                                               head_sha=self.expected["headSha"], head_branch=p.BRANCH))
        self.listing = dict(total_count=1, artifacts=[self.artifact])

    def verify(self):
        return p.validate_metadata(self.run, self.attempt, self.listing,
                                   self.expected, self.sha, 1234)

    def reject(self):
        with self.assertRaises(ValueError):
            self.verify()

    def test_valid(self):
        result = self.verify()
        self.assertTrue(result["metadataConsistent"])
        self.assertFalse(result["githubProvenanceVerified"])
        self.assertFalse(result["releaseAuthorization"])

    def test_wrong_repository(self):
        self.run["repository"]["id"] = 999
        self.reject()

    def test_fork(self):
        self.attempt["head_repository"]["id"] = 999
        self.reject()

    def test_wrong_workflow(self):
        self.run["workflow_id"] = 999
        self.reject()

    def test_wrong_path(self):
        self.run["path"] = ".github/workflows/android-apk.yml"
        self.reject()

    def test_wrong_branch(self):
        self.run["head_branch"] = "main"
        self.reject()

    def test_wrong_commit(self):
        self.attempt["head_sha"] = "c"*40
        self.reject()

    def test_rerun(self):
        self.expected["runAttempt"] = 2
        self.run["run_attempt"] = 2
        self.reject()

    def test_run_advanced(self):
        self.run["run_attempt"] = 2
        self.reject()

    def test_wrong_event(self):
        self.run["event"] = "push"
        self.reject()

    def test_failed_run(self):
        self.attempt["conclusion"] = "failure"
        self.reject()

    def test_unfinished_run(self):
        self.run["status"] = "in_progress"
        self.reject()

    def test_missing_artifact(self):
        self.listing["artifacts"] = []
        self.listing["total_count"] = 0
        self.reject()

    def test_incomplete_listing(self):
        self.listing["total_count"] = 2
        self.reject()

    def test_duplicate_id(self):
        self.listing["artifacts"].append(copy.deepcopy(self.artifact))
        self.listing["total_count"] = 2
        self.reject()

    def test_duplicate_name(self):
        self.listing["artifacts"].append(dict(self.artifact, id=457))
        self.listing["total_count"] = 2
        self.reject()

    def test_wrong_name(self):
        self.artifact["name"] = "app.apk"
        self.reject()

    def test_expired(self):
        self.artifact["expired"] = True
        self.reject()

    def test_wrong_size(self):
        self.artifact["size_in_bytes"] = 1235
        self.reject()

    def test_missing_digest(self):
        del self.artifact["digest"]
        self.reject()

    def test_wrong_digest(self):
        self.artifact["digest"] = "sha256:"+"0"*64
        self.reject()

    def test_wrong_artifact_origin(self):
        self.artifact["workflow_run"]["id"] = 999
        self.reject()

    def test_wrong_artifact_head(self):
        self.artifact["workflow_run"]["head_sha"] = "0"*40
        self.reject()

if __name__ == "__main__":
    unittest.main()
