"""investment positions

Revision ID: c93f20b6d1e4
Revises: a41d7c25e8f0
Create Date: 2026-12-23 04:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c93f20b6d1e4'
down_revision: Union[str, Sequence[str], None] = 'a41d7c25e8f0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'investment_positions',
        sa.Column('household_id', sa.Uuid(), nullable=False),
        sa.Column('owner_user_id', sa.Uuid(), nullable=True),
        # The type exists since the accounts table; it must be neither created nor dropped here.
        sa.Column('visibility', postgresql.ENUM(name='account_visibility', create_type=False), nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('symbol', sa.String(length=64), nullable=True),
        sa.Column('kind', sa.Enum('stock', 'etf', 'fund', 'bond', 'crypto', 'other', name='investment_kind'), nullable=False),
        sa.Column('quantity', sa.Numeric(precision=20, scale=8), nullable=False),
        sa.Column('invested_cents', sa.BigInteger(), nullable=False),
        sa.Column('value_cents', sa.BigInteger(), nullable=False),
        sa.Column('valued_on', sa.Date(), nullable=False),
        sa.Column('purchased_on', sa.Date(), nullable=True),
        sa.Column('note', sa.Text(), nullable=True),
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('invested_cents >= 0 AND value_cents >= 0', name=op.f('ck_investment_positions_amounts_not_negative')),
        sa.CheckConstraint('quantity > 0', name=op.f('ck_investment_positions_quantity_positive')),
        sa.ForeignKeyConstraint(['household_id'], ['households.id'], name=op.f('fk_investment_positions_household_id_households'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['owner_user_id'], ['users.id'], name=op.f('fk_investment_positions_owner_user_id_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_investment_positions')),
    )
    op.create_index(op.f('ix_investment_positions_household_id'), 'investment_positions', ['household_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_investment_positions_household_id'), table_name='investment_positions')
    op.drop_table('investment_positions')
    op.execute('DROP TYPE investment_kind')
