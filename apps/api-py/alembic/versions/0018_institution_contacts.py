"""Public contact details of an institution, with where they were read (D-258).

Revision ID: 0018
Revises: 0017
"""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE edu_institutions ADD COLUMN phone varchar(30), ADD COLUMN email varchar(200),"
        " ADD COLUMN website varchar(500), ADD COLUMN contact_source varchar(500)"
    )


def downgrade() -> None:
    op.execute(
        "ALTER TABLE edu_institutions DROP COLUMN phone, DROP COLUMN email,"
        " DROP COLUMN website, DROP COLUMN contact_source"
    )
