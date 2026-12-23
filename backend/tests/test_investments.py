import uuid
from datetime import timedelta
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy.orm import Session

from app.finance.contracts import today_berlin
from app.models import InvestmentPosition
from tests.helpers import World

URL = "/api/investments"


def _create(client: Any, **overrides: Any) -> Any:
    body = {"name": "Welt-ETF", "kind": "etf", "quantity": "12.5", "invested_cents": 100_000, **overrides}
    return client.post(URL, json=body)


def test_create_edit_delete(world: World, db: Session) -> None:
    response = _create(world.owner, symbol=" IE00TEST ", quantity="0.12345678", note="")
    assert response.status_code == 201, response.text
    position = response.json()
    assert Decimal(position["quantity"]) == Decimal("0.12345678")
    assert (position["symbol"], position["note"], position["visibility"]) == ("IE00TEST", None, "shared")
    # Just bought: worth what was paid.
    assert (position["value_cents"], position["valued_on"]) == (100_000, today_berlin().isoformat())

    # The date of the value only moves when a value is sent.
    row = db.get_one(InvestmentPosition, uuid.UUID(position["id"]))
    row.valued_on = today_berlin() - timedelta(days=30)
    db.commit()
    url = f"{URL}/{position['id']}"
    renamed = world.member.patch(url, json={"name": "ETF Welt", "symbol": None}).json()
    assert (renamed["name"], renamed["symbol"], renamed["is_mine"]) == ("ETF Welt", None, False)
    assert renamed["valued_on"] == (today_berlin() - timedelta(days=30)).isoformat()
    valued = world.member.patch(url, json={"value_cents": 120_000}).json()
    assert (valued["value_cents"], valued["valued_on"]) == (120_000, today_berlin().isoformat())

    assert world.owner.delete(url).status_code == 204
    assert world.owner.get(URL).json() == []


def test_largest_value_first(world: World) -> None:
    _create(world.owner, name="Klein", invested_cents=1)
    _create(world.owner, name="Groß", invested_cents=1, value_cents=500)
    assert [p["name"] for p in world.owner.get(URL).json()] == ["Groß", "Klein"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"quantity": "0"},
        {"quantity": "-1"},
        {"quantity": "NaN"},
        {"quantity": "0.123456789"},
        {"invested_cents": -1},
        {"value_cents": -1},
        {"name": "  "},
        {"kind": "house"},
        {"purchased_on": (today_berlin() + timedelta(days=2)).isoformat()},
    ],
)
def test_invalid_input(world: World, overrides: dict[str, Any]) -> None:
    assert _create(world.owner, **overrides).status_code == 422


def test_invalid_updates(world: World) -> None:
    url = f"{URL}/{_create(world.owner).json()['id']}"
    for field in ("name", "kind", "quantity", "invested_cents", "value_cents", "visibility"):
        assert world.owner.patch(url, json={field: None}).status_code == 422, field
    future = (today_berlin() + timedelta(days=2)).isoformat()
    assert world.owner.patch(url, json={"purchased_on": future}).status_code == 422


def test_private_positions_stay_private(world: World) -> None:
    private = _create(world.owner, visibility="private").json()
    url = f"{URL}/{private['id']}"
    for client in (world.member, world.stranger):
        assert client.get(URL).json() == []
        assert client.patch(url, json={"name": "x"}).status_code == 404
        assert client.delete(url).status_code == 404
    assert len(world.owner.get(URL).json()) == 1


def test_shared_positions_are_limited_to_the_household(world: World) -> None:
    shared = _create(world.owner).json()
    url = f"{URL}/{shared['id']}"
    assert [p["id"] for p in world.member.get(URL).json()] == [shared["id"]]
    assert world.stranger.get(URL).json() == []
    assert world.stranger.patch(url, json={"name": "x"}).status_code == 404
    assert world.stranger.delete(url).status_code == 404
    # Another member must not be able to hide it from everyone but its owner.
    assert world.member.patch(url, json={"visibility": "private"}).status_code == 403
    assert world.owner.patch(url, json={"visibility": "private"}).status_code == 200
