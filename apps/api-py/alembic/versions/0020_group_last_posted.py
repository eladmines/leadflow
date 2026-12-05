"""When a business last posted in a group, as it marked it (D-259).

Revision ID: 0020
Revises: 0019
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE group_marks ADD COLUMN last_posted_at timestamptz")


def downgrade() -> None:
    op.execute("ALTER TABLE group_marks DROP COLUMN last_posted_at")
