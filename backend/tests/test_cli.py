from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import cli
from app.models import AuditLog, Category, HouseholdRole, User, UserSession, WebAuthnCredential
from app.models.base import utcnow
from app.security.passwords import verify_password
from app.security.webpush import VapidKey


def test_create_owner_creates_household_and_audit_entry(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli, "_read_new_password", lambda: "owner passphrase 2026")

    assert (
        cli.main(
            ["create-owner", "--email", "Robin@Example.com", "--name", "Robin", "--household", "Zuhause"]
        )
        == 0
    )

    user = db.scalar(select(User).where(User.email == "robin@example.com"))
    assert user is not None and user.membership is not None
    assert user.membership.role is HouseholdRole.OWNER
    assert user.membership.household.name == "Zuhause"
    assert db.scalar(select(AuditLog.action).where(AuditLog.user_id == user.id)) == "owner_created_cli"


def test_create_owner_seeds_default_categories(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli, "_read_new_password", lambda: "owner passphrase 2026")

    cli.main(["create-owner", "--email", "robin@example.com", "--name", "Robin", "--household", "Zuhause"])

    user = db.scalar(select(User).where(User.email == "robin@example.com"))
    assert user is not None and user.membership is not None
    names = set(
        db.scalars(select(Category.name).where(Category.household_id == user.membership.household_id))
    )
    assert {"Einnahmen", "Wohnen", "Umbuchung", "Gehalt", "Eigene Konten"} <= names


def test_create_owner_refuses_duplicates(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli, "_read_new_password", lambda: "owner passphrase 2026")
    args = ["create-owner", "--email", "robin@example.com", "--name", "Robin", "--household", "Zuhause"]

    assert cli.main(args) == 0
    assert cli.main(args) == 1


def test_reset_totp_clears_secret_and_lock(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli, "_read_new_password", lambda: "owner passphrase 2026")
    cli.main(["create-owner", "--email", "robin@example.com", "--name", "Robin", "--household", "Zuhause"])
    user = db.scalar(select(User).where(User.email == "robin@example.com"))
    assert user is not None
    user.totp_secret_encrypted = b"x"
    user.failed_login_count = 3
    db.commit()

    assert cli.main(["reset-totp", "--email", "robin@example.com"]) == 0

    db.expire_all()
    assert user.totp_secret_encrypted is None and user.failed_login_count == 0


def _owner_with_session_and_passkey(db: Session, monkeypatch: pytest.MonkeyPatch) -> User:
    monkeypatch.setattr(cli, "_read_new_password", lambda: "owner passphrase 2026")
    cli.main(["create-owner", "--email", "robin@example.com", "--name", "Robin", "--household", "Zuhause"])
    user = db.scalar(select(User).where(User.email == "robin@example.com"))
    assert user is not None
    user.failed_login_count = 5
    user.locked_until = utcnow() + timedelta(hours=1)
    db.add(
        UserSession(
            user_id=user.id,
            token_hash="a" * 64,
            last_seen_at=utcnow(),
            expires_at=utcnow() + timedelta(days=1),
        )
    )
    db.add(
        WebAuthnCredential(
            user_id=user.id, credential_id=b"cred", public_key=b"key", transports=[], name="Phone"
        )
    )
    db.commit()
    return user


def test_reset_password_sets_password_unlocks_and_ends_sessions(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = _owner_with_session_and_passkey(db, monkeypatch)
    monkeypatch.setattr(cli, "_read_new_password", lambda: "a brand new passphrase")

    assert cli.main(["reset-password", "--email", "Robin@Example.com"]) == 0

    db.expire_all()
    assert user.password_hash is not None and verify_password(user.password_hash, "a brand new passphrase")
    assert user.failed_login_count == 0 and user.locked_until is None
    assert db.scalar(select(UserSession.id).where(UserSession.user_id == user.id)) is None
    assert db.scalar(select(WebAuthnCredential.id).where(WebAuthnCredential.user_id == user.id)) is not None
    audit = db.scalar(select(AuditLog).where(AuditLog.action == "password_reset_cli"))
    assert audit is not None and audit.details == {"passkeys_removed": 0}


def test_reset_password_can_remove_passkeys(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    user = _owner_with_session_and_passkey(db, monkeypatch)

    assert cli.main(["reset-password", "--email", "robin@example.com", "--remove-passkeys"]) == 0

    db.expire_all()
    assert db.scalar(select(WebAuthnCredential.id).where(WebAuthnCredential.user_id == user.id)) is None


def test_reset_password_unknown_user(db: Session) -> None:
    assert cli.main(["reset-password", "--email", "nobody@example.com"]) == 1


def test_generate_vapid_key_prints_loadable_pem(capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main(["generate-vapid-key"]) == 0

    pem = capsys.readouterr().out
    assert pem.startswith("-----BEGIN PRIVATE KEY-----")
    assert len(VapidKey.from_pem(pem).public_key) == 87
