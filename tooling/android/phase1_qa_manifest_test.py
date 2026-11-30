import unittest
from phase1_qa_manifest import verify

VALID = """N: android=http://schemas.android.com/apk/res/android
  E: manifest (line=2)
    A: package="com.negresco.finance.phase1qa" (Raw: "com.negresco.finance.phase1qa")
    E: uses-permission (line=3)
      A: android:name(0x01010003)="android.permission.VIBRATE" (Raw: "android.permission.VIBRATE")
    E: application (line=4)
      A: android:debuggable(0x0101000f)=(type 0x12)0xffffffff
      A: android:allowBackup(0x01010280)=(type 0x12)0x0
      E: meta-data (line=5)
        A: android:name(0x01010003)="expo.modules.updates.ENABLED"
        A: android:value(0x01010024)=(type 0x12)0x0
      E: meta-data (line=6)
        A: android:name(0x01010003)="unrelated"
        A: android:value(0x01010024)="{"expo-channel-name":"preview"}"
      E: activity (line=7)
        A: android:name(0x01010003)="com.negresco.finance.security.SyntheticDebugPersistentFinanceActivity"
        A: android:exported(0x01010010)=(type 0x12)0x0
"""


class ManifestTest(unittest.TestCase):
    def test_valid_with_quoted_json(self):
        verify(VALID)

    def test_negative_controls(self):
        for old, new in [
            ("com.negresco.finance.phase1qa", "com.negresco.finance"),
            ("android.permission.VIBRATE", "android.permission.INTERNET"),
            ("debuggable(0x0101000f)=(type 0x12)0xffffffff", "debuggable(0x0101000f)=(type 0x12)0x0"),
            ("allowBackup(0x01010280)=(type 0x12)0x0", "allowBackup(0x01010280)=(type 0x12)0xffffffff"),
            ("expo.modules.updates.ENABLED", "other"),
            ("value(0x01010024)=(type 0x12)0x0", "value(0x01010024)=(type 0x12)0xffffffff"),
            ("exported(0x01010010)=(type 0x12)0x0", "exported(0x01010010)=(type 0x12)0xffffffff"),
            ("SyntheticDebugPersistentFinanceActivity", "OtherActivity"),
            ("E: activity (line=7)", "E: !!!"),
        ]:
            with self.subTest(old=old):
                with self.assertRaises(ValueError):
                    verify(VALID.replace(old, new))


if __name__ == "__main__":
    unittest.main()
