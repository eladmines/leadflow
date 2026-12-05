"""Proactive outreach: educational institutions and each business's marks on them (D-258).

Revision ID: 0016
Revises: 0015
"""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE edu_institutions ("
        " id varchar(12) CONSTRAINT edu_institutions_pkey PRIMARY KEY,"
        " name varchar(200) NOT NULL,"
        " town varchar(80) NOT NULL,"
        " kind varchar(12) NOT NULL)"
    )
    op.execute("CREATE INDEX edu_institutions_town_idx ON edu_institutions (town, name)")
    op.execute(
        "CREATE TABLE outreach_marks ("
        " business_id uuid NOT NULL CONSTRAINT outreach_marks_business_id_fkey"
        "  REFERENCES businesses (id) ON DELETE CASCADE,"
        " institution_id varchar(12) NOT NULL CONSTRAINT outreach_marks_institution_id_fkey"
        "  REFERENCES edu_institutions (id) ON DELETE CASCADE,"
        " contacted_at timestamptz,"
        " note varchar(500) NOT NULL DEFAULT '',"
        " CONSTRAINT outreach_marks_pkey PRIMARY KEY (business_id, institution_id))"
    )


def downgrade() -> None:
    op.execute("DROP TABLE outreach_marks")
    op.execute("DROP TABLE edu_institutions")
