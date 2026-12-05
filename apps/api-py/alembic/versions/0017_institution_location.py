"""Where an institution is, for the outreach radius (D-258): Israeli grid (ITM), metres.

Revision ID: 0017
Revises: 0016
"""

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE edu_institutions ADD COLUMN x integer, ADD COLUMN y integer")


def downgrade() -> None:
    op.execute("ALTER TABLE edu_institutions DROP COLUMN x, DROP COLUMN y")
