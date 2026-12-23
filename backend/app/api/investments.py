"""Investment positions: entered by hand, valued by hand. No prices are fetched from anywhere."""

import uuid
from datetime import date
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select

from app.api.finance_schemas import MAX_CENTS
from app.deps import CurrentMember, DbDep
from app.finance.access import get_visible_position, visible_position_clause
from app.finance.contracts import today_berlin
from app.models import AccountVisibility, InvestmentKind, InvestmentPosition

router = APIRouter(prefix="/investments", tags=["investments"])

PositionName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Symbol = Annotated[str, StringConstraints(strip_whitespace=True, max_length=64)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Quantity = Annotated[Decimal, Field(gt=0, max_digits=20, decimal_places=8)]
Total = Annotated[int, Field(ge=0, le=MAX_CENTS)]

_NOT_NULL = ("name", "kind", "quantity", "invested_cents", "value_cents", "visibility")


class PositionCreate(BaseModel):
    name: PositionName
    symbol: Symbol | None = Field(default=None, description="ISIN, WKN or ticker")
    kind: InvestmentKind
    quantity: Quantity
    invested_cents: Total = Field(description="Paid in total, including fees")
    value_cents: Total | None = Field(
        default=None, description="Worth in total today; without it the position is worth what was paid"
    )
    purchased_on: date | None = Field(default=None, description="Not in the future")
    note: Note | None = None
    visibility: AccountVisibility = AccountVisibility.SHARED


class PositionUpdate(BaseModel):
    """Only the fields that are sent change; an explicit null clears the optional ones."""

    name: PositionName | None = None
    symbol: Symbol | None = None
    kind: InvestmentKind | None = None
    quantity: Quantity | None = None
    invested_cents: Total | None = None
    value_cents: Total | None = Field(default=None, description="Sending it sets valued_on to today")
    purchased_on: date | None = None
    note: Note | None = None
    visibility: AccountVisibility | None = None


class PositionOut(BaseModel):
    id: uuid.UUID
    name: str
    symbol: str | None
    kind: InvestmentKind
    quantity: Decimal
    invested_cents: int
    value_cents: int
    valued_on: date
    purchased_on: date | None
    note: str | None
    visibility: AccountVisibility
    is_mine: bool


def _out(position: InvestmentPosition, member: CurrentMember) -> PositionOut:
    return PositionOut(
        id=position.id,
        name=position.name,
        symbol=position.symbol,
        kind=position.kind,
        quantity=position.quantity,
        invested_cents=position.invested_cents,
        value_cents=position.value_cents,
        valued_on=position.valued_on,
        purchased_on=position.purchased_on,
        note=position.note,
        visibility=position.visibility,
        is_mine=position.owner_user_id == member.user.id,
    )


def _check_purchase_date(value: date | None) -> None:
    if value is not None and value > today_berlin():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "purchased_on must not be in the future")


@router.get("")
def list_positions(member: CurrentMember, db: DbDep) -> list[PositionOut]:
    """Largest value first."""
    query = (
        select(InvestmentPosition)
        .where(visible_position_clause(member))
        .order_by(InvestmentPosition.value_cents.desc(), InvestmentPosition.name, InvestmentPosition.id)
    )
    return [_out(position, member) for position in db.scalars(query)]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_position(body: PositionCreate, member: CurrentMember, db: DbDep) -> PositionOut:
    _check_purchase_date(body.purchased_on)
    position = InvestmentPosition(
        id=uuid.uuid4(),
        household_id=member.household.id,
        owner_user_id=member.user.id,
        visibility=body.visibility,
        name=body.name,
        symbol=body.symbol or None,
        kind=body.kind,
        quantity=body.quantity,
        invested_cents=body.invested_cents,
        value_cents=body.invested_cents if body.value_cents is None else body.value_cents,
        valued_on=today_berlin(),
        purchased_on=body.purchased_on,
        note=body.note or None,
    )
    db.add(position)
    db.flush()
    db.refresh(position)
    return _out(position, member)


@router.patch("/{position_id}")
def update_position(
    position_id: uuid.UUID, body: PositionUpdate, member: CurrentMember, db: DbDep
) -> PositionOut:
    position = get_visible_position(db, member, position_id)
    changes = {name: getattr(body, name) for name in body.model_fields_set}
    if any(name in changes and changes[name] is None for name in _NOT_NULL):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{', '.join(_NOT_NULL)} cannot be null")
    _check_purchase_date(changes.get("purchased_on"))
    if changes.get("visibility") is AccountVisibility.PRIVATE and position.owner_user_id != member.user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can make a position private")
    for name, value in changes.items():
        setattr(position, name, (value or None) if name in ("symbol", "note") else value)
    if "value_cents" in changes:
        position.valued_on = today_berlin()
    db.flush()
    db.refresh(position)
    return _out(position, member)


@router.delete("/{position_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_position(position_id: uuid.UUID, member: CurrentMember, db: DbDep) -> None:
    db.delete(get_visible_position(db, member, position_id))
