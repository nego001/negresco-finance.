import pathlib
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET
from sqlcipher_financial_qualification_m214 import expected_cases, verify

class EvidenceAudit(unittest.TestCase):
    def test_source_inventory(self):
        classes, expected = expected_cases()
        root = pathlib.Path(__file__).resolve().parents[1] / "sqlcipher-android-lab/src/androidTest/kotlin/com/negresco/finance/sqlcipher/lab"
        actual = set()
        for cls in classes:
            source = (root / (cls.rsplit(".", 1)[-1] + ".kt")).read_text(encoding="utf-8")
            names = re.findall(r"@Test fun (\w+)\(", source)
            self.assertEqual(len(names), len(set(names)))
            actual.update((cls, name) for name in names)
        self.assertEqual(actual, expected)

    def exercise(self, mutation=None):
        _, expected = expected_cases()
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            suite = ET.Element("testsuite", tests="106", failures="0", errors="0", skipped="1")
            for cls, name in sorted(expected):
                ET.SubElement(suite, "testcase", classname=cls, name=name)
            other = ET.SubElement(suite, "testcase", classname="Unrelated", name="optional")
            ET.SubElement(other, "skipped")
            if mutation:
                mutation(suite)
            ET.ElementTree(suite).write(root / "TEST-fixture.xml", encoding="utf-8")
            return verify(root)

    def test_positive(self):
        self.assertEqual(self.exercise(), 105)

    def test_missing(self):
        with self.assertRaises(RuntimeError):
            self.exercise(lambda suite: suite.remove(suite[0]))

    def test_duplicate(self):
        with self.assertRaises(RuntimeError):
            self.exercise(lambda suite: suite.append(suite[0]))

    def test_failed_skipped_error(self):
        for state in ("failure", "skipped", "error"):
            with self.subTest(state=state), self.assertRaises(RuntimeError):
                self.exercise(lambda suite: ET.SubElement(suite[0], state))

    def test_contradictory_suite_counters(self):
        for field, value in (("tests", "105"), ("failures", "1"), ("errors", "1"), ("skipped", "0")):
            with self.subTest(field=field), self.assertRaises(RuntimeError):
                self.exercise(lambda suite: suite.set(field, value))

    def test_unaccounted_nested_case(self):
        with self.assertRaises(RuntimeError):
            self.exercise(lambda suite: ET.SubElement(ET.SubElement(suite, "wrapper"), "testcase",
                                                       classname="Unrelated", name="nested"))

    def test_suite_level_error(self):
        with self.assertRaises(RuntimeError):
            self.exercise(lambda suite: ET.SubElement(suite, "error"))

    def test_unknown(self):
        with self.assertRaises(RuntimeError):
            self.exercise(lambda suite: suite[0].set("name", "unknown"))

if __name__ == "__main__":
    unittest.main()
