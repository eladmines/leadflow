"""Discovery: show related opportunities, e.g. event planning for a DJ (D-250)."""

import sqlalchemy as sa

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "discovery_watches",
        sa.Column("include_related", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )


def downgrade() -> None:
    op.drop_column("discovery_watches", "include_related")
