"""loan accounts

Revision ID: a41d7c25e8f0
Revises: 5c0e6f3a9b17
Create Date: 2026-12-23 03:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a41d7c25e8f0'
down_revision: Union[str, Sequence[str], None] = '5c0e6f3a9b17'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("ALTER TYPE account_kind ADD VALUE 'loan'")
    op.add_column('accounts', sa.Column('interest_rate_bp', sa.Integer(), nullable=True))
    op.add_column('accounts', sa.Column('installment_cents', sa.BigInteger(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('accounts', 'installment_cents')
    op.drop_column('accounts', 'interest_rate_bp')
    # Postgres cannot drop an enum value, so the type is rebuilt without it; loans become "other".
    op.execute("ALTER TYPE account_kind RENAME TO account_kind_old")
    op.execute("CREATE TYPE account_kind AS ENUM ('giro', 'credit_card', 'savings', 'cash', 'other')")
    op.execute(
        "ALTER TABLE accounts ALTER COLUMN kind TYPE account_kind "
        "USING (CASE kind::text WHEN 'loan' THEN 'other' ELSE kind::text END)::account_kind"
    )
    op.execute("DROP TYPE account_kind_old")
