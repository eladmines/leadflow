"""Discovery: a post may ask for several services (D-252)."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "discovery_posts",
        sa.Column("categories", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
    )
    op.execute(
        "UPDATE discovery_posts SET categories = jsonb_build_array(category) WHERE category IS NOT NULL"
    )


def downgrade() -> None:
    op.drop_column("discovery_posts", "categories")
