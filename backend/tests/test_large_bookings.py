from datetime import date, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.finance.large_bookings import notify_large_bookings
from app.finance.notifications import generate_notifications
from app.models import Account, AccountVisibility, CategoryKind, Notification, NotificationKind
from tests.helpers import IBAN_B, World, make_account, make_category, make_contract, make_tx

TODAY = date(2026, 11, 20)


@pytest.fixture
def giro(world: World, db: Session) -> Account:
    """A shared account with ten ordinary expenses of 30 to 39 EUR in the weeks before."""
    account = make_account(db, world.owner_user)
    for index in range(10):
        make_tx(db, account, -3_000 - index * 100, TODAY - timedelta(days=10 + index * 5))
    return account


def _run(db: Session, account: Account) -> list[Notification]:
    notify_large_bookings(db, account.household_id, TODAY)
    db.commit()
    return list(db.scalars(select(Notification).where(Notification.kind == NotificationKind.LARGE_BOOKING)))


def test_large_expense_is_reported_once_to_everyone_who_sees_it(
    world: World, db: Session, giro: Account
) -> None:
    tx = make_tx(db, giro, -123_456, TODAY - timedelta(days=1), counterparty_name="Möbelhaus Muster")
    notices = _run(db, giro)
    assert {n.user_id for n in notices} == {world.owner_user.id, world.member_user.id}
    assert notices[0].title == "Ungewöhnlich hohe Ausgabe: 1.234,56 EUR"
    assert notices[0].body == (
        "Am 19.11.2026 an Möbelhaus Muster, Konto Giro. Üblich sind dort rund 34,00 EUR."
    )
    assert notices[0].link == f"/transactions?period=all&tx={tx.id}"
    assert len(_run(db, giro)) == 2


def test_private_account_stays_private(world: World, db: Session, giro: Account) -> None:
    giro.visibility = AccountVisibility.PRIVATE
    make_tx(db, giro, -123_456, TODAY)
    assert [n.user_id for n in _run(db, giro)] == [world.owner_user.id]


def test_ordinary_amounts_and_income_are_not_reported(db: Session, giro: Account) -> None:
    make_tx(db, giro, -19_999, TODAY)  # below the minimum
    make_tx(db, giro, 500_000, TODAY)
    assert _run(db, giro) == []


def test_the_usual_amount_of_the_account_counts(world: World, db: Session) -> None:
    account = make_account(db, world.owner_user)
    for index in range(10):
        make_tx(db, account, -10_000, TODAY - timedelta(days=10 + index))
    make_tx(db, account, -49_999, TODAY)
    assert _run(db, account) == []
    make_tx(db, account, -50_000, TODAY)
    assert len(_run(db, account)) == 2


def test_old_bookings_and_short_histories_are_not_reported(world: World, db: Session, giro: Account) -> None:
    make_tx(db, giro, -123_456, TODAY - timedelta(days=8))
    new_account = make_account(db, world.owner_user, "Neu")
    make_tx(db, new_account, -123_456, TODAY)
    assert _run(db, giro) == []


def test_transfers_and_contract_payments_are_not_reported(world: World, db: Session, giro: Account) -> None:
    savings = make_account(db, world.owner_user, "Tagesgeld", iban=IBAN_B)
    paired, peer = make_tx(db, giro, -100_000, TODAY), make_tx(db, savings, 100_000, TODAY)
    paired.transfer_peer_id, peer.transfer_peer_id = peer.id, paired.id
    # The other side has not been fetched yet, but the money goes to an own account.
    make_tx(db, giro, -100_001, TODAY, counterparty_iban=IBAN_B)
    transfer = make_category(db, giro.household_id, "Sparen", CategoryKind.TRANSFER)
    make_tx(db, giro, -100_002, TODAY, category=transfer)
    rent = make_tx(db, giro, -100_003, TODAY)
    rent.contract_id = make_contract(db, giro.household_id, account=giro).id
    db.commit()
    assert _run(db, giro) == []


def test_daily_job_covers_imports_and_manual_entries(db: Session, giro: Account) -> None:
    make_tx(db, giro, -123_456, TODAY)
    generate_notifications(db, TODAY)
    kinds = [n.kind for n in db.scalars(select(Notification))]
    assert kinds == [NotificationKind.LARGE_BOOKING] * 2
