from datetime import date

import pytest
from sqlalchemy.orm import Session

from app.finance.available import available_to_spend
from app.finance.loans import Payoff, project_payoff
from app.models import AccountKind
from tests.helpers import World, make_account, make_tx, member_of

TODAY = date(2026, 12, 23)


def test_payoff_without_interest() -> None:
    assert project_payoff(100_000, 0, 30_000, TODAY) == Payoff(4, "2027-04", 0)


def test_payoff_with_interest_matches_a_manual_schedule() -> None:
    # 1,000 EUR at 12 % a year is 1 % a month: 1000 -> 510 -> 15.10 -> 0
    assert project_payoff(100_000, 1_200, 50_000, TODAY) == Payoff(3, "2027-03", 1_000 + 510 + 15)


@pytest.mark.parametrize("installment", [999, 1_000])
def test_payment_that_only_covers_interest_never_ends(installment: int) -> None:
    assert project_payoff(100_000, 1_200, installment, TODAY) is None


def test_absurdly_long_loans_are_not_projected() -> None:
    assert project_payoff(10**13, 0, 1, TODAY) is None


def test_long_mortgage() -> None:
    result = project_payoff(30_000_000, 350, 150_000, TODAY)
    assert result is not None
    assert result.months == 301  # ln(1500 / (1500 - 875)) / ln(1 + 0.035 / 12) = 300.6


def test_loan_account_shows_its_payoff(world: World, db: Session) -> None:
    created = world.owner.post(
        "/api/accounts",
        json={
            "name": "Autokredit",
            "kind": "loan",
            "opening_balance_cents": -100_000,
            "interest_rate_bp": 0,
            "installment_cents": 30_000,
        },
    ).json()
    assert created["payoff"]["months"] == 4
    url = f"/api/accounts/{created['id']}"

    # A booking on the loan account lowers the debt and with it the remaining time.
    booking = {"account_id": created["id"], "booking_date": "2026-12-01", "amount_cents": 30_000}
    response = world.owner.post("/api/transactions", json={**booking, "counterparty_name": "Rate"})
    assert response.status_code == 201, response.text
    [account] = world.owner.get("/api/accounts").json()
    assert (account["balance_cents"], account["payoff"]["months"]) == (-70_000, 3)

    assert world.owner.patch(url, json={"installment_cents": None}).json()["payoff"] is None
    assert world.owner.patch(url, json={"interest_rate_bp": 10_001}).status_code == 422
    assert world.owner.patch(url, json={"installment_cents": 0}).status_code == 422


def test_terms_are_dropped_for_other_kinds(world: World) -> None:
    terms = {"interest_rate_bp": 345, "installment_cents": 10_000}
    giro = world.owner.post("/api/accounts", json={"name": "Giro", "kind": "giro", **terms}).json()
    assert (giro["interest_rate_bp"], giro["installment_cents"]) == (None, None)
    loan = world.owner.post("/api/accounts", json={"name": "Kredit", "kind": "loan", **terms}).json()
    assert (loan["interest_rate_bp"], loan["installment_cents"]) == (345, 10_000)
    changed = world.owner.patch(f"/api/accounts/{loan['id']}", json={"kind": "other"}).json()
    assert (changed["interest_rate_bp"], changed["installment_cents"]) == (None, None)


def test_debt_counts_for_net_worth_but_not_for_spendable_money(world: World, db: Session) -> None:
    make_account(db, world.owner_user, opening=50_000)
    loan = make_account(db, world.owner_user, "Kredit", opening=-200_000, kind=AccountKind.LOAN)
    make_tx(db, loan, 10_000, date(2026, 12, 1))
    assert world.owner.get("/api/dashboard").json()["net_worth_cents"] == -140_000
    assert available_to_spend(db, member_of(world.owner_user), TODAY).balance_cents == 50_000
