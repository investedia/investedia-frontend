import os
from pathlib import Path
import tempfile
import unittest

from tools import dataset_build


class DatasetBuildTests(unittest.TestCase):
    def test_hashes_input_membership_and_verifies_every_output(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / "source"
            source.mkdir()
            first = source / "first.json"
            first.write_bytes(b"first")
            target = root / "output.json"
            calls = []

            def generate():
                calls.append(True)
                dataset_build.write_if_changed(
                    target, b"".join(path.read_bytes() for path in sorted(source.glob("*.json")))
                )

            def build():
                dataset_build.run(root, "fixture", lambda: source.glob("*.json"),
                                  lambda: root.glob("output*.json"), generate)

            build()
            timestamp = target.stat().st_mtime_ns
            build()
            self.assertEqual(len(calls), 1)
            self.assertEqual(target.stat().st_mtime_ns, timestamp)

            original = first.stat()
            first.write_bytes(b"other")
            os.utime(first, ns=(original.st_atime_ns, original.st_mtime_ns))
            build()
            self.assertEqual(target.read_bytes(), b"other")

            added = source / "second.json"
            added.write_bytes(b"second")
            build()
            self.assertEqual(target.read_bytes(), b"othersecond")
            added.unlink()
            build()
            self.assertEqual(target.read_bytes(), b"other")

            target.write_bytes(b"wrong")
            build()
            self.assertEqual(target.read_bytes(), b"other")
            target.unlink()
            build()
            self.assertEqual(target.read_bytes(), b"other")
            self.assertEqual(len(calls), 6)
