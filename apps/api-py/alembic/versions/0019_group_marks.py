"""What a business noted about a Facebook group it may post in (D-259).

Revision ID: 0019
Revises: 0018
"""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE group_marks ("
        " business_id uuid NOT NULL CONSTRAINT group_marks_business_id_fkey"
        "  REFERENCES businesses (id) ON DELETE CASCADE,"
        " source_id uuid NOT NULL CONSTRAINT group_marks_source_id_fkey"
        "  REFERENCES discovery_sources (id) ON DELETE CASCADE,"
        " joined boolean NOT NULL DEFAULT false,"
        " note varchar(500) NOT NULL DEFAULT '',"
        " CONSTRAINT group_marks_pkey PRIMARY KEY (business_id, source_id))"
    )


def downgrade() -> None:
    op.execute("DROP TABLE group_marks")
