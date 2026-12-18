"""Run Windows-sensitive contracts in addition to the complete Linux suite."""

from pathlib import Path
import sys
import unittest


REQUIRED = (
    "test_asset_versions.py", "test_build_runtime_config.py", "test_configuration.py",
    "test_globe_sources.py", "test_legal_pages.py", "test_news_library_index.py",
    "test_old_globe_retired.py", "test_redirect_rules.py", "test_release_gate.py",
    "test_search_index.py", "test_seo_content.py", "test_snapshot_export.py",
)
# These exist once the incremental build draft lands.
IF_PRESENT = ("test_dataset_build.py", "test_incremental_recovery.py")


if __name__ == "__main__":
    tests = Path(__file__).resolve().parent
    sys.path.insert(0, str(tests.parent))
    loader = unittest.TestLoader()
    suite = unittest.TestSuite()
    for name in (*REQUIRED, *(name for name in IF_PRESENT if (tests / name).is_file())):
        cases = loader.discover(str(tests), pattern=name)
        if not cases.countTestCases():
            raise SystemExit(f"No Windows tests discovered for {name}")
        suite.addTests(cases)
    raise SystemExit(not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful())
