import os
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent
CHALLENGES_DIR = BASE_DIR.parent / "challenges"

SECRET_KEY = "bugbench-local-development-only"
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "[::1]"]
ROOT_URLCONF = "config.urls"

INSTALLED_APPS = ["rest_framework", "practice"]
MIDDLEWARE = ["django.middleware.csrf.CsrfViewMiddleware"]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": Path(os.environ.get("BUGBENCH_DB_PATH", BASE_DIR / "platform.sqlite3")).resolve(),
        "OPTIONS": {"transaction_mode": "IMMEDIATE"},
    },
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
TIME_ZONE = "UTC"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}
