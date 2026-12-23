import uuid
from datetime import date

import pytest
from sqlalchemy.orm import Session

from app.finance.savings_potential import SavingsPotential, savings_potential
from app.models import (
    AccountVisibility,
    CategoryKind,
    Contract,
    ContractInterval,
    ContractKind,
    ContractPriceChange,
    ContractStatus,
)
from tests.helpers import World, make_account, make_category, make_contract, make_tx, member_of

TODAY = date(2026, 11, 20)
MONTHS = [date(2026, month, 5) for month in range(5, 11)]  # May to October


def _potential(db: Session, world: World) -> SavingsPotential:
    return savings_potential(db, member_of(world.owner_user), TODAY)


def _price_change(db: Session, contract: Contract, old: int, new: int, day: date) -> None:
    db.add(
        ContractPriceChange(
            id=uuid.uuid4(),
            contract_id=contract.id,
            old_amount_cents=old,
            new_amount_cents=new,
            effective_date=day,
        )
    )
    contract.expected_amount_cents = new
    db.commit()
    db.expire(contract)


def test_empty_household(world: World, db: Session) -> None:
    result = _potential(db, world)
    assert (result.subscriptions, result.price_increases, result.expensive_categories) == ([], [], [])
    assert result.usual_months == 0


def test_subscriptions_are_counted_per_year(world: World, db: Session) -> None:
    hid = make_account(db, world.owner_user).household_id
    make_contract(db, hid, name="Musik", key="a", amount_cents=-1_099)
    make_contract(db, hid, name="Club", key="b", amount_cents=-500, interval=ContractInterval.WEEKLY)
    make_contract(
        db,
        hid,
        name="Verein",
        key="c",
        amount_cents=-6_000,
        interval=ContractInterval.YEARLY,
        min_term_end=date(2026, 12, 31),
        notice_period_days=30,
    )
    make_contract(db, hid, name="Miete", key="d", amount_cents=-90_000, kind=ContractKind.RENT)
    make_contract(db, hid, name="Vorschlag", key="e", status=ContractStatus.DETECTED)
    make_contract(db, hid, name="Alt", key="f", status=ContractStatus.CANCELLED)
    result = _potential(db, world)
    assert [(s.name, s.yearly_cost_cents) for s in result.subscriptions] == [
        ("Club", 26_000),
        ("Musik", 13_188),
        ("Verein", 6_000),
    ]
    assert result.subscriptions_yearly_cents == 45_188
    assert result.subscriptions[2].cancellation_deadline == date(2026, 12, 1)


def test_price_increases_of_the_last_year_add_up(world: World, db: Session) -> None:
    hid = make_account(db, world.owner_user).household_id
    power = make_contract(
        db,
        hid,
        name="Strom",
        key="a",
        amount_cents=-7_000,
        kind=ContractKind.UTILITIES,
        interval=ContractInterval.QUARTERLY,
    )
    _price_change(db, power, -7_000, -8_000, date(2025, 11, 1))  # more than a year ago
    _price_change(db, power, -8_000, -9_000, date(2026, 2, 1))
    _price_change(db, power, -9_000, -9_500, date(2026, 8, 1))
    cheaper = make_contract(db, hid, name="Mobil", key="b", amount_cents=-2_000)
    _price_change(db, cheaper, -2_000, -1_500, date(2026, 6, 1))
    [increase] = _potential(db, world).price_increases
    assert (increase.name, increase.old_cents, increase.new_cents) == ("Strom", 8_000, 9_500)
    assert (increase.since, increase.extra_yearly_cents) == (date(2026, 2, 1), 6_000)


def test_categories_above_their_usual_month(world: World, db: Session) -> None:
    account = make_account(db, world.owner_user)
    hid = account.household_id
    food = make_category(db, hid, "Essen")
    eating_out = make_category(db, hid, "Restaurant", parent=food)
    car = make_category(db, hid, "Auto")
    gifts = make_category(db, hid, "Geschenke")
    make_tx(db, account, -100, date(2026, 4, 30), category=gifts)  # history starts before May
    for index, day in enumerate(MONTHS):
        make_tx(db, account, -10_000 - index * 1_000, day, category=food)
        make_tx(db, account, -5_000, day, category=car)
    make_tx(db, account, -9_000, date(2026, 11, 3), category=food)
    make_tx(db, account, -9_000, date(2026, 11, 4), category=eating_out)
    make_tx(db, account, -5_900, date(2026, 11, 4), category=car)  # less than 20 % above
    make_tx(db, account, -5_000, date(2026, 11, 4), category=gifts)  # no usual amount
    result = _potential(db, world)
    assert result.usual_months == 6
    [row] = result.expensive_categories
    assert (row.name, row.usual_cents, row.current_cents, row.over_cents) == ("Essen", 12_000, 18_000, 6_000)


def test_contract_payments_and_transfers_are_no_overspending(world: World, db: Session) -> None:
    account = make_account(db, world.owner_user)
    hid = account.household_id
    insurance = make_category(db, hid, "Versicherung")
    saving = make_category(db, hid, "Sparen", CategoryKind.TRANSFER)
    make_tx(db, account, -100, date(2026, 4, 1))
    for day in MONTHS:
        make_tx(db, account, -1_000, day, category=insurance)
        make_tx(db, account, -1_000, day, category=saving)
    premium = make_tx(db, account, -60_000, date(2026, 11, 2), category=insurance)
    premium.contract_id = make_contract(db, hid, account=account, kind=ContractKind.INSURANCE).id
    make_tx(db, account, -60_000, date(2026, 11, 2), category=saving)
    db.commit()
    assert _potential(db, world).expensive_categories == []


def test_short_history_compares_nothing(world: World, db: Session) -> None:
    account = make_account(db, world.owner_user)
    food = make_category(db, account.household_id, "Essen")
    make_tx(db, account, -1_000, date(2026, 8, 31), category=food)
    make_tx(db, account, -1_000, date(2026, 10, 1), category=food)
    make_tx(db, account, -90_000, date(2026, 11, 1), category=food)
    result = _potential(db, world)
    assert (result.usual_months, result.expensive_categories) == (2, [])


@pytest.mark.parametrize("who", ["member", "stranger"])
def test_hidden_accounts_do_not_leak(world: World, db: Session, who: str) -> None:
    private = make_account(db, world.owner_user, visibility=AccountVisibility.PRIVATE)
    contract = make_contract(db, private.household_id, account=private)
    _price_change(db, contract, -999, -1_999, date(2026, 11, 1))
    food = make_category(db, private.household_id, "Essen")
    for day in [date(2026, 4, 1), *MONTHS]:
        make_tx(db, private, -1_000, day, category=food)
    make_tx(db, private, -90_000, date(2026, 11, 1), category=food)
    own = _potential(db, world)
    assert len(own.subscriptions) == len(own.price_increases) == len(own.expensive_categories) == 1
    other = savings_potential(db, member_of(getattr(world, f"{who}_user")), TODAY)
    assert (other.subscriptions, other.price_increases, other.expensive_categories) == ([], [], [])


def test_endpoint(world: World, db: Session) -> None:
    make_contract(db, make_account(db, world.owner_user).household_id)
    body = world.owner.get("/api/savings-potential").json()
    assert body["subscriptions_yearly_cents"] == 999 * 12
    assert body["subscriptions"][0]["name"] == "Netflix"
