"""large booking notices

Revision ID: 5c0e6f3a9b17
Revises: 0e1dedbd7b3d
Create Date: 2026-12-23 02:30:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '5c0e6f3a9b17'
down_revision: Union[str, Sequence[str], None] = '0e1dedbd7b3d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("ALTER TYPE notification_kind ADD VALUE 'large_booking'")


def downgrade() -> None:
    """Downgrade schema."""
    # Postgres cannot drop an enum value, so the type is rebuilt without it.
    op.execute("DELETE FROM notifications WHERE kind = 'large_booking'")
    op.execute("ALTER TYPE notification_kind RENAME TO notification_kind_old")
    op.execute(
        "CREATE TYPE notification_kind AS ENUM "
        "('contract_notice', 'price_change', 'budget_warning', 'consent_expiry', 'sync_failed')"
    )
    op.execute(
        "ALTER TABLE notifications ALTER COLUMN kind TYPE notification_kind "
        "USING kind::text::notification_kind"
    )
    op.execute("DROP TYPE notification_kind_old")
