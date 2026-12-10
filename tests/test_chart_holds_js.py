"""Runs the Node test for the History page's fail-closed chart holds (tests/chart-holds.test.mjs) in the Python test run."""
import pathlib
import shutil
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ChartHoldsFailClosed(unittest.TestCase):
    def test_node_tests(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node is not installed")
        run = subprocess.run([node, "--test", str(ROOT / "tests/chart-holds.test.mjs")], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(run.returncode, 0, run.stdout[-1500:] + run.stderr[-500:])

    def test_history_page_loads_the_module_before_the_app(self):
        html = (ROOT / "history.html").read_text(encoding="utf-8")
        self.assertIn("assets/history-app/chart-holds.js", html)
        self.assertLess(html.index("chart-holds.js"), html.index("assets/history-app/history.js"))

    def test_history_app_uses_the_hold_module_and_fails_closed_without_it(self):
        js = (ROOT / "assets/history-app/history.js").read_text(encoding="utf-8")
        self.assertIn("HOLDS.omit(a.id,ch)", js)
        self.assertIn("HOLDS.ready", js)
        self.assertIn('ch.kind==="policy-rate"', js)  # fallback if the module itself fails to load


if __name__ == "__main__":
    unittest.main()
