"""The production stack as Docker Compose resolves it: optional features must not need edits there."""

import json
import os
import subprocess
from pathlib import Path
from typing import Any

import pytest

from app.config import Settings
from app.security.webpush import VapidKey

REPO_DIR = Path(__file__).resolve().parents[2]
REQUIRED = {
    "APP_VERSION": "1.0.0",
    "FA_PUBLIC_ORIGIN": "https://finance.example",
    "FA_WEBAUTHN_RP_ID": "finance.example",
    "FA_CF_ACCESS_TEAM_DOMAIN": "team.example",
    "FA_CF_ACCESS_AUD": "aud",
    "TUNNEL_TOKEN": "token",
}
FEATURE_SECRETS = ("fa_enablebanking_private_key", "fa_vapid_private_key")


def _compose_config(**env: str) -> dict[str, Any]:
    """`docker compose config` with exactly these variables; a local .env or override is ignored."""
    base = {key: os.environ[key] for key in ("PATH", "HOME") if key in os.environ}
    result = subprocess.run(  # noqa: S603
        ["docker", "compose", "--env-file", os.devnull, "-f", "compose.yaml", "config", "--format", "json"],  # noqa: S607
        cwd=REPO_DIR,
        env={**base, **REQUIRED, **env},
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    config: dict[str, Any] = json.loads(result.stdout)
    return config


def _settings(
    config: dict[str, Any], service: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Settings:
    """The settings the app would load in this container, with the optional secrets mounted."""
    mounted = {secret["source"] for secret in config["services"][service]["secrets"]}
    for name in FEATURE_SECRETS:
        assert name in mounted
        (tmp_path / name).write_text(Path(config["secrets"][name]["file"]).read_text())
    for key in list(os.environ):
        if key.startswith("FA_") and key != "FA_ENCRYPTION_KEY":
            monkeypatch.delenv(key)
    for key, value in config["services"][service]["environment"].items():
        monkeypatch.setenv(key, value)
    return Settings(_secrets_dir=tmp_path)


@pytest.mark.parametrize("service", ["api", "worker"])
def test_optional_features_are_off_without_keys(
    service: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = _settings(_compose_config(), service, tmp_path, monkeypatch)
    assert not settings.bank_sync_enabled
    assert not settings.push_enabled


@pytest.mark.parametrize("service", ["api", "worker"])
def test_optional_features_are_switched_on_by_env_and_key_files(
    service: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    key_file = tmp_path / "key.pem"
    key_file.write_text(VapidKey.generate_pem())
    config = _compose_config(
        FA_ENABLEBANKING_APP_ID="app-1",
        FA_ENABLEBANKING_KEY_FILE=str(key_file),
        FA_VAPID_KEY_FILE=str(key_file),
        FA_VAPID_SUBJECT="mailto:admin@example.com",
    )
    mounted = tmp_path / "run-secrets"
    mounted.mkdir()
    settings = _settings(config, service, mounted, monkeypatch)
    assert settings.bank_sync_enabled
    assert settings.push_enabled
    assert settings.resolved_vapid_subject == "mailto:admin@example.com"


def test_every_service_limits_its_logs() -> None:
    for name, service in _compose_config()["services"].items():
        options = service.get("logging", {}).get("options", {})
        assert options.get("max-size") and options.get("max-file"), name
