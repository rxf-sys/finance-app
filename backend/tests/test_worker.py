import asyncio
import time
import uuid
from collections.abc import Iterator
from datetime import date, timedelta

import httpx
import procrastinate
import pytest
from procrastinate.jobs import Job
from pydantic import SecretStr
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import push, worker
from app.config import Settings, get_settings
from app.db import get_sessionmaker
from app.models import (
    AuthChallenge,
    ChallengePurpose,
    Notification,
    NotificationKind,
    PushSubscription,
    User,
    UserSession,
)
from app.models.base import utcnow
from app.security.webpush import VapidKey
from app.worker import (
    JOB_RETENTION,
    app,
    cleanup_expired,
    dispatch_push,
    generate_notifications_daily,
    ping_monitor,
    remove_old_jobs,
)
from tests.conftest import UserFactory
from tests.test_push import FakePushService, Receiver


def test_cleanup_removes_only_expired_rows(db: Session, make_user: UserFactory) -> None:
    user = make_user()
    now = utcnow()
    db.add_all(
        [
            UserSession(
                user_id=user.id, token_hash="a" * 64, last_seen_at=now, expires_at=now + timedelta(days=1)
            ),
            UserSession(
                user_id=user.id, token_hash="b" * 64, last_seen_at=now, expires_at=now - timedelta(seconds=1)
            ),
            UserSession(
                user_id=user.id,
                token_hash="c" * 64,
                last_seen_at=now - timedelta(days=2),
                expires_at=now + timedelta(days=1),
            ),
            AuthChallenge(
                id=uuid.uuid4(),
                purpose=ChallengePurpose.MFA_LOGIN,
                user_id=user.id,
                expires_at=now - timedelta(minutes=1),
            ),
        ]
    )
    db.commit()

    cleanup_expired(timestamp=int(now.timestamp()))

    db.expire_all()
    assert db.scalars(select(UserSession.token_hash)).all() == ["a" * 64]
    assert db.scalar(select(func.count()).select_from(AuthChallenge)) == 0


def _push_settings() -> Settings:
    return get_settings().model_copy(
        update={
            "vapid_private_key": SecretStr(VapidKey.generate_pem()),
            "vapid_subject": "mailto:admin@example.com",
        }
    )


def _notice(db: Session, user: User) -> Notification:
    assert user.membership is not None
    notice = Notification(
        household_id=user.membership.household_id,
        user_id=user.id,
        kind=NotificationKind.BUDGET_WARNING,
        title="Budget",
        dedupe_key="worker-test",
    )
    db.add(notice)
    db.commit()
    return notice


