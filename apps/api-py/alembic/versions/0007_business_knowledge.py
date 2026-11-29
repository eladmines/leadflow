"""Business knowledge for the coming AI (D-225).

`businesses.knowledge`: `{description, faq: [{question, answer}], policies}`, validated by the API
(app/modules/knowledge/schemas.py, mirroring packages/shared/src/businessKnowledge.ts). A constant
default, so adding it doesn't rewrite the table; `{}` reads as empty knowledge.

Revision ID: 0007
Revises: 0006
"""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE businesses ADD COLUMN knowledge jsonb NOT NULL DEFAULT '{}'::jsonb")


def downgrade() -> None:
    op.execute("ALTER TABLE businesses DROP COLUMN knowledge")
