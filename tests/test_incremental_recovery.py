import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from tools import news_library_index as article
from tools.search import build_index as search


REPO = Path(__file__).resolve().parents[1]


class IncrementalRecoveryTests(unittest.TestCase):
    def test_article_changes_branch_switch_and_recovery(self):
        real = json.loads((REPO / "assets/globe/news-live.json").read_bytes())["stories"][:2]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            library = root / "assets/globe/library"
            library.mkdir(parents=True)
            out = root / "assets/search"
            index = root / "assets/globe/library-index"
            for name in ("tools/search/extract-catalogues.cjs", "assets/js/learn.js",
                         "assets/js/projects-data.js"):
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(REPO / name, target)

            def git(*args):
                subprocess.run(["git", *args], cwd=root, check=True, capture_output=True)

            def add(row):
                actual = library / (row["id"] + ".json")
                actual.write_text(json.dumps(row), encoding="utf-8")
                return actual

            def execute(incremental):
                with patch.object(article, "ROOT", root), patch.object(search, "ROOT", root):
                    article.write(mirror=False, incremental=incremental)
                    search.build(incremental=incremental)

            def snapshot():
                return {p.relative_to(root): p.read_bytes()
                        for directory in (index, out) for p in directory.iterdir()}

            def compare(expected):
                execute(True)
                incremental = snapshot()
                for directory in (index, out):
                    shutil.rmtree(directory)
                execute(False)
                self.assertEqual(incremental, snapshot())
                self.assertEqual({row["id"] for row in json.loads((index / "all.json").read_bytes())},
                                 expected)

            git("init", "-b", "first")
            git("config", "user.name", "Build test")
            git("config", "user.email", "build-test@example.invalid")
            first = add(real[0])
            git("add", "assets/globe/library")
            git("commit", "-m", "Original article")
            compare({real[0]["id"]})

            git("switch", "-c", "second")
            second = add(real[1])
            compare({real[0]["id"], real[1]["id"]})
            add({**real[1], "headline": real[1]["headline"] + " [edit fixture]"})
            compare({real[0]["id"], real[1]["id"]})
            first.unlink()
            git("add", "-A", "assets/globe/library")
            git("commit", "-m", "Replace article")
            compare({real[1]["id"]})
            execute(True)

            (root / ".local/dataset-build/search.json").write_bytes(b"corrupt")
            (index / "all.json").write_bytes(b"invalid")
            compare({real[1]["id"]})
            execute(True)
            git("switch", "first")
            self.assertFalse(second.exists())
            interrupted = """\
import os, sys
from pathlib import Path
from tools import news_library_index as article
article.ROOT = Path(sys.argv[1])
replace = os.replace
def end_before_catalog_commit(src, dst):
    if Path(dst).parent.name == 'library-index':
        os._exit(73)
    replace(src, dst)
os.replace = end_before_catalog_commit
article.write(mirror=False, incremental=True)
"""
            result = subprocess.run([sys.executable, "-c", interrupted, str(root)], cwd=REPO)
            self.assertEqual(result.returncode, 73)
            self.assertTrue(list((root / ".local/dataset-build/staging").iterdir()))
            self.assertTrue(all(path.suffix == ".json" for path in index.iterdir()))
            compare({real[0]["id"]})
            git("switch", "second")
            compare({real[1]["id"]})