def test_dispatch_push_task_sends_and_marks_handled(
    db: Session, make_user: UserFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = make_user()
    assert user.membership is not None
    receiver = Receiver()
    db.add(
        PushSubscription(
            household_id=user.membership.household_id,
            user_id=user.id,
            endpoint=receiver.endpoint,
            **receiver.keys(),
        )
    )
    notice = _notice(db, user)
    service = FakePushService()
    monkeypatch.setattr(push, "build_client", lambda transport=None: service.client())
    monkeypatch.setattr(push, "get_settings", _push_settings)

    dispatch_push(timestamp=0)
    dispatch_push(timestamp=0)

    db.refresh(notice)
    assert notice.push_handled_at is not None
    assert [receiver.decrypt(r)["title"] for r in service.requests] == ["Budget"]


def test_generate_notifications_daily_dispatches_after_commit(
    db: Session, make_user: UserFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = make_user()
    seen: list[int] = []

    def fake_generate(session: Session, today: date) -> None:
        _notice(db, user)

    def fake_dispatch() -> None:
        with get_sessionmaker()() as other:
            seen.append(len(other.scalars(select(Notification)).all()))

    monkeypatch.setattr(worker, "generate_notifications", fake_generate)
    monkeypatch.setattr(worker, "dispatch_pending", fake_dispatch)

    generate_notifications_daily(timestamp=0)

    assert seen == [1]  # the new notice was already visible to a separate session


def test_push_task_is_periodic_every_two_minutes() -> None:
    crons = [
        p.cron for p in app.periodic_registry.periodic_tasks.values() if p.task.name.endswith("dispatch_push")
    ]
    assert crons == ["*/2 * * * *"]
    assert dispatch_push.queueing_lock == "dispatch_push"


@pytest.fixture
def job_table(db: Session) -> Iterator[Session]:
    """The queue tables are not part of the general cleanup in conftest."""
    db.execute(text("TRUNCATE procrastinate_jobs CASCADE"))
    db.commit()
    yield db
    db.rollback()
    db.execute(text("TRUNCATE procrastinate_jobs CASCADE"))
    db.commit()


def _job(db: Session, name: str, status: str, age: timedelta) -> None:
    """A job that reached `status` the way a worker does it, with its last event `age` ago."""
    job_id = db.scalar(
        text("INSERT INTO procrastinate_jobs (queue_name, task_name) VALUES ('default', :name) RETURNING id"),
        {"name": name},
    )
    # Triggers write an event per status change; a job only counts as old once all its events are.
    steps = {"todo": [], "doing": ["doing"], "cancelled": ["cancelled"]}.get(status, ["doing", status])
    for step in steps:
        db.execute(
            text(
                "UPDATE procrastinate_jobs SET status = CAST(:status AS procrastinate_job_status) "
                "WHERE id = :id"
            ),
            {"status": step, "id": job_id},
        )
    db.execute(
        text("UPDATE procrastinate_events SET at = :at WHERE job_id = :id"),
        {"at": utcnow() - age, "id": job_id},
    )


def _run_remove_old_jobs() -> None:
    async def run() -> None:
        connector = procrastinate.PsycopgConnector(conninfo=get_settings().psycopg_conninfo)
        with app.replace_connector(connector):
            async with app.open_async():
                context = procrastinate.JobContext(
                    app=app,
                    job=Job(
                        id=1, queue="default", lock=None, queueing_lock=None, task_name=remove_old_jobs.name
                    ),
                    start_timestamp=time.time(),
                    abort_reason=lambda: None,
                )
                await remove_old_jobs.func(context, timestamp=0)

    asyncio.run(run())


def test_remove_old_jobs_deletes_only_old_finished_jobs(job_table: Session) -> None:
    old, recent = JOB_RETENTION + timedelta(hours=1), JOB_RETENTION - timedelta(hours=1)
    for status in ("succeeded", "failed", "cancelled", "aborted", "todo", "doing"):
        _job(job_table, f"old_{status}", status, old)
        _job(job_table, f"recent_{status}", status, recent)
    job_table.commit()

    _run_remove_old_jobs()

    remaining = set(job_table.scalars(text("SELECT task_name FROM procrastinate_jobs")))
    assert remaining == {
        "old_todo",
        "old_doing",
        "recent_succeeded",
        "recent_failed",
        "recent_cancelled",
        "recent_aborted",
        "recent_todo",
        "recent_doing",
    }
    # Events of deleted jobs go with them, otherwise that table would keep growing.
    with_events = set(
        job_table.scalars(
            text(
                "SELECT j.task_name FROM procrastinate_events e "
                "LEFT JOIN procrastinate_jobs j ON j.id = e.job_id"
            )
        )
    )
    assert with_events == remaining


def test_remove_old_jobs_is_scheduled_daily() -> None:
    crons = [p.cron for p in app.periodic_registry.periodic_tasks.values() if p.task is remove_old_jobs]
    assert crons == ["47 3 * * *"]
    assert remove_old_jobs.queueing_lock == "remove_old_jobs"


PING_URL = "https://monitor.example/ping/secret-token"


def _monitor(monkeypatch: pytest.MonkeyPatch, url: str | None, status: int = 200) -> list[str]:
    """Point the worker at a fake monitoring service; returns the URLs it receives."""
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        return httpx.Response(status)

    settings = get_settings().model_copy(update={"worker_ping_url": url})
    monkeypatch.setattr(worker, "get_settings", lambda: settings)
    monkeypatch.setattr(worker, "build_client", lambda: push.build_client(httpx.MockTransport(handler)))
    return calls


def test_ping_monitor_calls_the_configured_url(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _monitor(monkeypatch, PING_URL)
    ping_monitor(timestamp=0)
    assert calls == [PING_URL]


@pytest.mark.parametrize("url", [None, ""])
def test_ping_monitor_does_nothing_without_a_url(monkeypatch: pytest.MonkeyPatch, url: str | None) -> None:
    calls = _monitor(monkeypatch, url)
    ping_monitor(timestamp=0)
    assert calls == []


def test_failed_ping_is_logged_without_the_url(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    calls = _monitor(monkeypatch, PING_URL, status=503)
    ping_monitor(timestamp=0)
    assert calls == [PING_URL]
    assert "monitoring ping failed" in caplog.text
    assert "secret-token" not in caplog.text


def test_ping_monitor_runs_every_five_minutes() -> None:
    crons = [p.cron for p in app.periodic_registry.periodic_tasks.values() if p.task is ping_monitor]
    assert crons == ["*/5 * * * *"]


def test_ping_url_must_be_http() -> None:
    with pytest.raises(ValueError, match="FA_WORKER_PING_URL"):
        Settings(worker_ping_url="monitor.example/ping")
