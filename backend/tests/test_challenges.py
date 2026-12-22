import json
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase

from practice.challenges import load_challenge


class ChallengeLoaderTests(SimpleTestCase):
    def setUp(self):
        directory = self.enterContext(TemporaryDirectory())
        self.root = Path(directory)
        self.challenge = self.root / "public-feed"
        shutil.copytree(settings.CHALLENGES_DIR / "public-feed", self.challenge)
        self.enterContext(self.settings(CHALLENGES_DIR=self.root))

    def test_unknown_slug_and_traversal_are_rejected(self):
        self.assertIsNone(load_challenge("unknown"))
        self.assertIsNone(load_challenge("../public-feed"))

    def test_symlink_in_starter_is_rejected(self):
        view = self.challenge / "starter/posts/views.py"
        view.unlink()
        view.symlink_to(self.challenge / "review/reference.diff")
        with self.assertRaises(ImproperlyConfigured):
            load_challenge("public-feed")

    def test_manifest_cannot_declare_paths_outside_starter(self):
        path = self.challenge / "challenge.json"
        manifest = json.loads(path.read_text())
        manifest["files"].append({"path": "../review/reference.diff", "editable": True})
        path.write_text(json.dumps(manifest))
        with self.assertRaises(ImproperlyConfigured):
            load_challenge("public-feed")
