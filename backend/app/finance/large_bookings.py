"""Notices for unusually large outgoing bookings.

Runs after every bank sync and once a day for CSV imports and manual entries. Only the last few
days are looked at, so importing old bookings does not flood anyone with notices.
"""

import uuid
from datetime import date, timedelta
from statistics import median_low

from sqlalchemy import ColumnElement, and_, select
from sqlalchemy.orm import Session

from app.finance.access import account_audience
from app.finance.notify import deliver, format_eur
from app.models import Account, Category, CategoryKind, NotificationKind, Transaction

RECENT_DAYS = 7
BASELINE_DAYS = 90
MIN_BASELINE_BOOKINGS = 10
MIN_AMOUNT_CENTS = 200_00
FACTOR = 5


def _ordinary_expense(household_id: uuid.UUID) -> ColumnElement[bool]:
    """Outgoing bookings that are neither transfers nor payments of a known contract.

    Money sent to another account of the household counts as a transfer even before the other side
    has been fetched.
    """
    own_ibans = select(Account.iban).where(Account.household_id == household_id, Account.iban.is_not(None))
    transfer_categories = select(Category.id).where(
        Category.household_id == household_id, Category.kind == CategoryKind.TRANSFER
    )
    return and_(
        Transaction.household_id == household_id,
        Transaction.amount_cents < 0,
        Transaction.transfer_peer_id.is_(None),
        Transaction.contract_id.is_(None),
        # NOT IN is never true for NULL, so missing values need their own branch.
        Transaction.counterparty_iban.is_(None) | Transaction.counterparty_iban.not_in(own_ibans),
        Transaction.category_id.is_(None) | Transaction.category_id.not_in(transfer_categories),
    )


def _usual_amount(db: Session, tx: Transaction) -> int | None:
    """Median expense on the same account in the weeks before, or None without enough history."""
    amounts = db.scalars(
        select(Transaction.amount_cents).where(
            _ordinary_expense(tx.household_id),
            Transaction.account_id == tx.account_id,
            Transaction.id != tx.id,
            Transaction.booking_date >= tx.booking_date - timedelta(days=BASELINE_DAYS),
            Transaction.booking_date <= tx.booking_date,
        )
    ).all()
    if len(amounts) < MIN_BASELINE_BOOKINGS:
        return None
    return median_low([-amount for amount in amounts])


def notify_large_bookings(db: Session, household_id: uuid.UUID, today: date) -> int:
    """Create a notice per large booking of the last days; return how many rows were created."""
    recent = db.execute(
        select(Transaction, Account)
        .join(Account, Account.id == Transaction.account_id)
        .where(
            _ordinary_expense(household_id),
            Transaction.amount_cents <= -MIN_AMOUNT_CENTS,
            Transaction.booking_date >= today - timedelta(days=RECENT_DAYS),
        )
        .order_by(Transaction.booking_date, Transaction.id)
    ).all()
    created = 0
    for tx, account in recent:
        amount = -tx.amount_cents
        usual = _usual_amount(db, tx)
        if usual is None or amount < usual * FACTOR:
            continue
        payee = f" an {tx.counterparty_name}" if tx.counterparty_name else ""
        created += deliver(
            db,
            household_id,
            account_audience(db, household_id, account.id),
            kind=NotificationKind.LARGE_BOOKING,
            title=f"Ungewöhnlich hohe Ausgabe: {format_eur(amount)}",
            body=(
                f"Am {tx.booking_date:%d.%m.%Y}{payee}, Konto {account.name}. "
                f"Üblich sind dort rund {format_eur(usual)}."
            ),
            link=f"/transactions?period=all&tx={tx.id}",
            dedupe_key=f"large_booking:{tx.id}",
        )
    return created
