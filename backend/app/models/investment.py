"""Investment positions of a depot, entered and valued by hand."""

import enum
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import BigInteger, CheckConstraint, Enum, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, CreatedAt, UUIDPrimaryKey
from app.models.finance import AccountVisibility


class InvestmentKind(enum.StrEnum):
    STOCK = "stock"
    ETF = "etf"
    FUND = "fund"
    BOND = "bond"
    CRYPTO = "crypto"
    OTHER = "other"


class InvestmentPosition(UUIDPrimaryKey, CreatedAt, Base):
    """One security or coin. Visible like an account: shared, or private to its owner.

    Money is stored as totals, not per unit: prices have more decimals than cents, totals do not.
    """

    __tablename__ = "investment_positions"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("invested_cents >= 0 AND value_cents >= 0", name="amounts_not_negative"),
    )

    household_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("households.id", ondelete="CASCADE"), index=True
    )
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    visibility: Mapped[AccountVisibility] = mapped_column(
        Enum(AccountVisibility, name="account_visibility", values_callable=lambda e: [m.value for m in e])
    )
    name: Mapped[str] = mapped_column(String(100))
    symbol: Mapped[str | None] = mapped_column(String(64))  # ISIN, WKN or ticker
    kind: Mapped[InvestmentKind] = mapped_column(
        Enum(InvestmentKind, name="investment_kind", values_callable=lambda e: [m.value for m in e])
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(20, 8))
    invested_cents: Mapped[int] = mapped_column(BigInteger)
    value_cents: Mapped[int] = mapped_column(BigInteger)
    valued_on: Mapped[date]  # day the value was last entered
    purchased_on: Mapped[date | None]
    note: Mapped[str | None] = mapped_column(Text)
