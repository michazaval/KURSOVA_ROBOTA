import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


GENERATOR = Path(__file__).with_name("uninstall-manifest.py")


class UninstallManifestTest(unittest.TestCase):
    def setUp(self):
        work = self.enterContext(tempfile.TemporaryDirectory())
        self.stage = Path(work) / "stage"
        self.stage.mkdir()
        self.manifest = Path(work) / "uninstall.nsh"

    def run_generator(self, **kwargs):
        return subprocess.run(
            [sys.executable, GENERATOR, self.stage, self.manifest],
            capture_output=True, text=True, **kwargs
        )

    def test_only_payload_is_deleted_and_empty_directories_are_removed_bottom_up(self):
        app = self.stage / "resources" / "app"
        app.mkdir(parents=True)
        (app / "My Asset.js").write_text("")
        (self.stage / "FORGE.exe").write_text("")
        self.run_generator(check=True)
        self.assertEqual(self.manifest.read_text().splitlines(), [
            "!macro ForgeRemovePayloadFiles",
            r'  Delete "$INSTDIR\FORGE.exe"',
            r'  Delete "$INSTDIR\resources\app\My Asset.js"',
            "!macroend",
            "!macro ForgeRemoveEmptyPayloadDirectories",
            r'  RMDir "$INSTDIR\resources\app"',
            r'  RMDir "$INSTDIR\resources"',
            "!macroend",
        ])

    def test_rejects_names_with_nsis_interpolation(self):
        (self.stage / 'template$root').write_text("")
        self.assertNotEqual(self.run_generator().returncode, 0)
        self.assertFalse(self.manifest.exists())

    def test_rejects_symbolic_links(self):
        os.symlink(self.manifest, self.stage / "other-file")
        self.assertNotEqual(self.run_generator().returncode, 0)
        self.assertFalse(self.manifest.exists())


if __name__ == "__main__":
    unittest.main()
