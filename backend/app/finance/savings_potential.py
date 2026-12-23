"""Where money could be saved: subscriptions per year, price increases, unusually expensive categories.

Only the household's own bookings are compared. There are no market prices in here: no free and
reliable source exists, and hard-coded averages go stale unnoticed.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import median_low

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased, selectinload

from app.deps import MemberContext
from app.finance.access import visible_contract_clause, visible_transaction_clause
from app.finance.contracts import cancellation_deadline
from app.finance.reporting import add_months, effective_lines, is_transfer, month_key
from app.models import Category, Contract, ContractInterval, ContractKind, ContractStatus, Transaction

PAYMENTS_PER_YEAR = {
    ContractInterval.WEEKLY: 52,
    ContractInterval.MONTHLY: 12,
    ContractInterval.QUARTERLY: 4,
    ContractInterval.HALF_YEARLY: 2,
    ContractInterval.YEARLY: 1,
}
PRICE_CHANGE_DAYS = 365
USUAL_MONTHS = 6
MIN_USUAL_MONTHS = 3
MIN_OVER_PCT = 20
MIN_OVER_CENTS = 20_00


@dataclass(frozen=True)
class Subscription:
    contract_id: uuid.UUID
    name: str
    yearly_cost_cents: int
    last_payment_date: date | None
    cancellation_deadline: date | None


@dataclass(frozen=True)
class PriceIncrease:
    contract_id: uuid.UUID
    name: str
    interval: ContractInterval
    old_cents: int
    new_cents: int
    since: date
    extra_yearly_cents: int


@dataclass(frozen=True)
class ExpensiveCategory:
    category_id: uuid.UUID
    name: str
    icon: str | None
    color: str | None
    usual_cents: int
    current_cents: int
    over_cents: int


@dataclass(frozen=True)
class SavingsPotential:
    subscriptions: list[Subscription]
    subscriptions_yearly_cents: int
    price_increases: list[PriceIncrease]
    price_increases_yearly_cents: int
    expensive_categories: list[ExpensiveCategory]
    usual_months: int
    """Complete months behind "usual"; below `MIN_USUAL_MONTHS` no category is compared."""


def savings_potential(db: Session, member: MemberContext, today: date) -> SavingsPotential:
    contracts = db.scalars(
        select(Contract)
        .where(
            visible_contract_clause(member),
            Contract.status == ContractStatus.CONFIRMED,
            Contract.expected_amount_cents < 0,
        )
        .options(selectinload(Contract.price_changes))
        .order_by(Contract.name, Contract.id)
    ).all()
    subscriptions = sorted(
        (
            Subscription(
                contract_id=c.id,
                name=c.name,
                yearly_cost_cents=-c.expected_amount_cents * PAYMENTS_PER_YEAR[c.interval],
                last_payment_date=c.last_payment_date,
                cancellation_deadline=cancellation_deadline(c, today),
            )
            for c in contracts
            if c.kind is ContractKind.SUBSCRIPTION
        ),
        key=lambda s: -s.yearly_cost_cents,
    )
    since = today - timedelta(days=PRICE_CHANGE_DAYS)
    increases = sorted(
        (found for c in contracts if (found := _price_increase(c, since)) is not None),
        key=lambda p: -p.extra_yearly_cents,
    )
    months = _complete_months(db, member, today)
    return SavingsPotential(
        subscriptions=subscriptions,
        subscriptions_yearly_cents=sum(s.yearly_cost_cents for s in subscriptions),
        price_increases=increases,
        price_increases_yearly_cents=sum(p.extra_yearly_cents for p in increases),
        expensive_categories=(
            _expensive_categories(db, member, today, months) if len(months) >= MIN_USUAL_MONTHS else []
        ),
        usual_months=len(months),
    )


def _price_increase(contract: Contract, since: date) -> PriceIncrease | None:
    """The change from the first price in the period to the current one, if it went up."""
    changes = [c for c in contract.price_changes if c.effective_date >= since]  # oldest first
    if not changes:
        return None
    old, new = -changes[0].old_amount_cents, -contract.expected_amount_cents
    if new <= old:
        return None
    return PriceIncrease(
        contract_id=contract.id,
        name=contract.name,
        interval=contract.interval,
        old_cents=old,
        new_cents=new,
        since=changes[0].effective_date,
        extra_yearly_cents=(new - old) * PAYMENTS_PER_YEAR[contract.interval],
    )


def _complete_months(db: Session, member: MemberContext, today: date) -> list[date]:
    """The last months before this one that the visible bookings cover from the first day."""
    first_booking = db.scalar(
        select(func.min(Transaction.booking_date)).where(visible_transaction_clause(member))
    )
    if first_booking is None:
        return []
    this_month = today.replace(day=1)
    months = [add_months(this_month, -offset) for offset in range(1, USUAL_MONTHS + 1)]
    return [month for month in months if first_booking <= month]


def _expensive_categories(
    db: Session, member: MemberContext, today: date, months: list[date]
) -> list[ExpensiveCategory]:
    """Top-level categories whose spending this month is already above their median month.

    Contract payments are left out: a yearly insurance premium is no overspending.
    """
    this_month = today.replace(day=1)
    lines = effective_lines(member, min(months), add_months(this_month, 1))
    category = aliased(Category)
    top = aliased(Category)
    month_expr = func.to_char(lines.c.booking_date, "YYYY-MM")
    rows = db.execute(
        select(top.id, top.name, top.icon, top.color, month_expr, func.sum(-lines.c.amount_cents))
        .select_from(
            lines.join(category, category.id == lines.c.category_id).join(
                top, top.id == func.coalesce(category.parent_id, category.id)
            )
        )
        .where(lines.c.amount_cents < 0, lines.c.contract_id.is_(None), ~is_transfer(lines, category))
        .group_by(top.id, top.name, top.icon, top.color, month_expr)
    )
    spent: dict[uuid.UUID, dict[str, int]] = defaultdict(dict)
    labels: dict[uuid.UUID, tuple[str, str | None, str | None]] = {}
    for cid, name, icon, color, key, total in rows:
        spent[cid][key] = int(total)
        labels[cid] = (name, icon, color)

    result: list[ExpensiveCategory] = []
    for cid, by_month in spent.items():
        current = by_month.get(month_key(this_month), 0)
        usual = median_low([by_month.get(month_key(month), 0) for month in months])
        over = current - usual
        if usual <= 0 or over < MIN_OVER_CENTS or over * 100 < usual * MIN_OVER_PCT:
            continue
        name, icon, color = labels[cid]
        result.append(ExpensiveCategory(cid, name, icon, color, usual, current, over))
    return sorted(result, key=lambda c: (-c.over_cents, c.name))
