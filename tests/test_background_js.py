"""Runs the Node test for the History reader's kind-aware Background block (tests/background.test.mjs)."""
import pathlib, shutil, subprocess, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class BackgroundBlock(unittest.TestCase):
    def test_node_tests(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node is not installed")
        run = subprocess.run([node, "--test", str(ROOT / "tests/background.test.mjs")], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(run.returncode, 0, run.stdout[-1500:] + run.stderr[-500:])

    def test_page_loads_module_before_app_and_app_uses_it(self):
        html = (ROOT / "history.html").read_text(encoding="utf-8")
        self.assertLess(html.index("history-app/background.js"), html.index("assets/history-app/history.js"))
        js = (ROOT / "assets/history-app/history.js").read_text(encoding="utf-8")
        self.assertIn("InvBackground.render", js)
        # sourced background sits next to "Why it matters", it no longer replaces it
        self.assertIn('${e.x?`<h3>Why it matters</h3><p>${e.x}</p>`:""}${e.bg||""}', js)


if __name__ == "__main__":
    unittest.main()
