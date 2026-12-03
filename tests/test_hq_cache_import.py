"""Importing data tools must not write a hard-coded Unix cache directory."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


class CacheImport(unittest.TestCase):
    def test_gleif_cache_uses_platform_temp_and_is_created_only_on_use(self):
        path = Path(__file__).resolve().parents[1]/'tools/hq/gleif_pass.py'
        spec = importlib.util.spec_from_file_location('gleif_cache_import_fixture', path)
        module = importlib.util.module_from_spec(spec)
        with patch.object(Path, 'mkdir') as mkdir:
            spec.loader.exec_module(module)
        mkdir.assert_not_called()
        self.assertEqual(module.CACHE, Path(tempfile.gettempdir())/'investedia-gleif-cache')
